import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  MessageCircle,
  CheckCircle2,
  Gift,
  ShoppingBag,
  ArrowRight,
} from 'lucide-react';
import { ProductImage } from '../components/ProductImage';
import { PrintableReceipt } from '../components/PrintableReceipt';
import { useStore } from '../context/StoreContext';
import { DELIVERY_OPTIONS, STORE_ADDRESS, type DeliveryMethodId } from '../lib/constants';
import { buildWhatsAppLink, formatNaira } from '../lib/format';
import type { OrderRecord } from '../lib/types';

export function CheckoutPage() {
  const { cart, cartSubtotalNgn, clearCart, config, showToast } = useStore();

  const [customerName, setCustomerName] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [deliveryMethod, setDeliveryMethod] = useState<DeliveryMethodId>('auchi_dispatch');
  const [deliveryAddress, setDeliveryAddress] = useState('');
  const [giftNote, setGiftNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [receipt, setReceipt] = useState<OrderRecord | null>(null);

  const selectedDelivery =
    DELIVERY_OPTIONS.find((opt) => opt.id === deliveryMethod) ?? DELIVERY_OPTIONS[0];
  const totalNgn = cartSubtotalNgn + selectedDelivery.feeNgn;

  const validateForm = (): boolean => {
    if (cart.length === 0) {
      setError('Your cart is empty. Add items before checking out.');
      return false;
    }
    if (customerName.trim().length < 2) {
      setError('Please enter your full name.');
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

  const buildOrderWhatsAppMessage = (order: OrderRecord): string => {
    const itemLines = order.items.map(
      (item) =>
        `• ${item.name} × ${item.quantity} — ${formatNaira(item.priceNgn * item.quantity)}`,
    );
    const deliveryLabel =
      DELIVERY_OPTIONS.find((d) => d.id === order.deliveryMethod)?.label ||
      order.deliveryMethod;

    return [
      `Hello Hosanna Bakery & Gifted Collections!`,
      `I would like to place an order.`,
      ``,
      `*Order ID:* ${order.trackingId}`,
      `*Customer:* ${order.customerName}`,
      `*Phone:* ${order.customerPhone}`,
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

  const handleWhatsAppOrder = async () => {
    if (!validateForm()) return;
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
      setReceipt(order);
      clearCart();
      showToast(`Order ${order.trackingId} saved! Tap below to send it on WhatsApp.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save order.');
    } finally {
      setSubmitting(false);
    }
  };

  if (receipt) {
    const waMessage = buildOrderWhatsAppMessage(receipt);
    const waLink = buildWhatsAppLink(config.whatsappNumber, waMessage);

    return (
      <div className="mx-auto max-w-[780px] px-4 py-8 space-y-5">
        <div className="no-print space-y-4">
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

          <a
            href={waLink}
            target="_blank"
            rel="noopener noreferrer"
            className="flex h-13 w-full items-center justify-center gap-2.5 rounded-md bg-emerald-700 px-6 text-sm font-semibold tracking-wide text-white shadow-sm hover:bg-emerald-800 transition-colors"
          >
            <MessageCircle className="h-5 w-5 shrink-0" />
            <span>SEND ORDER ON WHATSAPP</span>
            <ArrowRight className="h-4 w-4 shrink-0" />
          </a>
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
                Email Address (optional)
              </label>
              <input
                type="email"
                value={customerEmail}
                onChange={(e) => setCustomerEmail(e.target.value)}
                placeholder="you@example.com"
                className="h-10 w-full rounded-md border border-neutral-300 px-3 text-sm focus:border-[#F68B1E] focus:outline-none"
              />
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

          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs text-red-800">
              {error}
            </div>
          )}

          <button
            type="button"
            disabled={submitting}
            onClick={handleWhatsAppOrder}
            className="flex h-12 w-full items-center justify-center gap-2 rounded-md bg-[#F68B1E] px-5 text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] disabled:opacity-60 transition-colors cursor-pointer"
          >
            <MessageCircle className="h-4 w-4 shrink-0" />
            <span>
              {submitting ? 'PREPARING YOUR ORDER...' : 'ORDER VIA WHATSAPP'}
            </span>
          </button>

          <p className="text-[11px] text-center text-neutral-500">
            Your order summary, total in Naira (₦), address, and phone number are prepared for instant confirmation via WhatsApp or bank transfer.
          </p>
        </aside>
      </div>
    </div>
  );
}
