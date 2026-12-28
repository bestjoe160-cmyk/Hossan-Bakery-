import { jsPDF } from 'jspdf';
import { DELIVERY_OPTIONS, STORE_ADDRESS, STORE_NAME, STORE_PHONE } from './constants';
import { formatShortDate } from './format';
import type { OrderRecord } from './types';

function formatPdfNaira(amount: number): string {
  const safe = Number.isFinite(amount) ? Math.round(amount) : 0;
  // Standard PDF Helvetica does not include the Naira glyph (₦), so use "NGN" for crisp output.
  return `NGN ${safe.toLocaleString('en-NG')}`;
}

export interface ReceiptOptions {
  allowUnpaid?: boolean;
}

export function isReceiptUnlocked(order: OrderRecord): boolean {
  return order.paymentStatus === 'Paid';
}

export function buildPlainTextReceipt(order: OrderRecord, storePhone = STORE_PHONE): string {
  const deliveryLabel =
    DELIVERY_OPTIONS.find((d) => d.id === order.deliveryMethod)?.label ||
    order.deliveryMethod;
  const isPaid = isReceiptUnlocked(order);

  const lines = [
    '================================================',
    `       ${STORE_NAME.toUpperCase()}`,
    `  ${STORE_ADDRESS}`,
    `  Tel: ${storePhone}`,
    '================================================',
    isPaid ? `OFFICIAL ORDER RECEIPT` : `ORDER SUMMARY (PAYMENT PENDING)`,
    `Order ID:       ${order.trackingId}`,
    `Date:           ${formatShortDate(order.createdAt)}`,
    `Payment Status: ${order.paymentStatus}`,
    order.paymentReference ? `Reference:      ${order.paymentReference}` : null,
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
        `${item.name}\n  ${item.quantity} x ${formatPdfNaira(item.priceNgn)} = ${formatPdfNaira(
          item.priceNgn * item.quantity,
        )}`,
    ),
    '------------------------------------------------',
    `Subtotal:       ${formatPdfNaira(order.subtotalNgn)}`,
    `Delivery Fee:   ${order.deliveryFeeNgn === 0 ? 'Free' : formatPdfNaira(order.deliveryFeeNgn)}`,
    `TOTAL:          ${formatPdfNaira(order.totalNgn)}`,
    '================================================',
    'Thank you for shopping with Hosanna Bakery &',
    'Gifted Collections! Fresh daily from Auchi.',
    '================================================',
  ];

  return lines.filter((line) => line !== null).join('\n');
}

