import { useState, useEffect, type FormEvent } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  PackageSearch,
  CheckCircle2,
  Clock,
  ChefHat,
  Truck,
  Home,
  MessageCircle,
} from 'lucide-react';
import { PrintableReceipt } from '../components/PrintableReceipt';
import { useStore } from '../context/StoreContext';
import {
  ORDER_STATUS_STEPS,
  ORDER_STATUS_LABELS,
} from '../lib/constants';
import { buildWhatsAppLink } from '../lib/format';
import { buildOrderWhatsAppMessage } from '../lib/whatsapp';
import type { OrderRecord } from '../lib/types';

const STEP_ICONS = [Clock, ChefHat, Truck, Home];

export function TrackOrderPage() {
  const [searchParams] = useSearchParams();
  const { config } = useStore();

  const [trackingId, setTrackingId] = useState(searchParams.get('id') || '');
  const [phone, setPhone] = useState('');
  const [order, setOrder] = useState<OrderRecord | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const paramId = searchParams.get('id');
    if (paramId) setTrackingId(paramId.toUpperCase());
  }, [searchParams]);

  const handleTrack = async (e: FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setOrder(null);
    try {
      const res = await fetch('/api/track-order', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          trackingId: trackingId.trim().toUpperCase(),
          phone: phone.trim(),
        }),
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(
          data?.error || 'No order found matching that Order ID and phone number.',
        );
      }
      setOrder(data.order);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : 'Unable to look up your order right now.',
      );
    } finally {
      setLoading(false);
    }
  };

  const currentStepIndex = order
    ? Math.max(0, ORDER_STATUS_STEPS.indexOf(order.trackingStatus as (typeof ORDER_STATUS_STEPS)[number]))
    : -1;

  return (
    <div className="mx-auto max-w-[920px] px-4 py-8 space-y-6">
      <div className="no-print rounded-lg bg-white p-6 sm:p-8 shadow-sm">
        <div className="flex items-center gap-3 mb-4">
          <span className="flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-[#F68B1E]">
            <PackageSearch className="h-5 w-5" />
          </span>
          <div>
            <h1 className="font-display text-2xl font-bold text-[#282828]">
              Track Your Order
            </h1>
            <p className="text-sm text-neutral-500">
              Enter your Order ID (e.g., HSN-1042) and phone number used at checkout.
            </p>
          </div>
        </div>

        <form onSubmit={handleTrack} className="grid grid-cols-1 gap-3 sm:grid-cols-12 mt-5">
          <div className="sm:col-span-5">
            <label className="sr-only" htmlFor="track-order-id">Order ID</label>
            <input
              id="track-order-id"
              required
              value={trackingId}
              onChange={(e) => setTrackingId(e.target.value.toUpperCase())}
              placeholder="Order ID (e.g. HSN-1042A)"
              className="h-11 w-full rounded-md border border-neutral-300 px-3.5 text-sm uppercase tracking-wide text-[#282828] focus:border-[#F68B1E] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-4">
            <label className="sr-only" htmlFor="track-phone">Phone Number</label>
            <input
              id="track-phone"
              required
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="Phone number"
              className="h-11 w-full rounded-md border border-neutral-300 px-3.5 text-sm text-[#282828] focus:border-[#F68B1E] focus:outline-none"
            />
          </div>
          <div className="sm:col-span-3">
            <button
              type="submit"
              disabled={loading}
              className="h-11 w-full rounded-md bg-[#F68B1E] px-5 text-xs font-semibold tracking-wide text-white hover:bg-[#E0760C] disabled:opacity-60 transition-colors cursor-pointer"
            >
              {loading ? 'CHECKING...' : 'TRACK ORDER'}
            </button>
          </div>
        </form>

        {error && (
          <div className="mt-4 rounded-md border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
            {error}
          </div>
        )}
      </div>

      {order && (
        <div className="space-y-5">
          {/* 4-Step Tracking Progress */}
          <div className="no-print rounded-lg bg-white p-6 shadow-sm space-y-4">
            <h2 className="font-display text-lg font-bold text-[#282828]">
              Live Progress for {order.trackingId}
            </h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-4">
              {ORDER_STATUS_STEPS.map((step, index) => {
                const Icon = STEP_ICONS[index] || CheckCircle2;
                const isDone = index <= currentStepIndex;
                const isCurrent = index === currentStepIndex;
                return (
                  <div
                    key={step}
                    className={`flex flex-col items-start sm:items-center text-left sm:text-center rounded-lg border p-3.5 transition-colors ${
                      isCurrent
                        ? 'border-[#F68B1E] bg-orange-50'
                        : isDone
                          ? 'border-emerald-200 bg-emerald-50/60'
                          : 'border-neutral-200 bg-neutral-50'
                    }`}
                  >
                    <span
                      className={`flex h-9 w-9 items-center justify-center rounded-full mb-2 ${
                        isCurrent
                          ? 'bg-[#F68B1E] text-white'
                          : isDone
                            ? 'bg-emerald-600 text-white'
                            : 'bg-neutral-200 text-neutral-500'
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </span>
                    <p className="text-xs font-semibold text-[#282828]">
                      {ORDER_STATUS_LABELS[step] || step}
                    </p>
                    <p className="text-[11px] text-neutral-500 mt-0.5">
                      {isCurrent ? 'Current stage' : isDone ? 'Completed' : 'Upcoming'}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Order Summary / Official Receipt (locked until Paid) */}
          <PrintableReceipt order={order} showActions />

          <div className="no-print flex flex-wrap items-center gap-3">
            {order.paymentStatus === 'Paid' && (
              <a
                href={buildWhatsAppLink(
                  config.whatsappNumber,
                  buildOrderWhatsAppMessage(order),
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex h-10 items-center gap-2 rounded-md bg-emerald-700 px-4 text-xs font-semibold text-white hover:bg-emerald-800 transition-colors"
              >
                <MessageCircle className="h-4 w-4" />
                <span>Send Paid Receipt on WhatsApp</span>
              </a>
            )}
            <a
              href={buildWhatsAppLink(
                config.whatsappNumber,
                `Hello Hosanna Bakery & Gifted Collections, I am checking on my order ${order.trackingId} (${order.customerName}).`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-10 items-center gap-2 rounded-md border border-[#F68B1E] bg-white px-4 text-xs font-semibold text-[#F68B1E] hover:bg-orange-50 transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              <span>Message Support on WhatsApp</span>
            </a>
            <Link
              to="/shop"
              className="inline-flex h-10 items-center rounded-md bg-neutral-200 px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-300 transition-colors"
            >
              Continue Shopping
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
