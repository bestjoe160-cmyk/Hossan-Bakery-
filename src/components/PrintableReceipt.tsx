import { Printer, Download } from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { useStore } from '../context/StoreContext';
import { DELIVERY_OPTIONS, STORE_ADDRESS } from '../lib/constants';
import { formatNaira, formatShortDate } from '../lib/format';
import { downloadReceiptFile, triggerPrintReceipt } from '../lib/receipt';
import type { OrderRecord } from '../lib/types';

interface PrintableReceiptProps {
  order: OrderRecord;
  showActions?: boolean;
}

export function PrintableReceipt({ order, showActions = true }: PrintableReceiptProps) {
  const { config, showToast } = useStore();
  const deliveryLabel =
    DELIVERY_OPTIONS.find((d) => d.id === order.deliveryMethod)?.label ||
    order.deliveryMethod;

  const handlePrint = () => {
    const prev = document.title;
    document.title = `Hosanna-Receipt-${order.trackingId}`;
    triggerPrintReceipt(() => {
      document.title = prev;
    });
  };

  const handleDownload = () => {
    downloadReceiptFile(order, config.storePhone);
    showToast(`Receipt ${order.trackingId} downloaded.`);
  };

  return (
    <div className="space-y-4">
      <div className="printable-receipt rounded-lg border border-neutral-200 bg-white p-6 sm:p-8 space-y-5">
        {/* Header */}
        <div className="flex flex-wrap items-start justify-between gap-4 border-b border-neutral-200 pb-5">
          <div className="space-y-1.5">
            <BrandLogo size="md" tone="light" />
            <p className="text-xs text-neutral-600 max-w-xs">{STORE_ADDRESS}</p>
            <p className="text-xs text-neutral-600 tabular-nums">
              Tel: {config.storePhone}
            </p>
          </div>

          <div className="text-left sm:text-right space-y-0.5">
            <p className="text-[11px] font-semibold tracking-wider text-[#F68B1E] uppercase">
              Official Receipt
            </p>
            <p className="font-display text-xl font-bold text-[#282828] tabular-nums">
              {order.trackingId}
            </p>
            <p className="text-xs text-neutral-500">
              {formatShortDate(order.createdAt)}
            </p>
            <p className="text-xs font-medium text-[#282828]">
              {order.paymentStatus}
            </p>
            {order.paymentReference && (
              <p className="text-[11px] font-mono text-neutral-500 tabular-nums">
                Ref: {order.paymentReference}
              </p>
            )}
          </div>
        </div>

        {/* Customer & Delivery Info */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 text-sm border-b border-neutral-100 pb-4">
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              Customer
            </p>
            <p className="font-semibold text-[#282828]">{order.customerName}</p>
            <p className="text-neutral-600 tabular-nums">{order.customerPhone}</p>
            {order.customerEmail && (
              <p className="text-neutral-600">{order.customerEmail}</p>
            )}
          </div>
          <div className="space-y-0.5">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-neutral-500">
              Delivery Details
            </p>
            <p className="font-semibold text-[#282828]">{deliveryLabel}</p>
            <p className="text-neutral-600">{order.deliveryAddress || STORE_ADDRESS}</p>
            <p className="text-xs text-neutral-500">Status: {order.trackingStatus}</p>
          </div>
        </div>

        {/* Itemized Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-neutral-200 text-xs font-semibold text-neutral-500">
                <th className="py-2 pr-3">Item</th>
                <th className="py-2 px-2 text-right">Qty</th>
                <th className="py-2 px-2 text-right">Price</th>
                <th className="py-2 pl-2 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {order.items.map((item, idx) => (
                <tr key={`${item.productId}-${idx}`}>
                  <td className="py-2.5 pr-3 font-medium text-[#282828]">{item.name}</td>
                  <td className="py-2.5 px-2 text-right text-neutral-600 tabular-nums">
                    {item.quantity}
                  </td>
                  <td className="py-2.5 px-2 text-right text-neutral-600 tabular-nums whitespace-nowrap">
                    {formatNaira(item.priceNgn)}
                  </td>
                  <td className="py-2.5 pl-2 text-right font-semibold text-[#282828] tabular-nums whitespace-nowrap">
                    {formatNaira(item.priceNgn * item.quantity)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Totals */}
        <div className="border-t border-neutral-200 pt-4 space-y-1.5 text-sm">
          <div className="flex justify-between text-neutral-600">
            <span>Subtotal</span>
            <span className="tabular-nums">{formatNaira(order.subtotalNgn)}</span>
          </div>
          <div className="flex justify-between text-neutral-600">
            <span>Delivery Fee</span>
            <span className="tabular-nums">
              {order.deliveryFeeNgn === 0 ? 'Free' : formatNaira(order.deliveryFeeNgn)}
            </span>
          </div>
          <div className="flex justify-between text-lg font-bold text-[#282828] pt-2 border-t border-neutral-100">
            <span>Grand Total</span>
            <span className="text-[#F68B1E] tabular-nums">
              {formatNaira(order.totalNgn)}
            </span>
          </div>
        </div>

        {order.giftNote && (
          <div className="rounded-md border border-orange-200 bg-orange-50/60 px-4 py-3 text-sm text-[#282828]">
            <span className="font-semibold">Gift Note:</span> {order.giftNote}
          </div>
        )}

        <div className="border-t border-dashed border-neutral-200 pt-4 text-center text-xs text-neutral-500">
          Thank you for shopping with Hosanna Bakery &amp; Gifted Collections!
          <br />
          Fresh daily bakes &amp; curated gifts from Auchi, Edo State.
        </div>
      </div>

      {showActions && (
        <div className="no-print flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handlePrint}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[#282828] px-5 text-xs font-semibold tracking-wide text-white hover:bg-neutral-800 transition-colors cursor-pointer"
          >
            <Printer className="h-4 w-4" />
            <span>PRINT RECEIPT</span>
          </button>
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-neutral-300 bg-white px-4 text-xs font-semibold text-[#282828] hover:bg-neutral-100 transition-colors cursor-pointer"
          >
            <Download className="h-4 w-4" />
            <span>Download Copy (.txt)</span>
          </button>
        </div>
      )}
    </div>
  );
}
