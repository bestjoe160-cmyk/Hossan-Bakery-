import { DELIVERY_OPTIONS } from './constants';
import type { OrderRecord } from './types';

export const TRACKING_LINK = 'https://www.hosannacollections.online';

export type SalesDateRange = 'today' | 'last_7_days' | 'this_month' | 'all';

export const SALES_DATE_RANGE_OPTIONS: ReadonlyArray<{
  id: SalesDateRange;
  label: string;
}> = [
  { id: 'today', label: 'Today' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'all', label: 'All Orders' },
];

export const SALES_REPORT_COLUMNS = [
  'Order ID',
  'Date & Time',
  'Customer Name',
  'Phone Number',
  'Delivery Type/Address',
  'Items Ordered',
  'Total Amount (NGN)',
  'Payment Method',
  'Payment Status',
  'Paystack Reference',
  'Order Status',
] as const;

/**
 * Formats a Nigerian phone number into international WhatsApp format:
 * - strips spaces, dashes, and non-digits
 * - removes leading "+" if present
 * - replaces leading "0" with "234"
 */
export function formatNigerianWhatsAppPhone(phone: string): string {
  let cleaned = (phone || '').trim().replace(/[\s\-()]/g, '');
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.slice(1);
  }
  cleaned = cleaned.replace(/\D/g, '');
  if (cleaned.startsWith('0')) {
    cleaned = `234${cleaned.slice(1)}`;
  }
  return cleaned;
}

/**
 * Generates a clean, pre-filled status notification message for the customer
 * based on the order's current tracking status.
 */
export function buildCustomerStatusMessage(order: OrderRecord): string {
  const customer = order.customerName || 'Valued Customer';
  const orderId = order.trackingId;
  const status = order.trackingStatus || 'Pending';
  const normalized = status.trim().toLowerCase();

  let statusLine: string;

  switch (normalized) {
    case 'confirmed':
      statusLine = `Your order *${orderId}* has been *Confirmed*! Our team has received your order and will begin preparing it shortly.`;
      break;
    case 'baking / preparing':
    case 'baking':
    case 'preparing':
      statusLine = `Great news! Your order *${orderId}* is currently *Baking / Preparing* fresh in our kitchen.`;
      break;
    case 'out for delivery':
      statusLine = `Your order *${orderId}* is now *Out for Delivery*! Please keep your phone nearby for our rider.`;
      break;
    case 'ready for pickup':
      statusLine = `Your order *${orderId}* is *Ready for Pickup* at our Auchi store (KM 132, Benin/Abuja Okene Expressway). We look forward to seeing you!`;
      break;
    case 'delivered':
      statusLine = `Your order *${orderId}* has been *Delivered*! Thank you for choosing Hosanna Bakery & Gifted Collections. We hope you enjoy every bite!`;
      break;
    case 'pending':
      statusLine = `We have received your order *${orderId}* (Status: *Pending*) and our team is reviewing it now.`;
      break;
    default:
      statusLine = `Here is an update on your order *${orderId}*: your current status is *${status}*.`;
      break;
  }

  return [
    `Hello ${customer},`,
    ``,
    statusLine,
    ``,
    `Order ID: ${orderId}`,
    `Current Status: ${status}`,
    `Track your order: ${TRACKING_LINK}`,
    ``,
    `Thank you for shopping with Hosanna Bakery & Gifted Collections!`,
  ].join('\n');
}

/**
 * Builds the direct https://wa.me/... URL for one-click customer notifications.
 */
export function buildCustomerStatusWhatsAppUrl(order: OrderRecord): string {
  const formattedPhone = formatNigerianWhatsAppPhone(order.customerPhone);
  const message = buildCustomerStatusMessage(order);
  return `https://wa.me/${formattedPhone}?text=${encodeURIComponent(message)}`;
}

/**
 * Filters orders by a local calendar date range.
 */
export function filterOrdersByDateRange(
  orders: OrderRecord[],
  range: SalesDateRange,
  now: Date = new Date(),
): OrderRecord[] {
  if (range === 'all') return orders;

  const endOfToday = new Date(
    now.getFullYear(),
    now.getMonth(),
    now.getDate(),
    23,
    59,
    59,
    999,
  );

  let start: Date;
  if (range === 'today') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
  } else if (range === 'last_7_days') {
    start = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6, 0, 0, 0, 0);
  } else {
    // 'this_month'
    start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
  }

  const startMs = start.getTime();
  const endMs = endOfToday.getTime();

  return orders.filter((order) => {
    if (!order.createdAt) return false;
    const createdMs = new Date(order.createdAt).getTime();
    if (Number.isNaN(createdMs)) return false;
    return createdMs >= startMs && createdMs <= endMs;
  });
}

function escapeCsvCell(value: unknown): string {
  const raw = value === null || value === undefined ? '' : String(value);
  if (/[",\r\n]/.test(raw)) {
    return `"${raw.replace(/"/g, '""')}"`;
  }
  return raw;
}

function formatDateTimeForCsv(dateInput: string | null | undefined): string {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (Number.isNaN(date.getTime())) return String(dateInput);
  return date.toLocaleString('en-NG', {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  });
}

function formatDeliveryForCsv(order: OrderRecord): string {
  const optionLabel =
    DELIVERY_OPTIONS.find((opt) => opt.id === order.deliveryMethod)?.label ||
    order.deliveryMethod ||
    'Store Pickup';
  const address = (order.deliveryAddress || '').trim();
  if (!address) return optionLabel;
  return `${optionLabel} - ${address}`;
}

function formatPaymentMethodForCsv(method: string): string {
  switch ((method || '').toLowerCase().trim()) {
    case 'paystack':
      return 'Paystack Online';
    case 'whatsapp_transfer':
      return 'WhatsApp / Bank Transfer';
    case 'bank_transfer':
      return 'Bank Transfer';
    case 'pickup':
    case 'pay_on_pickup':
      return 'Pay on Pickup';
    default:
      return method || 'N/A';
  }
}

function getLocalIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Generates the RFC-4180 escaped CSV string for the provided orders.
 */
export function buildSalesReportCsv(orders: OrderRecord[]): string {
  const header = SALES_REPORT_COLUMNS.map(escapeCsvCell).join(',');

  const rows = orders.map((order) => {
    const itemsList = (order.items || [])
      .map((item) => `${item.name} x${item.quantity}`)
      .join(', ');

    const row: Array<string | number> = [
      order.trackingId,
      formatDateTimeForCsv(order.createdAt),
      order.customerName,
      order.customerPhone,
      formatDeliveryForCsv(order),
      itemsList,
      Math.round(Number(order.totalNgn) || 0),
      formatPaymentMethodForCsv(order.paymentMethod),
      order.paymentStatus,
      order.paymentReference || 'N/A',
      order.trackingStatus,
    ];

    return row.map(escapeCsvCell).join(',');
  });

  return `\uFEFF${[header, ...rows].join('\r\n')}`;
}

/**
 * Triggers an automatic browser download of Hosanna_Sales_Report_YYYY-MM-DD.csv
 * and returns the filename used.
 */
export function downloadSalesReportCsv(
  orders: OrderRecord[],
  now: Date = new Date(),
): string {
  const filename = `Hosanna_Sales_Report_${getLocalIsoDate(now)}.csv`;
  const csvContent = buildSalesReportCsv(orders);
  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);

  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);

  return filename;
}