export function downloadReceiptFile(
  order: OrderRecord,
  storePhone = STORE_PHONE,
  options?: ReceiptOptions,
): boolean {
  const isPaid = isReceiptUnlocked(order);
  if (!isPaid && !options?.allowUnpaid) {
    return false;
  }

  const deliveryLabel =
    DELIVERY_OPTIONS.find((d) => d.id === order.deliveryMethod)?.label ||
    order.deliveryMethod;

  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 18;
  const contentWidth = pageWidth - margin * 2;

  const brandOrange: [number, number, number] = [246, 139, 30];
  const inkDark: [number, number, number] = [40, 40, 40];
  const inkMuted: [number, number, number] = [105, 105, 105];
  const lineGray: [number, number, number] = [225, 225, 225];
  const paidGreen: [number, number, number] = [4, 120, 87];
  const paidBg: [number, number, number] = [236, 253, 245];

  // Top brand accent strip
  doc.setFillColor(...brandOrange);
  doc.rect(0, 0, pageWidth, 8, 'F');

  let y = 22;

  // Store info (left)
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.setTextColor(...inkDark);
  doc.text(STORE_NAME, margin, y);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...inkMuted);
  const addressLines = doc.splitTextToSize(STORE_ADDRESS, 95);
  doc.text(addressLines, margin, y + 6);
  const afterAddrY = y + 6 + addressLines.length * 4.5;
  doc.text(`Tel: ${storePhone}`, margin, afterAddrY);

  // Receipt header (right)
  const isPaidPdf = order.paymentStatus === 'Paid';
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.setTextColor(...(isPaidPdf ? paidGreen : brandOrange));
  doc.text(
    isPaidPdf ? 'OFFICIAL RECEIPT' : 'ORDER SUMMARY (UNPAID)',
    pageWidth - margin,
    y - 1,
    { align: 'right' },
  );

  doc.setFontSize(16);
  doc.setTextColor(...inkDark);
  doc.text(order.trackingId, pageWidth - margin, y + 6, { align: 'right' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...inkMuted);
  doc.text(`Date: ${formatShortDate(order.createdAt)}`, pageWidth - margin, y + 12, {
    align: 'right',
  });

  // Payment status pill
  const statusText = (order.paymentStatus || 'Pending').toUpperCase();
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  const badgeW = doc.getTextWidth(statusText) + 8;
  const badgeX = pageWidth - margin - badgeW;
  const badgeY = y + 15.5;
  if (isPaid) {
    doc.setFillColor(...paidBg);
    doc.setTextColor(...paidGreen);
  } else {
    doc.setFillColor(255, 247, 237);
    doc.setTextColor(...brandOrange);
  }
  doc.roundedRect(badgeX, badgeY, badgeW, 6.2, 1.5, 1.5, 'F');
  doc.text(statusText, badgeX + badgeW / 2, badgeY + 4.3, { align: 'center' });

  let rightBottomY = badgeY + 10.5;
  if (order.paymentReference) {
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(...inkMuted);
    doc.text(`Ref: ${order.paymentReference}`, pageWidth - margin, rightBottomY, {
      align: 'right',
    });
    rightBottomY += 4.5;
  }

  y = Math.max(afterAddrY + 6, rightBottomY + 4);

  // Divider
  doc.setDrawColor(...lineGray);
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  // Two-column Customer & Delivery details
  const colW = contentWidth / 2 - 4;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...inkMuted);
  doc.text('CUSTOMER DETAILS', margin, y);
  doc.text('DELIVERY DETAILS', margin + colW + 8, y);

  y += 5.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.setTextColor(...inkDark);
  doc.text(order.customerName, margin, y);
  doc.text(deliveryLabel, margin + colW + 8, y);

  y += 5;
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  doc.setTextColor(...inkMuted);

  const custLines: string[] = [order.customerPhone];
  if (order.customerEmail) custLines.push(order.customerEmail);
  doc.text(custLines, margin, y);

  const delivAddrLines = doc.splitTextToSize(order.deliveryAddress || STORE_ADDRESS, colW);
  doc.text(delivAddrLines, margin + colW + 8, y);
  const delivStatusY = y + delivAddrLines.length * 4.5;
  doc.text(`Order Status: ${order.trackingStatus}`, margin + colW + 8, delivStatusY);

  y = Math.max(y + custLines.length * 4.5, delivStatusY + 4) + 7;

  // Table header
  const colItemX = margin + 2;
  const colQtyX = pageWidth - margin - 68;
  const colPriceX = pageWidth - margin - 38;
  const colAmtX = pageWidth - margin - 2;

  doc.setFillColor(247, 247, 247);
  doc.rect(margin, y, contentWidth, 8.5, 'F');
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(8.5);
  doc.setTextColor(...inkDark);
  doc.text('ITEM', colItemX, y + 5.7);
  doc.text('QTY', colQtyX, y + 5.7, { align: 'right' });
  doc.text('UNIT PRICE', colPriceX, y + 5.7, { align: 'right' });
  doc.text('AMOUNT', colAmtX, y + 5.7, { align: 'right' });
  y += 12;

  // Table rows
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9.5);
  const itemMaxW = colQtyX - colItemX - 8;

  for (const item of order.items) {
    const wrappedName = doc.splitTextToSize(item.name, itemMaxW);
    const rowHeight = Math.max(7, wrappedName.length * 4.7 + 2.5);

    if (y + rowHeight > pageHeight - 48) {
      doc.addPage();
      y = 20;
    }

    doc.setTextColor(...inkDark);
    doc.text(wrappedName, colItemX, y);
    doc.setTextColor(...inkMuted);
    doc.text(String(item.quantity), colQtyX, y, { align: 'right' });
    doc.text(formatPdfNaira(item.priceNgn), colPriceX, y, { align: 'right' });
    doc.setFont('helvetica', 'bold');
    doc.setTextColor(...inkDark);
    doc.text(formatPdfNaira(item.priceNgn * item.quantity), colAmtX, y, { align: 'right' });
    doc.setFont('helvetica', 'normal');

    y += rowHeight;
    doc.setDrawColor(240, 240, 240);
    doc.line(margin, y - 2, pageWidth - margin, y - 2);
  }

  y += 4;
  if (y > pageHeight - 55) {
    doc.addPage();
    y = 22;
  }

  // Totals section (right-aligned)
  const totalsLabelX = pageWidth - margin - 62;
  const totalsValX = pageWidth - margin - 2;

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10);
  doc.setTextColor(...inkMuted);
  doc.text('Subtotal', totalsLabelX, y);
  doc.setTextColor(...inkDark);
  doc.text(formatPdfNaira(order.subtotalNgn), totalsValX, y, { align: 'right' });
  y += 6.5;

  doc.setTextColor(...inkMuted);
  doc.text('Delivery Fee', totalsLabelX, y);
  doc.setTextColor(...inkDark);
  doc.text(
    order.deliveryFeeNgn === 0 ? 'Free' : formatPdfNaira(order.deliveryFeeNgn),
    totalsValX,
    y,
    { align: 'right' },
  );
  y += 5;

  doc.setDrawColor(...lineGray);
  doc.line(totalsLabelX - 4, y, pageWidth - margin, y);
  y += 7;

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.setTextColor(...inkDark);
  doc.text('Grand Total', totalsLabelX, y);
  doc.setTextColor(...brandOrange);
  doc.text(formatPdfNaira(order.totalNgn), totalsValX, y, { align: 'right' });
  y += 12;

  // Optional gift note
  if (order.giftNote && order.giftNote.trim()) {
    const noteLines = doc.splitTextToSize(`Gift Note: ${order.giftNote.trim()}`, contentWidth - 10);
    const boxH = noteLines.length * 5 + 8;
    doc.setFillColor(255, 247, 237);
    doc.setDrawColor(253, 186, 116);
    doc.roundedRect(margin, y, contentWidth, boxH, 2, 2, 'FD');
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9.5);
    doc.setTextColor(...inkDark);
    doc.text(noteLines, margin + 5, y + 6.5);
    y += boxH + 10;
  }

  // Footer
  const footerY = Math.max(y + 6, pageHeight - 24);
  doc.setDrawColor(...lineGray);
  doc.setLineDashPattern([1.5, 1.5], 0);
  doc.line(margin, footerY, pageWidth - margin, footerY);
  doc.setLineDashPattern([], 0);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.setTextColor(...inkMuted);
  doc.text(
    `Thank you for shopping with ${STORE_NAME}!`,
    pageWidth / 2,
    footerY + 7,
    { align: 'center' },
  );
  doc.setFontSize(8.5);
  doc.text(
    'Fresh daily bakes & curated gifts from Auchi, Edo State.',
    pageWidth / 2,
    footerY + 12,
    { align: 'center' },
  );

  doc.save(
    isPaidPdf
      ? `Hosanna-Receipt-${order.trackingId}.pdf`
      : `Hosanna-Order-Summary-${order.trackingId}.pdf`,
  );
  return true;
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
