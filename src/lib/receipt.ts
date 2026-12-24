import { DELIVERY_OPTIONS, STORE_ADDRESS, STORE_NAME, STORE_PHONE } from './constants';
import { formatNaira, formatShortDate } from './format';
import type { OrderRecord } from './types';

export function buildPlainTextReceipt(order: OrderRecord, storePhone = STORE_PHONE): string {
  const deliveryLabel =
    DELIVERY_OPTIONS.find((d) => d.id === order.deliveryMethod)?.label ||
    order.deliveryMethod;

  const lines = [
    '================================================',
    `       ${STORE_NAME.toUpperCase()}`,
    `  ${STORE_ADDRESS}`,
    `  Tel: ${storePhone}`,
    '================================================',
    `OFFICIAL ORDER RECEIPT`,
    `Order ID:       ${order.trackingId}`,
    `Date:           ${formatShortDate(order.createdAt)}`,
    `Payment Status: ${order.paymentStatus}`,
    `Order Status:   ${order.trackingStatus}`,
    '------------------------------------------------',
    `Customer:       ${order.customerName}`,
    `Phone:          ${order.customerPhone}`,
    order.customerEmail ? `Email:          ${order.customerEmail}` : null,
    `Delivery:       ${deliveryLabel}`,
    `Address:        ${order.deliveryAddress || STORE_ADDRESS}`,
    order.giftNote ? `Gift Note:      ${order.giftNote}` : null,
    '------------------------------------------------',
    'ITEMS',
    ...order.items.map(
      (item) =>
        `${item.name}\n  ${item.quantity} x ${formatNaira(item.priceNgn)} = ${formatNaira(
          item.priceNgn * item.quantity,
        )}`,
    ),
    '------------------------------------------------',
    `Subtotal:       ${formatNaira(order.subtotalNgn)}`,
    `Delivery Fee:   ${order.deliveryFeeNgn === 0 ? 'Free' : formatNaira(order.deliveryFeeNgn)}`,
    `TOTAL:          ${formatNaira(order.totalNgn)}`,
    '================================================',
    'Thank you for shopping with Hosanna Bakery &',
    'Gifted Collections! Fresh daily from Auchi.',
    '================================================',
  ];

  return lines.filter((line) => line !== null).join('\n');
}

export function downloadReceiptFile(order: OrderRecord, storePhone = STORE_PHONE): void {
  const text = buildPlainTextReceipt(order, storePhone);
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = `Hosanna-Receipt-${order.trackingId}.txt`;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function triggerPrintReceipt(onPrintComplete?: () => void): void {
  const previousTitle = document.title;
  try {
    window.print();
  } finally {
    document.title = previousTitle;
    if (onPrintComplete) onPrintComplete();
  }
}
