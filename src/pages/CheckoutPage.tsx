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
  Trash2,
  Star,
} from 'lucide-react';
import { ProductImage } from '../components/ProductImage';
import { QuantityStepper } from '../components/QuantityStepper';
import { PrintableReceipt } from '../components/PrintableReceipt';
import { FeedbackForm } from '../components/FeedbackForm';
import { useStore } from '../context/StoreContext';
import {
  DELIVERY_OPTIONS,
  PAYSTACK_PUBLIC_KEY,
  type DeliveryMethodId,
} from '../lib/constants';
import { buildWhatsAppLink, formatNaira } from '../lib/format';
import { isPlaceholderPaystackKey, nairaToKobo } from '../lib/paystack';
import {
  buildOrderWhatsAppMessage,
  isPaidOrSubmittedOrder,
  type PaidOrderMeta,
} from '../lib/whatsapp';
import type { DeliveryZone, OrderRecord, Product } from '../lib/types';

interface BankTransferDetails {
  accountNumber: string;
  accountName: string;
  bankName: string;
  isTestAccount?: boolean;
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
  const {
    cart,
    cartSubtotalNgn,
    clearCart,
    updateCartQty,
    removeFromCart,
    config,
    showToast,
  } = useStore();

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
  const [showPostOrderFeedback, setShowPostOrderFeedback] = useState(false);
  const [paystackResult, setPaystackResult] = useState<PaidOrderMeta | null>(null);
  const [waRedirectSeconds, setWaRedirectSeconds] = useState<number | null>(null);
  const [waRedirectDone, setWaRedirectDone] = useState(false);
  const [waAutoCancelled, setWaAutoCancelled] = useState(false);
  const waAnchorRef = useRef<HTMLAnchorElement | null>(null);
  const waTriggeredForRef = useRef<string>('');

  const publicKey = (config.paystackPublicKey || PAYSTACK_PUBLIC_KEY).trim();
  const usingPlaceholderKey = isPlaceholderPaystackKey(publicKey);

  const [productRulesById, setProductRulesById] = useState<
    Record<number, { isPerishable: boolean; deliveryZone: DeliveryZone }>
  >({});

  const cartIdsKey = cart
    .map((item) => item.productId)
    .sort((a, b) => a - b)
    .join(',');

