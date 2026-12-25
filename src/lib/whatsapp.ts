import { DELIVERY_OPTIONS, STORE_ADDRESS } from './constants';
import { formatNaira } from './format';
import type { OrderRecord } from './types';

export interface PaidOrderMeta {
  reference: string;
  verified: boolean;
  pendingVerification: boolean;
  paymentChannel?: string;
  paidAt?: string;
}

export function formatPaymentChannel(raw?: string): string {
  const clean = String(raw || '').toLowerCase().trim();
  if (clean === 'bank_transfer' || clean === 'dedicated_nuban') {
    return 'Bank Transfer (Paystack)';
  }
  if (clean === 'card') return 'Debit / Credit Card (Paystack)';
  if (clean === 'ussd') return 'USSD (Paystack)';
  if (clean === 'bank') return 'Bank Account (Paystack)';
  if (clean === 'qr') return 'QR Code (Paystack)';
  return 'Paystack Online Payment (NGN)';
}

export function formatPaymentTimestamp(iso?: string | null): string {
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
}

/**
 * Returns true if the order represents a completed or submitted Paystack payment
 * (never an unpaid ordering-stage inquiry).
 */
export function isPaidOrSubmittedOrder(
  order: OrderRecord,
  paidInfo?: PaidOrderMeta | null,
): boolean {
  if (paidInfo) return true;
  if (order.paymentStatus === 'Paid') return true;
  if (order.paymentStatus === 'Pending Verification') return true;
  if (Boolean(order.paymentReference && order.paymentReference.trim())) return true;
  return false;
}

export function buildOrderWhatsAppMessage(
  order: OrderRecord,
  paidInfo?: PaidOrderMeta | null,
): string {
  const deliveryLabel =
    DELIVERY_OPTIONS.find((d) => d.id === order.deliveryMethod)?.label ||
    order.deliveryMethod;

  const totalQty = order.items.reduce((sum, item) => sum + item.quantity, 0);

  if (isPaidOrSubmittedOrder(order, paidInfo)) {
    const isVerifiedPaid = paidInfo ? paidInfo.verified : order.paymentStatus === 'Paid';
    const reference = paidInfo?.reference || order.paymentReference || 'N/A';
    const channelLabel = formatPaymentChannel(paidInfo?.paymentChannel);
    const timestamp = formatPaymentTimestamp(paidInfo?.paidAt || order.createdAt);

    const detailedItems = order.items.map(
      (item, index) =>
        `${index + 1}. ${item.name}\n   Qty: ${item.quantity} × ${formatNaira(item.priceNgn)} = ${formatNaira(item.priceNgn * item.quantity)}`,
    );

    return [
      `Hello Hosanna Bakery & Gifted Collections!`,
      isVerifiedPaid
        ? `✅ *PAYMENT CONFIRMED — ORDER RECEIPT*`
        : `*PAYMENT SUBMITTED — ORDER RECEIPT*`,
      ``,
      `*--- PAYMENT DETAILS ---*`,
      `Order ID: ${order.trackingId}`,
      `Payment Status: ${isVerifiedPaid ? 'Paid & Verified (Paystack)' : order.paymentStatus || 'Pending Verification'}`,
      `Payment Method: ${channelLabel}`,
      `Transaction Ref: ${reference}`,
      `Amount Paid: ${formatNaira(order.totalNgn)}`,
      `Date & Time: ${timestamp}`,
      ``,
      `*--- CUSTOMER DETAILS ---*`,
      `Full Name: ${order.customerName}`,
      `Phone / WhatsApp: ${order.customerPhone}`,
      order.customerEmail ? `Email: ${order.customerEmail}` : null,
      ``,
      `*--- DELIVERY DETAILS ---*`,
      `Method: ${deliveryLabel}`,
      `Address / Landmark: ${order.deliveryAddress || STORE_ADDRESS}`,
      order.giftNote ? `Gift Note: ${order.giftNote}` : null,
      ``,
      `*--- PRODUCTS PURCHASED (${totalQty} item${totalQty === 1 ? '' : 's'}) ---*`,
      ...detailedItems,
      ``,
      `Subtotal: ${formatNaira(order.subtotalNgn)}`,
      `Delivery Fee: ${order.deliveryFeeNgn === 0 ? 'Free' : formatNaira(order.deliveryFeeNgn)}`,
      `*TOTAL PAID: ${formatNaira(order.totalNgn)}*`,
      ``,
      `Please confirm receipt of my payment and begin preparing my order. Thank you!`,
    ]
      .filter((line): line is string => line !== null)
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
    .filter((line): line is string => line !== null)
    .join('\n');
}
