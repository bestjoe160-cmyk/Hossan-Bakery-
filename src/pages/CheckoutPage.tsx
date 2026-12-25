import { useEffect, useRef, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import {
  MessageCircle,
  CheckCircle2,
  Gift,
  ShoppingBag,
  ArrowRight,
  CreditCard,
  ShieldCheck,
  AlertCircle,
  ExternalLink,
  Copy,
  Check,
  Landmark,
  Clock,
  RefreshCw,
} from 'lucide-react';
import { ProductImage } from '../components/ProductImage';
import { PrintableReceipt } from '../components/PrintableReceipt';
import { useStore } from '../context/StoreContext';
import {
  DELIVERY_OPTIONS,
  PAYSTACK_PUBLIC_KEY,
  STORE_ADDRESS,
  type DeliveryMethodId,
} from '../lib/constants';
import { buildWhatsAppLink, formatNaira } from '../lib/format';
import {
  ensurePaystackScriptLoaded,
  generatePaystackReference,
  isPlaceholderPaystackKey,
  nairaToKobo,
} from '../lib/paystack';
import type { OrderRecord } from '../lib/types';

interface BankTransferDetails {
  accountNumber: string;
  accountName: string;
  bankName: string;
  amountNgn: number;
  reference: string;
  trackingId: string;
  expiresAt: string;
  displayText: string;
  order: OrderRecord;
}

type PaymentChoice = 'bank_transfer' | 'paystack' | 'whatsapp_transfer';

export function CheckoutPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { cart, cartSubtotalNgn, clearCart, config, showToast } = useStore();

  const methodParam = searchParams.get('method');
  const initialMethod: PaymentChoice =
    methodParam === 'whatsapp'
      ? 'whatsapp_transfer'
      : methodParam === 'card'
        ? 'paystack'
        : 'bank_transfer';

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethodId>('auchi_dispatch');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [paymentChoice, setPaymentChoice] = useState<PaymentChoice>(initialMethod);
  const [submitting, setSubmitting] = useState(false);
  const [initializingHosted, setInitializingHosted] = useState(false);
  const [generatingTransfer, setGeneratingTransfer] = useState(false);
  const [checkingTransfer, setCheckingTransfer] = useState(false);
  const [transferDetails, setTransferDetails] = useState<BankTransferDetails | null>(null);
  const [transferStatusNote, setTransferStatusNote] = useState('');
  const [transferCountdown, setTransferCountdown] = useState('');
  const [copiedField, setCopiedField] = useState<'account' | 'amount' | 'link' | null>(null);
  const [verifyingReturn, setVerifyingReturn] = useState(false);
  const [hostedPayUrl, setHostedPayUrl] = useState('');
  const [hostedTrackingId, setHostedTrackingId] = useState('');
  const [error, setError] = useState('');
  const [cancelNotice, setCancelNotice] = useState('');
  const [receipt, setReceipt] = useState<OrderRecord | null>(null);
  const [paystackResult, setPaystackResult] = useState<{
    reference: string;
    verified: boolean;
    pendingVerification: boolean;
    paymentChannel?: string;
    paidAt?: string;
  } | null>(null);
  const [waRedirectSeconds, setWaRedirectSeconds] = useState<number | null>(null);
  const [waRedirectDone, setWaRedirectDone] = useState(false);
  const [waAutoCancelled, setWaAutoCancelled] = useState(false);
  const [copiedWaMsg, setCopiedWaMsg] = useState(false);
  const waAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const waTriggeredForRef = useRef<string>('');

  const publicKey = (config.paystackPublicKey || PAYSTACK_PUBLIC_KEY).trim();
  const usingPlaceholderKey = isPlaceholderPaystackKey(publicKey);

  const selectedDelivery =
    DELIVERY_OPTIONS.find((opt) => opt.id === deliveryMethod) ?? DELIVERY_OPTIONS[0];
  const totalNgn = cartSubtotalNgn + selectedDelivery.feeNgn;

  // Clear previously generated links/accounts when order inputs change
  useEffect(() => {
    setHostedPayUrl('');
    setHostedTrackingId('');
    setTransferDetails(null);
    setTransferStatusNote('');
    setCopiedField(null);
  }, [cart, deliveryMethod, paymentChoice]);

  // Countdown timer for active bank transfer account
  useEffect(() => {
    if (!transferDetails?.expiresAt) {
      setTransferCountdown('');
      return;
    }
    const updateCountdown = () => {
      const remainingMs = new Date(transferDetails.expiresAt).getTime() - Date.now();
      if (Number.isNaN(remainingMs) || remainingMs <= 0) {
        setTransferCountdown('Expired');
        return;
      }
      const totalSec = Math.floor(remainingMs / 1000);
      const mins = Math.floor(totalSec / 60);
      const secs = totalSec % 60;
      setTransferCountdown(`${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`);
    };
    updateCountdown();
    const timer = window.setInterval(updateCountdown, 1000);
    return () => window.clearInterval(timer);
  }, [transferDetails?.expiresAt]);

  // Poll Paystack quietly every 8 seconds while waiting for the bank transfer to arrive
  useEffect(() => {
    if (!transferDetails || receipt) return;
    if (transferCountdown === 'Expired') return;

    let cancelled = false;
    const poll = async () => {
      try {
        const res = await fetch('/api/orders/verify-paystack', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            trackingId: transferDetails.trackingId,
            reference: transferDetails.reference,
          }),
        });
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && data?.verified && data?.order) {
          setReceipt(data.order as OrderRecord);
          setPaystackResult({
            reference: transferDetails.reference,
            verified: true,
            pendingVerification: false,
            paymentChannel: data.paymentChannel || 'bank_transfer',
            paidAt: data.paidAt || new Date().toISOString(),
          });
          setTransferDetails(null);
          clearCart();
          showToast(`Payment confirmed! Order ${transferDetails.trackingId}`);
        }
      } catch {
        // Ignore transient polling failures
      }
    };

    const interval = window.setInterval(() => {
      void poll();
    }, 8000);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [transferDetails, receipt, transferCountdown, clearCart, showToast]);

  // Auto-verify payment when Paystack redirects back to /checkout?trackingId=...&reference=...
  useEffect(() => {
    const returnTrackingId = searchParams.get('trackingId')?.trim() || '';
    const returnReference =
      searchParams.get('reference')?.trim() || searchParams.get('trxref')?.trim() || '';
    if (!returnTrackingId || !returnReference) return;

    let cancelled = false;
    setVerifyingReturn(true);
    setError('');

    fetch('/api/orders/verify-paystack', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        trackingId: returnTrackingId,
        reference: returnReference,
      }),
    })
      .then(async (res) => {
        const data = await res.json().catch(() => null);
        if (cancelled) return;
        if (res.ok && data?.order) {
          setReceipt(data.order as OrderRecord);
          setPaystackResult({
            reference: returnReference,
            verified: Boolean(data.verified),
            pendingVerification: Boolean(data.pendingVerification),
            paymentChannel: data.paymentChannel || '',
            paidAt: data.paidAt || new Date().toISOString(),
          });
          clearCart();
          showToast(
            data.verified
              ? `Payment confirmed! Reference: ${returnReference}`
              : `Payment recorded for ${returnTrackingId}.`,
          );
        } else {
          setError(
            data?.error ||
              `We could not verify payment ${returnReference} yet. Please check Track Order or contact us on WhatsApp.`,
          );
        }
      })
      .catch(() => {
        if (!cancelled) {
          setError(
            'Could not verify your Paystack return right now. Please check Track Order or reach us on WhatsApp.',
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setVerifyingReturn(false);
          setSearchParams({}, { replace: true });
        }
      });

    return () => {
      cancelled = true;
    };
  }, [searchParams, setSearchParams, clearCart, showToast]);

  const validateForm = (requireEmail: boolean): boolean => {
    setCancelNotice('');
    if (cart.length === 0) {
      setError('Your cart is empty. Add items before checking out.');
      return false;
    }
    if (customerName.trim().length < 2) {
      setError('Please enter your full name.');
      return false;
    }
    const emailTrimmed = customerEmail.trim();
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (requireEmail) {
      if (!emailRegex.test(emailTrimmed)) {
        setError('Please enter a valid email address for your Paystack payment receipt.');
        return false;
      }
    } else if (emailTrimmed && !emailRegex.test(emailTrimmed)) {
      setError('Please enter a valid email address or leave it blank.');
      return false;
    }
    if (customerPhone.trim().length < 7) {
      setError('Please enter a valid Nigerian phone or WhatsApp number.');
      return false;
    }
    if (deliveryMethod !== 'pickup' && deliveryAddress.trim().length < 5) {
      setError('Please enter your delivery address or landmark.');
      return false;
    }
    setError('');
    return true;
  };

  const formatPaymentChannel = (raw?: string): string => {
    const clean = String(raw || '').toLowerCase().trim();
    if (clean === 'bank_transfer' || clean === 'dedicated_nuban') return 'Bank Transfer (Paystack)';
    if (clean === 'card') return 'Debit / Credit Card (Paystack)';
    if (clean === 'ussd') return 'USSD (Paystack)';
    if (clean === 'bank') return 'Bank Account (Paystack)';
    if (clean === 'qr') return 'QR Code (Paystack)';
    return 'Paystack Online Payment (NGN)';
  };

  const formatPaymentTimestamp = (iso?: string | null): string => {
    const date = iso ? new Date(iso) : new Date();
    if (Number.isNaN(date.getTime())) return new Date().toLocaleString('en-NG');
    return date.toLocaleString('en-NG', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      hour12: true,
    });
  };

  const buildOrderWhatsAppMessage = (
    order: OrderRecord,
    paidInfo?: {
      reference: string;
      verified: boolean;
      pendingVerification: boolean;
      paymentChannel?: string;
      paidAt?: string;
    } | null,
  ): string => {
    const deliveryLabel =
      DELIVERY_OPTIONS.find((d) => d.id === order.deliveryMethod)?.label ||
      order.deliveryMethod;

    if (paidInfo) {
      const detailedItems = order.items.map(
        (item, index) =>
          `${index + 1}. ${item.name}\n   Qty: ${item.quantity} × ${formatNaira(item.priceNgn)} = ${formatNaira(item.priceNgn * item.quantity)}`,
      );

      return [
        `Hello Hosanna Bakery & Gifted Collections!`,
        paidInfo.verified
          ? `✅ *NEW PAID ORDER CONFIRMED*`
          : `*NEW ORDER — PAYMENT SUBMITTED*`,
        ``,
        `*--- PAYMENT DETAILS ---*`,
        `Order ID: ${order.trackingId}`,
        `Payment Status: ${paidInfo.verified ? 'Paid & Verified (Paystack)' : 'Pending Verification'}`,
        `Payment Method: ${formatPaymentChannel(paidInfo.paymentChannel)}`,
        `Transaction Ref: ${paidInfo.reference}`,
        `Amount Paid: ${formatNaira(order.totalNgn)}`,
        `Date & Time: ${formatPaymentTimestamp(paidInfo.paidAt || order.createdAt)}`,
        ``,
        `*--- CUSTOMER DETAILS ---*`,
        `Full Name: ${order.customerName}`,
        `Phone / WhatsApp: ${order.customerPhone}`,
        order.customerEmail ? `Email: ${order.customerEmail}` : null,
        ``,
        `*--- DELIVERY DETAILS ---*`,
        `Delivery Method: ${deliveryLabel}`,
        `Delivery Address / Landmark: ${order.deliveryAddress || STORE_ADDRESS}`,
        order.giftNote ? `Gift Card Note: ${order.giftNote}` : null,
        ``,
        `*--- PRODUCTS PURCHASED (${order.items.reduce((sum, i) => sum + i.quantity, 0)} item${order.items.reduce((sum, i) => sum + i.quantity, 0) === 1 ? '' : 's'}) ---*`,
        ...detailedItems,
        ``,
        `Subtotal: ${formatNaira(order.subtotalNgn)}`,
        `Delivery Fee: ${order.deliveryFeeNgn === 0 ? 'Free' : formatNaira(order.deliveryFeeNgn)}`,
        `*TOTAL PAID: ${formatNaira(order.totalNgn)}*`,
        ``,
        `Please confirm receipt and begin preparing my order. Thank you!`,
      ]
        .filter((line) => line !== null)
        .join('\n');
    }

    const itemLines = order.items.map(
      (item, index) =>
        `${index + 1}. ${item.name} × ${item.quantity} — ${formatNaira(item.priceNgn * item.quantity)}`,
    );

    return [
      `Hello Hosanna Bakery & Gifted Collections!`,
      `I would like to place an order.`,
      ``,
      `*Order ID:* ${order.trackingId}`,
      `*Customer:* ${order.customerName}`,
      `*Phone:* ${order.customerPhone}`,
      order.customerEmail ? `*Email:* ${order.customerEmail}` : null,
      `*Delivery Method:* ${deliveryLabel}`,
      `*Delivery Address:* ${order.deliveryAddress || STORE_ADDRESS}`,
      order.giftNote ? `*Gift Note:* ${order.giftNote}` : null,
      ``,
      `*Order Items:*`,
      ...itemLines,
      ``,
      `Subtotal: ${formatNaira(order.subtotalNgn)}`,
      `Delivery Fee: ${order.deliveryFeeNgn === 0 ? 'Free' : formatNaira(order.deliveryFeeNgn)}`,
      `*Total: ${formatNaira(order.totalNgn)}*`,
      ``,
      `Please confirm availability and share bank transfer details.`,
    ]
      .filter((line) => line !== null)
      .join('\n');
  };

  // Redirect to WhatsApp automatically after a short 3-second confirmation countdown
  useEffect(() => {
    if (!receipt || !paystackResult) {
      setWaRedirectSeconds(null);
      setWaRedirectDone(false);
      setWaAutoCancelled(false);
      setCopiedWaMsg(false);
      return;
    }

    const txKey = `${receipt.trackingId}:${paystackResult.reference}`;
    if (waTriggeredForRef.current === txKey || waAutoCancelled) return;

    const targetMessage = buildOrderWhatsAppMessage(receipt, paystackResult);
    const targetUrl = buildWhatsAppLink(config.whatsappNumber, targetMessage);

    setWaRedirectSeconds(3);
    let remaining = 3;

    const timer = window.setInterval(() => {
      remaining -= 1;
      if (remaining > 0) {
        setWaRedirectSeconds(remaining);
        return;
      }

      window.clearInterval(timer);
      setWaRedirectSeconds(0);
      setWaRedirectDone(true);
      waTriggeredForRef.current = txKey;

      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      if (!inIframe) {
        // Direct navigation to api.whatsapp.com works reliably on standalone browsers (Vercel/mobile/desktop)
        window.location.href = targetUrl;
      } else if (waAnchorRef.current) {
        try {
          waAnchorRef.current.click();
        } catch {
          // Leave prominent button visible if sandbox blocks auto-opening
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [receipt?.trackingId, paystackResult?.reference, waAutoCancelled, config.whatsappNumber]);

  const handleWhatsAppOrder = async () => {
    if (!validateForm(false)) return;
    setSubmitting(true);
    setError('');
    try {
      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          deliveryMethod,
          deliveryAddress: deliveryAddress.trim(),
          giftNote: giftNote.trim(),
          paymentMethod: 'whatsapp_transfer',
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(data?.error || 'Could not place your order right now.');
      }

      const order = data.order as OrderRecord;
      setPaystackResult(null);
      setReceipt(order);
      clearCart();
      showToast(`Order ${order.trackingId} saved! Tap below to send it on WhatsApp.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSubmitting(false);
    }
  };

  const finalizePaystackSuccess = async (order: OrderRecord, reference: string) => {
    try {
      const verifyRes = await fetch('/api/orders/verify-paystack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackingId: order.trackingId,
          reference,
        }),
      });
      const verifyData = await verifyRes.json().catch(() => null);
      if (verifyRes.ok && verifyData?.order) {
        setReceipt(verifyData.order as OrderRecord);
        setPaystackResult({
          reference,
          verified: Boolean(verifyData.verified),
          pendingVerification: Boolean(verifyData.pendingVerification),
          paymentChannel: verifyData.paymentChannel || '',
          paidAt: verifyData.paidAt || new Date().toISOString(),
        });
      } else {
        setReceipt({ ...order, paymentReference: reference, paymentStatus: 'Pending Verification' });
        setPaystackResult({
          reference,
          verified: false,
          pendingVerification: true,
          paidAt: new Date().toISOString(),
        });
      }
      clearCart();
      showToast(`Payment received! Reference: ${reference}`);
    } catch {
      setReceipt({ ...order, paymentReference: reference, paymentStatus: 'Pending Verification' });
      setPaystackResult({
        reference,
        verified: false,
        pendingVerification: true,
        paidAt: new Date().toISOString(),
      });
      clearCart();
      showToast(`Payment received! Reference: ${reference}`);
    } finally {
      setSubmitting(false);
    }
  };

  const handlePaystackPayment = async () => {
    if (!validateForm(true)) return;
    if (usingPlaceholderKey) {
      setError('Online payment is temporarily unavailable. Please select Order via WhatsApp to complete your order.');
      return;
    }
    setSubmitting(true);
    setError('');
    setCancelNotice('');

    try {
      const paystackPop = await ensurePaystackScriptLoaded();

      // Always pull the latest public key from the server so stale cached config never forces test mode
      let liveKey = publicKey;
      try {
        const cfgRes = await fetch('/api/config', { cache: 'no-store' });
        if (cfgRes.ok) {
          const cfgData = (await cfgRes.json().catch(() => null)) as {
            paystackPublicKey?: string;
          } | null;
          if (cfgData?.paystackPublicKey?.trim()) {
            liveKey = cfgData.paystackPublicKey.trim();
          }
        }
      } catch {
        // Fallback to already-loaded publicKey
      }

      if (isPlaceholderPaystackKey(liveKey)) {
        throw new Error(
          'Live Paystack public key is not active yet. Please refresh or use Order via WhatsApp.',
        );
      }

      const res = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          deliveryMethod,
          deliveryAddress: deliveryAddress.trim(),
          giftNote: giftNote.trim(),
          paymentMethod: 'paystack',
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.order) {
        throw new Error(data?.error || 'Could not initialize your order right now.');
      }

      const order = data.order as OrderRecord;
      const ref = order.paymentReference || generatePaystackReference(order.trackingId);
      const amountInKobo = nairaToKobo(order.totalNgn);

      const handler = paystackPop.setup({
        key: liveKey,
        email: customerEmail.trim(),
        amount: amountInKobo,
        currency: 'NGN',
        ref,
        metadata: {
          custom_fields: [
            {
              display_name: 'Full Name',
              variable_name: 'full_name',
              value: customerName.trim(),
            },
            {
              display_name: 'Order ID',
              variable_name: 'tracking_id',
              value: order.trackingId,
            },
            {
              display_name: 'Phone Number',
              variable_name: 'phone_number',
              value: customerPhone.trim(),
            },
          ],
        },
        callback: (response) => {
          const txRef = response?.reference || ref;
          void finalizePaystackSuccess(order, txRef);
        },
        onClose: () => {
          setSubmitting(false);
          setCancelNotice(
            'Payment was cancelled before completion. Your cart items are still saved so you can try again or order via WhatsApp anytime.',
          );
          showToast('Payment window closed.', 'info');
        },
      });

      handler.openIframe();
    } catch (err) {
      setSubmitting(false);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to open Paystack checkout right now. Please try again.',
      );
    }
  };

  const handleHostedPaystack = async () => {
    if (!validateForm(true)) return;
    if (usingPlaceholderKey) {
      setError('Online payment is temporarily unavailable. Please select Order via WhatsApp to complete your order.');
      return;
    }

    setInitializingHosted(true);
    setError('');
    setCancelNotice('');
    setHostedPayUrl('');
    setHostedTrackingId('');
    setCopiedField(null);

    try {
      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          deliveryMethod,
          deliveryAddress: deliveryAddress.trim(),
          giftNote: giftNote.trim(),
          paymentMethod: 'paystack',
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        }),
      });
      const orderData = await orderRes.json().catch(() => null);
      if (!orderRes.ok || !orderData?.order) {
        throw new Error(orderData?.error || 'Could not create your order right now.');
      }

      const order = orderData.order as OrderRecord;

      const initRes = await fetch('/api/orders/initialize-paystack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackingId: order.trackingId }),
      });
      const initData = (await initRes.json().catch(() => null)) as {
        authorizationUrl?: string;
        error?: string;
      } | null;

      if (!initRes.ok || !initData?.authorizationUrl) {
        throw new Error(
          initData?.error || 'Could not create a standalone Paystack link right now.',
        );
      }

      setHostedPayUrl(initData.authorizationUrl);
      setHostedTrackingId(order.trackingId);
      showToast('Full Paystack page is ready. Tap below to open it.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to prepare the standalone Paystack page right now.',
      );
    } finally {
      setInitializingHosted(false);
    }
  };

  const copyTextSafely = async (
    value: string,
    field: 'account' | 'amount' | 'link',
    successMessage: string,
    fallbackElementId?: string,
  ) => {
    let copied = false;

    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(value);
        copied = true;
      }
    } catch {
      copied = false;
    }

    if (!copied) {
      try {
        const textarea = document.createElement('textarea');
        textarea.value = value;
        textarea.setAttribute('readonly', '');
        textarea.style.position = 'fixed';
        textarea.style.top = '0';
        textarea.style.left = '0';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.focus();
        textarea.select();
        textarea.setSelectionRange(0, value.length);
        copied = document.execCommand('copy');
        document.body.removeChild(textarea);
      } catch {
        copied = false;
      }
    }

    if (copied) {
      setCopiedField(field);
      showToast(successMessage);
      window.setTimeout(() => {
        setCopiedField((current) => (current === field ? null : current));
      }, 2500);
      return;
    }

    // Last-resort selection fallback so the user can always tap their phone's native Copy menu
    if (fallbackElementId) {
      const target = document.getElementById(fallbackElementId);
      if (target && window.getSelection) {
        const range = document.createRange();
        range.selectNodeContents(target);
        const selection = window.getSelection();
        selection?.removeAllRanges();
        selection?.addRange(range);
      }
    }
    showToast('Selected — tap Copy on your device menu.', 'info');
  };

  const handleGenerateBankTransfer = async () => {
    if (!validateForm(true)) return;
    if (usingPlaceholderKey) {
      setError('Online payment is temporarily unavailable. Please select Order via WhatsApp to complete your order.');
      return;
    }

    setGeneratingTransfer(true);
    setError('');
    setCancelNotice('');
    setTransferStatusNote('');
    setTransferDetails(null);

    try {
      const orderRes = await fetch('/api/orders', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          customerName: customerName.trim(),
          customerEmail: customerEmail.trim(),
          customerPhone: customerPhone.trim(),
          deliveryMethod,
          deliveryAddress: deliveryAddress.trim(),
          giftNote: giftNote.trim(),
          paymentMethod: 'paystack',
          items: cart.map((item) => ({
            productId: item.productId,
            quantity: item.quantity,
          })),
        }),
      });
      const orderData = await orderRes.json().catch(() => null);
      if (!orderRes.ok || !orderData?.order) {
        throw new Error(orderData?.error || 'Could not create your order right now.');
      }

      const order = orderData.order as OrderRecord;

      const transferRes = await fetch('/api/orders/bank-transfer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ trackingId: order.trackingId }),
      });
      const transferData = (await transferRes.json().catch(() => null)) as {
        accountNumber?: string;
        accountName?: string;
        bankName?: string;
        amountNgn?: number;
        reference?: string;
        trackingId?: string;
        expiresAt?: string;
        displayText?: string;
        error?: string;
      } | null;

      if (!transferRes.ok || !transferData?.accountNumber || !transferData?.bankName) {
        throw new Error(
          transferData?.error ||
            'Could not generate a Paystack transfer account right now. Please try Card/USSD or WhatsApp.',
        );
      }

      setTransferDetails({
        accountNumber: transferData.accountNumber,
        accountName: transferData.accountName || 'Paystack Virtual Account',
        bankName: transferData.bankName,
        amountNgn: Number(transferData.amountNgn ?? order.totalNgn),
        reference: transferData.reference || order.paymentReference,
        trackingId: transferData.trackingId || order.trackingId,
        expiresAt: transferData.expiresAt || '',
        displayText:
          transferData.displayText ||
          'Transfer the exact amount to the account number below before it expires.',
        order,
      });
      showToast('Account number ready! Tap Copy to paste it into your bank app.');
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to generate a bank transfer account right now.',
      );
    } finally {
      setGeneratingTransfer(false);
    }
  };

  const handleCheckBankTransfer = async () => {
    if (!transferDetails) return;
    setCheckingTransfer(true);
    setTransferStatusNote('');
    setError('');

    try {
      const res = await fetch('/api/orders/verify-paystack', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackingId: transferDetails.trackingId,
          reference: transferDetails.reference,
        }),
      });
      const data = await res.json().catch(() => null);

      if (res.ok && data?.verified && data?.order) {
        setReceipt(data.order as OrderRecord);
        setPaystackResult({
          reference: transferDetails.reference,
          verified: true,
          pendingVerification: false,
          paymentChannel: data.paymentChannel || 'bank_transfer',
          paidAt: data.paidAt || new Date().toISOString(),
        });
        setTransferDetails(null);
        clearCart();
        showToast(`Payment confirmed! Order ${transferDetails.trackingId}`);
        return;
      }

      if (res.ok && data?.awaitingTransfer) {
        setTransferStatusNote(
          data.message ||
            'Transfer not detected yet. If you just sent it, give your bank a few seconds and check again.',
        );
        return;
      }

      setTransferStatusNote(
        data?.error ||
          'Still waiting for bank confirmation. Please wait a moment and tap Check Again.',
      );
    } catch {
      setTransferStatusNote('Network error checking transfer status. Please tap Check Again.');
    } finally {
      setCheckingTransfer(false);
    }
  };

  const handleCheckoutSubmit = () => {
    if (paymentChoice === 'bank_transfer') {
      void handleGenerateBankTransfer();
    } else if (paymentChoice === 'paystack') {
      void handlePaystackPayment();
    } else {
      void handleWhatsAppOrder();
    }
  };

  if (receipt) {
    const waMessage = buildOrderWhatsAppMessage(receipt, paystackResult);
    const waLink = buildWhatsAppLink(config.whatsappNumber, waMessage);

    return (
      <div className="mx-auto max-w-[780px] px-4 py-8 space-y-5">
        <div className="no-print space-y-4">
          {paystackResult ? (
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm space-y-1.5 flex-1">
                <p className="font-display text-base font-bold">
                  {paystackResult.verified
                    ? 'Payment Confirmed!'
                    : 'Payment Received — Confirmation Recorded'}
                </p>
                <p className="text-emerald-800">
                  Thank you, <strong>{receipt.customerName}</strong>. Your payment of{' '}
                  <strong className="tabular-nums">{formatNaira(receipt.totalNgn)}</strong> has been
                  received for Order <strong className="tabular-nums">{receipt.trackingId}</strong>.
                </p>
                <p className="text-xs font-mono text-emerald-900 pt-0.5">
                  Transaction Reference: <strong>{paystackResult.reference}</strong>
                </p>
                {!waAutoCancelled && waRedirectSeconds !== null && waRedirectSeconds > 0 && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-md border border-emerald-300 bg-white/80 px-3 py-2 text-xs text-emerald-950">
                    <span>
                      Redirecting to WhatsApp in <strong>{waRedirectSeconds}s</strong> with your payment details &amp; items...
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setWaAutoCancelled(true);
                        setWaRedirectSeconds(null);
                      }}
                      className="font-semibold underline text-emerald-800 hover:text-emerald-950 cursor-pointer"
                    >
                      Stay on receipt
                    </button>
                  </div>
                )}
                {!waAutoCancelled && waRedirectDone && (
                  <p className="text-xs text-emerald-900 pt-0.5">
                    If WhatsApp did not open automatically, tap the green button below to send your payment receipt and product list.
                  </p>
                )}
                {paystackResult.pendingVerification && (
                  <p className="text-xs text-emerald-800/90 pt-0.5">
                    Our team will confirm settlement automatically once verification keys are active, or you can share this reference on WhatsApp for quick dispatch.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-lg bg-emerald-50 p-4 text-emerald-900">
              <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold">
                  Order Saved — Send on WhatsApp to Confirm
                </p>
                <p className="mt-0.5 text-emerald-800">
                  Your order details are pre-filled and ready. Tap below to open WhatsApp with your complete order summary, or print/download your official receipt.
                </p>
              </div>
            </div>
          )}

          <a
            ref={waAnchorRef}
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-13 w-full items-center justify-center gap-2.5 rounded-md bg-emerald-700 px-6 text-sm font-semibold tracking-wide text-white shadow-sm hover:bg-emerald-800 transition-colors"
          >
            <MessageCircle className="h-5 w-5 shrink-0" />
            <span>
              {paystackResult
                ? 'OPEN WHATSAPP — SEND PAYMENT & ITEMS'
                : 'SEND ORDER ON WHATSAPP'}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </a>

          {paystackResult && (
            <div className="rounded-lg border border-neutral-200 bg-white p-4 space-y-2.5 shadow-sm">
              <div className="flex items-center justify-between gap-2">
                <p className="text-xs font-bold text-[#282828]">
                  WhatsApp Message Ready to Send
                </p>
                <button
                  type="button"
                  onClick={async () => {
                    let ok = false;
                    try {
                      if (navigator.clipboard && window.isSecureContext) {
                        await navigator.clipboard.writeText(waMessage);
                        ok = true;
                      }
                    } catch {
                      ok = false;
                    }
                    if (!ok) {
                      try {
                        const ta = document.createElement('textarea');
                        ta.value = waMessage;
                        ta.setAttribute('readonly', '');
                        ta.style.position = 'fixed';
                        ta.style.opacity = '0';
                        document.body.appendChild(ta);
                        ta.select();
                        ta.setSelectionRange(0, waMessage.length);
                        ok = document.execCommand('copy');
                        document.body.removeChild(ta);
                      } catch {
                        ok = false;
                      }
                    }
                    if (ok) {
                      setCopiedWaMsg(true);
                      showToast('WhatsApp message copied!');
                      window.setTimeout(() => setCopiedWaMsg(false), 2500);
                    }
                  }}
                  className="inline-flex h-8 items-center gap-1.5 rounded border border-neutral-300 bg-neutral-50 px-2.5 text-[11px] font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
                >
                  {copiedWaMsg ? (
                    <>
                      <Check className="h-3.5 w-3.5 text-emerald-700" />
                      <span>Copied</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-3.5 w-3.5 text-neutral-600" />
                      <span>Copy Message</span>
                    </>
                  )}
                </button>
              </div>
              <pre className="whitespace-pre-wrap break-words rounded-md bg-neutral-50 border border-neutral-200 p-3 text-[11px] leading-relaxed text-neutral-700 font-sans max-h-56 overflow-y-auto select-all">
                {waMessage}
              </pre>
            </div>
          )}
        </div>

        <PrintableReceipt order={receipt} showActions />

        <div className="no-print flex flex-wrap items-center gap-3">
          <Link
            to={`/track-order?id=${encodeURIComponent(receipt.trackingId)}`}
            className="inline-flex h-10 items-center justify-center rounded-md bg-[#F68B1E] px-5 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors"
          >
            TRACK ORDER
          </Link>
          <Link
            to="/shop"
            className="inline-flex h-10 items-center justify-center rounded-md border border-neutral-300 bg-white px-5 text-xs font-semibold text-[#282828] hover:bg-neutral-100 transition-colors"
          >
            Continue Shopping
          </Link>
        </div>
      </div>
    );
  }

  if (verifyingReturn) {
    return (
      <div className="mx-auto max-w-[600px] px-4 py-16 text-center">
        <div className="rounded-lg bg-white p-8 shadow-sm space-y-3">
          <CreditCard className="mx-auto h-10 w-10 text-[#F68B1E]" />
          <h1 className="font-display text-xl font-bold text-[#282828]">
            Confirming Your Paystack Payment...
          </h1>
          <p className="text-sm text-neutral-500">
            Please hold on while we verify your transaction and prepare your receipt.
          </p>
        </div>
      </div>
    );
  }

  if (cart.length === 0) {
    return (
      <div className="mx-auto max-w-[600px] px-4 py-16 text-center">
        <div className="rounded-lg bg-white p-8 shadow-sm space-y-3">
          <ShoppingBag className="mx-auto h-12 w-12 text-neutral-300" strokeWidth={1.4} />
          <h1 className="font-display text-xl font-bold text-[#282828]">
            Your Cart is Empty
          </h1>
          <p className="text-sm text-neutral-500">
            Add fresh bread, pastries, celebration cakes, or gift hampers to begin checkout.
          </p>
          <Link
            to="/shop"
            className="mt-2 inline-flex h-10 items-center justify-center rounded-md bg-[#F68B1E] px-6 text-xs font-semibold text-white hover:bg-[#E0760C]"
          >
            BROWSE CATALOG
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8">
      <h1 className="font-display text-2xl sm:text-3xl font-bold text-[#282828] mb-6">
        Checkout
      </h1>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left: Customer & Delivery Form */}
        <div className="lg:col-span-7 space-y-5">
          <section className="rounded-lg bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-base font-bold text-[#282828]">
              1. Customer Details
            </h2>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Full Name *
                </label>
                <input
                  required
                  value={customerName}
                  onChange={(e) => setCustomerName(e.target.value)}
                  placeholder="Recipient or buyer name"
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Phone / WhatsApp Number *
                </label>
                <input
                  required
                  value={customerPhone}
                  onChange={(e) => setCustomerPhone(e.target.value)}
                  placeholder="080..."
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>
            </div>
            <div>
              <label className="block text-xs font-semibold text-neutral-700 mb-1">
                Email Address {paymentChoice === 'paystack' ? '*' : '(optional)'}
              </label>
              <input
                type="email"
                required={paymentChoice === 'paystack'}
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
              />
              {paymentChoice === 'paystack' && (
                <p className="mt-1 text-[11px] text-neutral-500">
                  Required by Paystack to send your payment receipt.
                </p>
              )}
            </div>
          </section>

          <section className="rounded-lg bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-base font-bold text-[#282828]">
              2. Delivery Option
            </h2>
            <div className="space-y-2.5">
              {DELIVERY_OPTIONS.map((opt) => {
                const active = opt.id === deliveryMethod;
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start justify-between gap-3 rounded-lg border p-4 cursor-pointer transition-colors ${
                      active
                        ? 'border-[#F68B1E] bg-orange-50/50'
                        : 'border-neutral-200 hover:border-neutral-300'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="deliveryMethod"
                        checked={active}
                        onChange={() => setDeliveryMethod(opt.id)}
                        className="mt-1 accent-[#F68B1E]"
                      />
                      <div>
                        <p className="text-sm font-semibold text-[#282828]">{opt.label}</p>
                        <p className="text-xs text-neutral-500 mt-0.5">{opt.description}</p>
                        <p className="text-[11px] font-medium text-[#F68B1E] mt-1">
                          {opt.estimate}
                        </p>
                      </div>
                    </div>
                    <span className="text-sm font-bold text-[#282828] tabular-nums whitespace-nowrap">
                      {opt.feeNgn === 0 ? 'Free' : formatNaira(opt.feeNgn)}
                    </span>
                  </label>
                );
              })}
            </div>

            {deliveryMethod !== 'pickup' && (
              <div className="pt-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Delivery Address &amp; Landmark *
                </label>
                <input
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder="Street, area, city, state, nearest landmark"
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
              </div>
            )}
          </section>

          <section className="rounded-lg bg-white p-6 shadow-sm space-y-3">
            <div className="flex items-center gap-2">
              <Gift className="h-4 w-4 text-[#F68B1E]" />
              <h2 className="font-display text-base font-bold text-[#282828]">
                3. Optional Gift Note
              </h2>
            </div>
            <textarea
              rows={2}
              value={giftNote}
              onChange={(e) => setGiftNote(e.target.value)}
              placeholder="Write a personal birthday, thank-you, or celebration card message..."
              className="w-full rounded-md border border-neutral-300 p-3 text-sm focus:border-[#F68B1E] focus:outline-none"
            />
          </section>

          <section className="rounded-lg bg-white p-6 shadow-sm space-y-3">
            <h2 className="font-display text-base font-bold text-[#282828]">
              4. Choose Payment Method
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3.5 cursor-pointer transition-colors ${
                  paymentChoice === 'bank_transfer'
                    ? 'border-[#F68B1E] bg-orange-50/60'
                    : 'border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <input
                  type="radio"
                  name="checkoutPaymentMethod"
                  checked={paymentChoice === 'bank_transfer'}
                  onChange={() => {
                    setPaymentChoice('bank_transfer');
                    setError('');
                    setCancelNotice('');
                  }}
                  className="mt-1 accent-[#F68B1E]"
                />
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-[#282828]">
                    <Landmark className="h-4 w-4 text-[#F68B1E] shrink-0" />
                    <span>Bank Transfer (Copy)</span>
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Shows your Paystack account number here with a working Copy button.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3.5 cursor-pointer transition-colors ${
                  paymentChoice === 'paystack'
                    ? 'border-[#F68B1E] bg-orange-50/60'
                    : 'border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <input
                  type="radio"
                  name="checkoutPaymentMethod"
                  checked={paymentChoice === 'paystack'}
                  onChange={() => {
                    setPaymentChoice('paystack');
                    setError('');
                    setCancelNotice('');
                  }}
                  className="mt-1 accent-[#F68B1E]"
                />
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-[#282828]">
                    <CreditCard className="h-4 w-4 text-[#F68B1E] shrink-0" />
                    <span>Card / USSD</span>
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Pay via Paystack debit card, USSD, or full checkout page.
                  </p>
                </div>
              </label>

              <label
                className={`flex items-start gap-2.5 rounded-lg border p-3.5 cursor-pointer transition-colors ${
                  paymentChoice === 'whatsapp_transfer'
                    ? 'border-[#F68B1E] bg-orange-50/60'
                    : 'border-neutral-200 hover:border-neutral-300'
                }`}
              >
                <input
                  type="radio"
                  name="checkoutPaymentMethod"
                  checked={paymentChoice === 'whatsapp_transfer'}
                  onChange={() => {
                    setPaymentChoice('whatsapp_transfer');
                    setError('');
                    setCancelNotice('');
                  }}
                  className="mt-1 accent-[#F68B1E]"
                />
                <div className="min-w-0">
                  <p className="flex items-center gap-1.5 text-sm font-bold text-[#282828]">
                    <MessageCircle className="h-4 w-4 text-emerald-700 shrink-0" />
                    <span>WhatsApp Order</span>
                  </p>
                  <p className="mt-0.5 text-xs text-neutral-500">
                    Send cart on WhatsApp &amp; get direct bakery bank details.
                  </p>
                </div>
              </label>
            </div>
          </section>
        </div>

        {/* Right: Order Summary & Primary WhatsApp Checkout */}
        <aside className="lg:col-span-5 rounded-lg bg-white p-6 shadow-sm space-y-5 lg:sticky lg:top-36">
          <h2 className="font-display text-base font-bold text-[#282828] border-b border-neutral-100 pb-3">
            Order Summary
          </h2>

          <ul className="divide-y divide-neutral-100 max-h-72 overflow-y-auto pr-1">
            {cart.map((item) => (
              <li key={item.productId} className="flex items-center gap-3 py-3">
                <div className="h-12 w-14 shrink-0 overflow-hidden rounded bg-neutral-100">
                  <ProductImage src={item.imageUrl} alt={item.name} />
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-[#282828]">{item.name}</p>
                  <p className="text-xs text-neutral-500 tabular-nums">
                    Qty {item.quantity} × {formatNaira(item.priceNgn)}
                  </p>
                </div>
                <span className="text-sm font-semibold text-[#282828] tabular-nums shrink-0">
                  {formatNaira(item.priceNgn * item.quantity)}
                </span>
              </li>
            ))}
          </ul>

          <div className="space-y-2 border-t border-neutral-100 pt-4 text-sm">
            <div className="flex justify-between text-neutral-600">
              <span>Items Subtotal</span>
              <span className="tabular-nums">{formatNaira(cartSubtotalNgn)}</span>
            </div>
            <div className="flex justify-between text-neutral-600">
              <span>{selectedDelivery.label}</span>
              <span className="tabular-nums">
                {selectedDelivery.feeNgn === 0 ? 'Free' : formatNaira(selectedDelivery.feeNgn)}
              </span>
            </div>
            <div className="flex justify-between text-lg font-bold text-[#282828] pt-2 border-t border-neutral-100">
              <span>Total</span>
              <span className="text-[#F68B1E] tabular-nums">{formatNaira(totalNgn)}</span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="space-y-2.5 border-t border-neutral-100 pt-4">
            <p className="text-xs font-semibold text-neutral-700">Payment Method</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => {
                  setPaymentChoice('bank_transfer');
                  setError('');
                  setCancelNotice('');
                }}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                  paymentChoice === 'bank_transfer'
                    ? 'border-[#F68B1E] bg-orange-50/70 text-[#282828]'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300'
                }`}
              >
                <Landmark className="h-3.5 w-3.5 shrink-0 text-[#F68B1E]" />
                <span>Transfer</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentChoice('paystack');
                  setError('');
                  setCancelNotice('');
                }}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                  paymentChoice === 'paystack'
                    ? 'border-[#F68B1E] bg-orange-50/70 text-[#282828]'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300'
                }`}
              >
                <CreditCard className="h-3.5 w-3.5 shrink-0 text-[#F68B1E]" />
                <span>Card/USSD</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setPaymentChoice('whatsapp_transfer');
                  setError('');
                  setCancelNotice('');
                }}
                className={`flex items-center gap-1.5 rounded-md border px-2.5 py-2 text-left text-[11px] font-semibold transition-colors cursor-pointer ${
                  paymentChoice === 'whatsapp_transfer'
                    ? 'border-[#F68B1E] bg-orange-50/70 text-[#282828]'
                    : 'border-neutral-200 bg-white text-neutral-600 hover:border-neutral-300'
                }`}
              >
                <MessageCircle className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                <span>WhatsApp</span>
              </button>
            </div>
          </div>

          {usingPlaceholderKey && paymentChoice !== 'whatsapp_transfer' && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>
                Live Paystack keys are not configured yet in this environment. Set{' '}
                <span className="font-mono">VITE_PAYSTACK_PUBLIC_KEY</span> and{' '}
                <span className="font-mono">PAYSTACK_SECRET_KEY</span> in Settings → Secrets, or use WhatsApp.
              </span>
            </div>
          )}

          {cancelNotice && (
            <div className="flex items-start gap-2 rounded-md border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
              <AlertCircle className="h-4 w-4 shrink-0 text-amber-600 mt-0.5" />
              <span>{cancelNotice}</span>
            </div>
          )}

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          {/* Native Copyable Bank Transfer Account Card */}
          {paymentChoice === 'bank_transfer' && transferDetails ? (
            <div className="rounded-lg border-2 border-[#F68B1E]/50 bg-orange-50/50 p-4 space-y-3.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs font-bold text-[#282828]">
                    Transfer to this Account
                  </p>
                  <p className="text-[11px] text-neutral-600">
                    Order <span className="font-mono font-semibold">{transferDetails.trackingId}</span>
                  </p>
                </div>
                {transferCountdown && (
                  <span className="inline-flex items-center gap-1 rounded bg-white px-2 py-1 text-[11px] font-mono font-semibold text-neutral-700 border border-neutral-200">
                    <Clock className="h-3 w-3 text-[#F68B1E]" />
                    {transferCountdown}
                  </span>
                )}
              </div>

              <div className="rounded-md bg-white border border-neutral-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-neutral-500">Bank Name</span>
                  <span className="font-bold text-[#282828] text-right">
                    {transferDetails.bankName}
                  </span>
                </div>

                <div className="border-t border-neutral-100 pt-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                      Account Number
                    </p>
                    <p
                      id="paystack-transfer-acct-num"
                      className="font-mono text-xl font-extrabold tracking-wider text-[#282828] tabular-nums select-all"
                    >
                      {transferDetails.accountNumber}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(
                        transferDetails.accountNumber,
                        'account',
                        'Account number copied! Paste it into your bank app.',
                        'paystack-transfer-acct-num',
                      )
                    }
                    className={`inline-flex h-9 shrink-0 items-center gap-1.5 rounded-md px-3 text-xs font-bold transition-colors cursor-pointer ${
                      copiedField === 'account'
                        ? 'bg-emerald-700 text-white'
                        : 'bg-[#F68B1E] text-white hover:bg-[#E0760C]'
                    }`}
                  >
                    {copiedField === 'account' ? (
                      <>
                        <Check className="h-3.5 w-3.5" />
                        <span>COPIED</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5" />
                        <span>COPY</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="border-t border-neutral-100 pt-2 flex items-center justify-between gap-2 text-xs">
                  <span className="text-neutral-500">Account Name</span>
                  <span className="font-semibold text-[#282828] text-right truncate">
                    {transferDetails.accountName}
                  </span>
                </div>

                <div className="border-t border-neutral-100 pt-2 flex items-center justify-between gap-2">
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                      Exact Amount
                    </p>
                    <p
                      id="paystack-transfer-amount"
                      className="font-display text-base font-bold text-[#F68B1E] tabular-nums select-all"
                    >
                      {formatNaira(transferDetails.amountNgn)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(
                        String(Math.round(transferDetails.amountNgn)),
                        'amount',
                        'Exact amount copied!',
                        'paystack-transfer-amount',
                      )
                    }
                    className="inline-flex h-8 shrink-0 items-center gap-1 rounded border border-neutral-300 bg-neutral-50 px-2.5 text-[11px] font-semibold text-[#282828] hover:bg-neutral-100 cursor-pointer"
                  >
                    {copiedField === 'amount' ? (
                      <>
                        <Check className="h-3 w-3 text-emerald-700" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3 w-3 text-neutral-600" />
                        <span>Copy Amount</span>
                      </>
                    )}
                  </button>
                </div>
              </div>

              {transferStatusNote && (
                <p className="rounded bg-amber-50 border border-amber-200 px-2.5 py-2 text-[11px] text-amber-900">
                  {transferStatusNote}
                </p>
              )}

              <button
                type="button"
                disabled={checkingTransfer}
                onClick={() => void handleCheckBankTransfer()}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 disabled:opacity-60 transition-colors cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 shrink-0 ${checkingTransfer ? 'animate-spin' : ''}`} />
                <span>
                  {checkingTransfer
                    ? 'CHECKING WITH PAYSTACK...'
                    : 'I HAVE SENT THE TRANSFER'}
                </span>
              </button>

              <p className="text-[10px] text-center text-neutral-600">
                We automatically check every few seconds once you tap Copy. Tap again if you need a fresh account after expiry.
              </p>
            </div>
          ) : (
            <button
              type="button"
              disabled={submitting || initializingHosted || generatingTransfer}
              onClick={handleCheckoutSubmit}
              className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#F68B1E] px-5 text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {paymentChoice === 'bank_transfer' ? (
                <>
                  <Landmark className="h-4 w-4 shrink-0" />
                  <span>
                    {generatingTransfer
                      ? 'GENERATING ACCOUNT NUMBER...'
                      : `GET TRANSFER ACCOUNT • ${formatNaira(totalNgn)}`}
                  </span>
                </>
              ) : paymentChoice === 'paystack' ? (
                <>
                  <CreditCard className="h-4 w-4 shrink-0" />
                  <span>
                    {submitting ? 'OPENING PAYSTACK...' : `PAY NOW • ${formatNaira(totalNgn)}`}
                  </span>
                </>
              ) : (
                <>
                  <MessageCircle className="h-4 w-4 shrink-0" />
                  <span>
                    {submitting ? 'PREPARING YOUR ORDER...' : 'ORDER VIA WHATSAPP'}
                  </span>
                </>
              )}
            </button>
          )}

          {paymentChoice === 'paystack' && (
            <div className="space-y-2.5">
              {!hostedPayUrl ? (
                <button
                  type="button"
                  disabled={submitting || initializingHosted}
                  onClick={() => void handleHostedPaystack()}
                  className="flex h-10 w-full items-center justify-center gap-2 rounded-md border border-neutral-300 bg-white px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-50 disabled:opacity-60 transition-colors cursor-pointer"
                >
                  <ExternalLink className="h-3.5 w-3.5 shrink-0 text-[#F68B1E]" />
                  <span>
                    {initializingHosted
                      ? 'PREPARING FULL PAYSTACK PAGE...'
                      : 'Open Full Paystack Page'}
                  </span>
                </button>
              ) : (
                <div className="rounded-lg border border-emerald-200 bg-emerald-50/80 p-3.5 space-y-2.5">
                  <div className="space-y-0.5">
                    <p className="text-xs font-bold text-emerald-950">
                      Standalone Paystack page ready ({hostedTrackingId})
                    </p>
                    <p className="text-[11px] text-emerald-900">
                      Opens Paystack in its own tab outside this page.
                    </p>
                  </div>
                  <a
                    href={hostedPayUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex h-10 w-full items-center justify-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
                  >
                    <ExternalLink className="h-3.5 w-3.5 shrink-0" />
                    <span>OPEN PAYSTACK PAYMENT PAGE</span>
                  </a>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(
                        hostedPayUrl,
                        'link',
                        'Payment link copied! Paste it into your browser to pay.',
                      )
                    }
                    className="flex h-9 w-full items-center justify-center gap-1.5 rounded-md border border-emerald-300 bg-white px-3 text-[11px] font-semibold text-emerald-900 hover:bg-emerald-50 transition-colors cursor-pointer"
                  >
                    {copiedField === 'link' ? (
                      <>
                        <Check className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span>Payment Link Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-3.5 w-3.5 shrink-0 text-emerald-700" />
                        <span>Copy Payment Link</span>
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          )}

          <p className="flex items-center justify-center gap-1.5 text-[11px] text-center text-neutral-500">
            {paymentChoice !== 'whatsapp_transfer' ? (
              <>
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                <span>
                  Secured by Paystack (NGN). Charged {formatNaira(totalNgn)} ({nairaToKobo(totalNgn).toLocaleString()} Kobo).
                </span>
              </>
            ) : (
              <span>
                Your order summary, total in Naira (₦), address, and phone number are prepared for instant confirmation via WhatsApp or bank transfer.
              </span>
            )}
          </p>
        </aside>
      </div>
    </div>
  );
}