  // Sync live delivery-zone rules so even older localStorage cart items stay accurate
  useEffect(() => {
    if (!cartIdsKey) return;
    let cancelled = false;
    fetch('/api/products', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { products?: Product[] } | null) => {
        if (cancelled || !data?.products) return;
        const map: Record<number, { isPerishable: boolean; deliveryZone: DeliveryZone }> = {};
        for (const p of data.products) {
          map[p.id] = {
            isPerishable: Boolean(p.isPerishable),
            deliveryZone:
              p.deliveryZone === 'auchi_only' || p.deliveryZone === 'edo_state'
                ? p.deliveryZone
                : 'worldwide',
          };
        }
        setProductRulesById(map);
      })
      .catch(() => {
        // Fallback to cached cart fields + server-side validation
      });
    return () => {
      cancelled = true;
    };
  }, [cartIdsKey]);

  const cartZoneFlags = cart.reduce(
    (acc, item) => {
      const live = productRulesById[item.productId];
      const isPerishable = live ? live.isPerishable : Boolean(item.isPerishable);
      const zone: DeliveryZone = live ? live.deliveryZone : item.deliveryZone ?? 'worldwide';
      if (zone === 'auchi_only') acc.hasAuchiOnly = true;
      if (isPerishable || zone === 'edo_state' || zone === 'auchi_only') acc.hasPerishable = true;
      return acc;
    },
    { hasAuchiOnly: false, hasPerishable: false },
  );

  // Prevent selecting Interstate Delivery when the cart contains Auchi-only items
  useEffect(() => {
    if (cartZoneFlags.hasAuchiOnly && deliveryMethod === 'interstate') {
      setDeliveryMethod('auchi_dispatch');
    }
  }, [cartZoneFlags.hasAuchiOnly, deliveryMethod]);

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
    if (deliveryMethod === 'interstate') {
      if (cartZoneFlags.hasAuchiOnly) {
        setError(
          'Some items in your cart are restricted to Auchi pickup or local Auchi dispatch only.',
        );
        return false;
      }
      if (cartZoneFlags.hasPerishable && !/\bedo\b/i.test(deliveryAddress)) {
        setError('Perishable bakery items can only be delivered within Edo State.');
        return false;
      }
    }
    setError('');
    return true;
  };

  // Redirect to WhatsApp automatically after a short 3-second confirmation countdown
  useEffect(() => {
    const isPaidReceipt =
      Boolean(receipt) && isPaidOrSubmittedOrder(receipt!, paystackResult);
    if (!receipt || !isPaidReceipt) {
      setWaRedirectSeconds(null);
      setWaRedirectDone(false);
      setWaAutoCancelled(false);
      return;
    }

    const txRef = paystackResult?.reference || receipt.paymentReference || receipt.trackingId;
    const txKey = `${receipt.trackingId}:${txRef}`;
    if (waTriggeredForRef.current === txKey || waAutoCancelled) return;

    const targetMessage = buildOrderWhatsAppMessage(receipt, paystackResult);
    const targetUrl = buildWhatsAppLink(config.whatsappNumber, targetMessage);

    setWaRedirectSeconds(2);
    let remaining = 2;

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
        window.location.href = targetUrl;
      } else if (waAnchorRef.current) {
        try {
          waAnchorRef.current.click();
        } catch {
          // Keep prominent WhatsApp button visible if preview sandbox blocks auto-opening
        }
      }
    }, 1000);

    return () => window.clearInterval(timer);
  }, [receipt, paystackResult, waAutoCancelled, config.whatsappNumber]);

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

  const handlePaystackPayment = async () => {
    if (!validateForm(true)) return;
    if (usingPlaceholderKey) {
      setError('Online payment is temporarily unavailable. Please select Order via WhatsApp to complete your order.');
      return;
    }
    setSubmitting(true);
    setError('');
    setCancelNotice('');
    setHostedPayUrl('');
    setHostedTrackingId('');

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
          initData?.error || 'Could not start Paystack checkout right now. Please try Bank Transfer or WhatsApp.',
        );
      }

      const inIframe = (() => {
        try {
          return window.self !== window.top;
        } catch {
          return true;
        }
      })();

      if (!inIframe) {
        // Standalone full-page Paystack checkout: native bank account copying works everywhere
        window.location.href = initData.authorizationUrl;
        return;
      }

      setHostedPayUrl(initData.authorizationUrl);
      setHostedTrackingId(order.trackingId);
      setSubmitting(false);
      showToast('Paystack page ready — tap Open Paystack Payment Page below.');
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
      if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement) {
        target.focus();
        target.select();
        target.setSelectionRange(0, target.value.length);
      } else if (target && window.getSelection) {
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
        isTestAccount?: boolean;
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
        accountNumber: transferData.accountNumber.replace(/\D/g, ''),
        accountName: transferData.accountName || 'Paystack Virtual Account',
        bankName: transferData.bankName,
        isTestAccount: Boolean(transferData.isTestAccount),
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
    const isPaidReceipt = isPaidOrSubmittedOrder(receipt, paystackResult);
    const isVerifiedPaid = paystackResult
      ? paystackResult.verified
      : receipt.paymentStatus === 'Paid';
    const displayRef = paystackResult?.reference || receipt.paymentReference;
    const waMessage = buildOrderWhatsAppMessage(receipt, paystackResult);
    const waLink = buildWhatsAppLink(config.whatsappNumber, waMessage);

    return (
      <div className="mx-auto max-w-[780px] px-4 py-8 space-y-5">
        <div className="no-print space-y-4">
          {isPaidReceipt ? (
            <div className="flex items-start gap-3 rounded-lg border border-emerald-200 bg-emerald-50 p-5 text-emerald-950">
              <CheckCircle2 className="h-6 w-6 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm space-y-1.5 flex-1">
                <p className="font-display text-base font-bold">
                  {isVerifiedPaid
                    ? 'Payment Confirmed!'
                    : 'Payment Received — Confirmation Recorded'}
                </p>
                <p className="text-emerald-800">
                  Thank you, <strong>{receipt.customerName}</strong>. Your payment of{' '}
                  <strong className="tabular-nums">{formatNaira(receipt.totalNgn)}</strong> has been
                  received for Order <strong className="tabular-nums">{receipt.trackingId}</strong>.
                </p>
                {displayRef && (
                  <p className="text-xs font-mono text-emerald-900 pt-0.5">
                    Transaction Reference: <strong>{displayRef}</strong>
                  </p>
                )}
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
                {paystackResult?.pendingVerification && (
                  <p className="text-xs text-emerald-800/90 pt-0.5">
                    Our team will confirm settlement automatically once verification keys are active, or you can share this reference on WhatsApp for quick dispatch.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-lg border border-amber-200 bg-amber-50 p-4 text-amber-950">
              <CheckCircle2 className="h-5 w-5 text-amber-600 shrink-0 mt-0.5" />
              <div className="text-sm space-y-1">
                <p className="font-semibold">
                  Order Saved — Awaiting Payment Verification
                </p>
                <p className="text-amber-900">
                  Tap below to send your order on WhatsApp (or upload your transfer receipt inside
                  Live Chat). Your <strong>Official Receipt PDF</strong> will unlock on the{' '}
                  <Link
                    to={`/track?id=${encodeURIComponent(receipt.trackingId)}`}
                    className="font-semibold underline text-[#C86407] hover:text-[#282828]"
                  >
                    Track Order page
                  </Link>{' '}
                  as soon as our team approves your payment.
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
              {isPaidReceipt
                ? 'OPEN WHATSAPP — SEND PAID RECEIPT'
                : 'SEND ORDER ON WHATSAPP'}
            </span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </a>
        </div>

        <PrintableReceipt order={receipt} showActions />

        {/* Subtle Post-Checkout Feedback Prompt */}
        <section className="no-print rounded-lg border border-orange-100 bg-white p-5 shadow-sm space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-3">
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-orange-50 text-[#F68B1E]">
                <Star className="h-4 w-4 fill-[#F68B1E]" />
              </span>
              <div>
                <h2 className="font-display text-sm font-bold text-[#282828]">
                  How was your ordering experience?
                </h2>
                <p className="text-xs text-neutral-500">
                  Takes less than 30 seconds — your review helps us serve Auchi even better.
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setShowPostOrderFeedback((open) => !open)}
              className="inline-flex h-9 items-center justify-center rounded-md border border-[#F68B1E] bg-orange-50 px-3.5 text-xs font-semibold text-[#F68B1E] hover:bg-[#F68B1E] hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              {showPostOrderFeedback ? 'Hide Form' : 'Rate Your Experience'}
            </button>
          </div>

          {showPostOrderFeedback && (
            <div className="border-t border-neutral-100 pt-4">
              <FeedbackForm
                compact
                defaultName={receipt.customerName}
                defaultContact={receipt.customerPhone || receipt.customerEmail}
                defaultCategory="Website & Ordering"
                submitLabel="SEND REVIEW"
              />
            </div>
          )}
        </section>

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
                const disabled = opt.id === 'interstate' && cartZoneFlags.hasAuchiOnly;
                const showEdoNote =
                  opt.id === 'interstate' && cartZoneFlags.hasPerishable && !cartZoneFlags.hasAuchiOnly;
                return (
                  <label
                    key={opt.id}
                    className={`flex items-start justify-between gap-3 rounded-lg border p-4 transition-colors ${
                      disabled
                        ? 'border-neutral-200 bg-neutral-50 opacity-60 cursor-not-allowed'
                        : active
                          ? 'border-[#F68B1E] bg-orange-50/50 cursor-pointer'
                          : 'border-neutral-200 hover:border-neutral-300 cursor-pointer'
                    }`}
                  >
                    <div className="flex items-start gap-3">
                      <input
                        type="radio"
                        name="deliveryMethod"
                        checked={active}
                        disabled={disabled}
                        onChange={() => {
                          if (!disabled) setDeliveryMethod(opt.id);
                        }}
                        className="mt-1 accent-[#F68B1E]"
                      />
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="text-sm font-semibold text-[#282828]">{opt.label}</p>
                          {disabled && (
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-800">
                              Unavailable · Auchi Only Item
                            </span>
                          )}
                          {showEdoNote && (
                            <span className="rounded bg-orange-100 px-2 py-0.5 text-[10px] font-semibold text-[#B45309]">
                              Edo State Only
                            </span>
                          )}
                        </div>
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

            {(cartZoneFlags.hasAuchiOnly || cartZoneFlags.hasPerishable) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900">
                {cartZoneFlags.hasAuchiOnly ? (
                  <>
                    <strong>Auchi Local Fulfillment:</strong> Your cart includes items restricted to
                    Auchi pickup or local Auchi dispatch. Remove them to ship outside Auchi.
                  </>
                ) : (
                  <>
                    <strong>Fresh Bakery Notice:</strong> Perishable bakery items can only be
                    delivered within <strong>Edo State</strong> (Auchi pickup, Auchi dispatch, or
                    Edo State addresses).
                  </>
                )}
              </div>
            )}

            {deliveryMethod !== 'pickup' && (
              <div className="pt-2">
                <label className="block text-xs font-semibold text-neutral-700 mb-1">
                  Delivery Address &amp; Landmark *
                </label>
                <input
                  required
                  value={deliveryAddress}
                  onChange={(e) => setDeliveryAddress(e.target.value)}
                  placeholder={
                    deliveryMethod === 'interstate' && cartZoneFlags.hasPerishable
                      ? 'Street, area, city, Edo State, nearest landmark'
                      : 'Street, area, city, state, nearest landmark'
                  }
                  className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
                />
                {deliveryMethod === 'interstate' && cartZoneFlags.hasPerishable && (
                  <p className="mt-1 text-[11px] text-amber-800">
                    Please include <strong>Edo State</strong> in your address for perishable bakery
                    delivery.
                  </p>
                )}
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

          <ul className="divide-y divide-neutral-100 max-h-80 overflow-y-auto pr-1">
            {cart.map((item) => (
              <li key={item.productId} className="py-3 space-y-2.5">
                <div className="flex items-start gap-3">
                  <div className="h-12 w-14 shrink-0 overflow-hidden rounded bg-neutral-100">
                    <ProductImage src={item.imageUrl} alt={item.name} />
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="line-clamp-2 text-sm font-medium leading-snug text-[#282828]">
                      {item.name}
                    </p>
                    <p className="mt-0.5 text-xs text-neutral-500 tabular-nums">
                      {formatNaira(item.priceNgn)} each
                    </p>
                  </div>
                  <span className="text-sm font-bold text-[#282828] tabular-nums shrink-0">
                    {formatNaira(item.priceNgn * item.quantity)}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 pl-[4.25rem]">
                  <QuantityStepper
                    value={item.quantity}
                    onDecrement={() => updateCartQty(item.productId, item.quantity - 1)}
                    onIncrement={() => updateCartQty(item.productId, item.quantity + 1)}
                    disableDecrement={item.quantity <= 1}
                    disableIncrement={
                      typeof item.maxStock === 'number' && item.quantity >= item.maxStock
                    }
                    itemLabel={item.name}
                  />
                  <button
                    type="button"
                    onClick={() => removeFromCart(item.productId)}
                    aria-label={`Remove ${item.name} from order`}
                    className="inline-flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium text-neutral-500 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                    <span>Remove</span>
                  </button>
                </div>
                {typeof item.maxStock === 'number' && item.quantity >= item.maxStock && (
                  <p className="pl-[4.25rem] text-[11px] font-medium text-[#F68B1E]">
                    Max available stock ({item.maxStock})
                  </p>
                )}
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

              {transferDetails.isTestAccount && (
                <div className="rounded-md border border-amber-300 bg-amber-50 px-3 py-2 text-[11px] font-medium text-amber-950">
                  Test mode account detected ({transferDetails.bankName}) — real bank apps will reject this number. Make sure your server uses your live Paystack secret key (<span className="font-mono">sk_live_...</span>).
                </div>
              )}

              <div className="rounded-md bg-white border border-neutral-200 p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 text-xs">
                  <span className="text-neutral-500">Bank Name</span>
                  <span className="font-bold text-[#282828] text-right">
                    {transferDetails.bankName}
                  </span>
                </div>

                <div className="border-t border-neutral-100 pt-2.5 flex items-center justify-between gap-2">
                  <div className="min-w-0 flex-1">
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-neutral-500">
                      Account Number
                    </p>
                    <input
                      id="paystack-transfer-acct-num"
                      type="text"
                      readOnly
                      inputMode="none"
                      aria-label="Paystack bank transfer account number"
                      value={transferDetails.accountNumber}
                      onFocus={(e) => e.currentTarget.select()}
                      onClick={(e) => e.currentTarget.select()}
                      className="w-full bg-transparent font-mono text-lg sm:text-xl font-extrabold tracking-wide text-[#282828] tabular-nums focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/40 rounded px-0.5 cursor-text"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      void copyTextSafely(
                        transferDetails.accountNumber.replace(/\D/g, ''),
                        'account',
                        '10-digit account number copied! Select the exact bank name in your app.',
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

                <p className="rounded bg-neutral-50 border border-neutral-100 px-2.5 py-1.5 text-[11px] text-neutral-600">
                  In your bank app, select <strong>{transferDetails.bankName}</strong> exactly (not a similarly named bank). This temporary account expires automatically after the timer ends.
                </p>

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
