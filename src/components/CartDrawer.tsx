import { Link } from 'react-router-dom';
import { X, Trash2, ShoppingBag } from 'lucide-react';
import { useStore } from '../context/StoreContext';
import { ProductImage } from './ProductImage';
import { QuantityStepper } from './QuantityStepper';
import { formatNaira } from '../lib/format';

export function CartDrawer() {
  const {
    cart,
    cartCount,
    cartSubtotalNgn,
    isCartOpen,
    setIsCartOpen,
    updateCartQty,
    removeFromCart,
  } = useStore();

  if (!isCartOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end">
      <button
        type="button"
        aria-label="Close cart overlay"
        onClick={() => setIsCartOpen(false)}
        className="absolute inset-0 bg-black/50 backdrop-blur-[1px] cursor-pointer"
      />
      <aside
        aria-label="Shopping Cart"
        className="relative flex h-full w-full max-w-md flex-col bg-white shadow-2xl"
      >
        <div className="flex items-center justify-between border-b border-neutral-200 px-5 py-4">
          <h2 className="font-display text-lg font-semibold text-[#282828]">
            Your Cart <span className="text-neutral-500 font-normal text-sm">({cartCount})</span>
          </h2>
          <button
            type="button"
            onClick={() => setIsCartOpen(false)}
            aria-label="Close cart"
            className="rounded-md p-2 text-neutral-500 hover:bg-neutral-100 hover:text-[#282828] transition-colors cursor-pointer"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4">
          {cart.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center text-center py-12">
              <ShoppingBag className="h-12 w-12 text-neutral-300 mb-3" strokeWidth={1.4} />
              <p className="font-display text-base font-semibold text-[#282828]">
                Your cart is empty
              </p>
              <p className="mt-1 text-sm text-neutral-500 max-w-xs">
                Explore fresh daily bread, flaky pastries, celebration cakes, and ribbon-wrapped gifts.
              </p>
              <Link
                to="/shop"
                onClick={() => setIsCartOpen(false)}
                className="mt-5 rounded-md bg-[#F68B1E] px-5 py-2.5 text-xs font-semibold tracking-wide text-white hover:bg-[#E0760C] transition-colors"
              >
                START SHOPPING
              </Link>
            </div>
          ) : (
            <ul className="divide-y divide-neutral-100">
              {cart.map((item) => (
                <li key={item.productId} className="flex gap-3.5 py-4">
                  <Link
                    to={`/product/${item.productId}`}
                    onClick={() => setIsCartOpen(false)}
                    className="h-20 w-20 shrink-0 overflow-hidden rounded-md bg-neutral-100"
                  >
                    <ProductImage src={item.imageUrl} alt={item.name} />
                  </Link>
                  <div className="flex min-w-0 flex-1 flex-col justify-between">
                    <div>
                      <Link
                        to={`/product/${item.productId}`}
                        onClick={() => setIsCartOpen(false)}
                        className="line-clamp-2 text-sm font-medium text-[#282828] hover:text-[#F68B1E] transition-colors"
                      >
                        {item.name}
                      </Link>
                      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-x-2">
                        <p className="text-sm font-bold text-[#282828] tabular-nums">
                          {formatNaira(item.priceNgn * item.quantity)}
                        </p>
                        <p className="text-[11px] text-neutral-500 tabular-nums">
                          {formatNaira(item.priceNgn)} each
                        </p>
                      </div>
                    </div>
                    <div className="mt-2.5 flex items-center justify-between gap-2">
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
                        className="inline-flex items-center gap-1 rounded px-2 py-1.5 text-xs font-medium text-neutral-500 hover:bg-red-50 hover:text-red-600 transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                    {typeof item.maxStock === 'number' && item.quantity >= item.maxStock && (
                      <p className="mt-1 text-[11px] font-medium text-[#F68B1E]">
                        Max available stock ({item.maxStock})
                      </p>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>

        {cart.length > 0 && (
          <div className="border-t border-neutral-200 bg-neutral-50 px-5 py-4 space-y-3">
            <div className="flex items-center justify-between text-sm">
              <span className="text-neutral-600">Subtotal</span>
              <span className="text-lg font-bold text-[#282828] tabular-nums">
                {formatNaira(cartSubtotalNgn)}
              </span>
            </div>
            <p className="text-xs text-neutral-500">
              Delivery fee calculated at checkout (Auchi Pickup is Free). Pay online with <strong>Paystack</strong> or order via WhatsApp.
            </p>
            <div className="flex flex-col gap-2">
              <Link
                to="/checkout?method=paystack"
                onClick={() => setIsCartOpen(false)}
                className="flex h-11 items-center justify-center rounded-md bg-[#F68B1E] text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] transition-colors"
              >
                CHECKOUT • PAYSTACK / WHATSAPP ({formatNaira(cartSubtotalNgn)})
              </Link>
              <button
                type="button"
                onClick={() => setIsCartOpen(false)}
                className="flex h-9 items-center justify-center rounded-md border border-neutral-300 bg-white text-xs font-medium text-[#282828] hover:bg-neutral-100 transition-colors cursor-pointer"
              >
                Continue Shopping
              </button>
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}
