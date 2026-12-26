import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Heart, ShoppingCart, Check } from 'lucide-react';
import { ProductImage } from './ProductImage';
import { QuantityStepper } from './QuantityStepper';
import { useStore } from '../context/StoreContext';
import { calcDiscountPercent, formatNaira } from '../lib/format';
import type { Product } from '../lib/types';

interface ProductCardProps {
  product: Product;
}

export function ProductCard({ product }: ProductCardProps) {
  const {
    cart,
    addToCart,
    updateCartQty,
    setIsCartOpen,
    toggleWishlist,
    isWishlisted,
  } = useStore();
  const [pendingQty, setPendingQty] = useState(1);

  const saved = isWishlisted(product.id);
  const discount = calcDiscountPercent(product.priceNgn, product.comparePriceNgn);
  const label = discount > 0 ? `-${discount}%` : product.badge || null;
  const cartItem = cart.find((item) => item.productId === product.id);
  const maxStock =
    typeof product.stockCount === 'number' && Number.isFinite(product.stockCount)
      ? product.stockCount <= 0
        ? 0
        : Math.min(50, Math.floor(product.stockCount))
      : 50;
  const isAvailable = product.inStock && maxStock > 0;
  const inCartQty = cartItem?.quantity ?? 0;
  const displayQty = isAvailable
    ? inCartQty > 0
      ? inCartQty
      : Math.min(pendingQty, maxStock)
    : 0;

  return (
    <article className="group flex h-full flex-col overflow-hidden rounded-lg bg-white shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200">
      <div className="relative h-36 sm:h-auto sm:aspect-[4/3] w-full overflow-hidden bg-neutral-100">
        <Link to={`/product/${product.id}`} className="block h-full w-full">
          <ProductImage
            src={product.imageUrl}
            alt={product.name}
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-[1.03]"
          />
        </Link>

        {label && (
          <span className="absolute left-2 top-2 rounded bg-[#F68B1E] px-1.5 py-0.5 text-[10px] font-semibold text-white tabular-nums shadow-sm">
            {label}
          </span>
        )}

        <button
          type="button"
          onClick={() => toggleWishlist(product.id, product.name)}
          aria-label={saved ? `Remove ${product.name} from wishlist` : `Save ${product.name} to wishlist`}
          className={`absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full bg-white/95 shadow-sm transition-colors cursor-pointer ${
            saved ? 'text-[#F68B1E]' : 'text-neutral-500 hover:text-[#F68B1E]'
          }`}
        >
          <Heart className={`h-3.5 w-3.5 ${saved ? 'fill-[#F68B1E]' : ''}`} />
        </button>
      </div>

      <div className="flex flex-1 flex-col p-2.5 sm:p-3.5">
        <p className="text-[10px] sm:text-[11px] font-medium text-neutral-400 truncate">
          {product.category}
        </p>
        <Link
          to={`/product/${product.id}`}
          className="mt-0.5 line-clamp-2 text-xs sm:text-sm font-semibold leading-snug text-[#282828] hover:text-[#F68B1E] transition-colors min-h-[2.25rem] sm:min-h-[2.5rem]"
        >
          {product.name}
        </Link>

        <div className="mt-auto pt-2 space-y-2">
          <div className="flex flex-wrap items-baseline gap-x-1.5 gap-y-0.5 leading-tight">
            <span className="text-sm sm:text-base font-bold text-[#282828] tabular-nums">
              {formatNaira(product.priceNgn)}
            </span>
            {product.comparePriceNgn && product.comparePriceNgn > product.priceNgn && (
              <span className="text-[11px] sm:text-xs text-neutral-400 line-through tabular-nums">
                {formatNaira(product.comparePriceNgn)}
              </span>
            )}
          </div>

          <div className="flex items-center justify-center">
            <QuantityStepper
              value={displayQty}
              onDecrement={() => {
                if (!isAvailable) return;
                if (inCartQty > 0) {
                  updateCartQty(product.id, inCartQty - 1, product.stockCount);
                } else {
                  setPendingQty((q) => Math.max(1, q - 1));
                }
              }}
              onIncrement={() => {
                if (!isAvailable) return;
                if (inCartQty > 0) {
                  updateCartQty(product.id, inCartQty + 1, product.stockCount);
                } else {
                  setPendingQty((q) => Math.min(maxStock, q + 1));
                }
              }}
              disableDecrement={!isAvailable || (inCartQty === 0 && displayQty <= 1)}
              disableIncrement={!isAvailable || displayQty >= maxStock}
              itemLabel={product.name}
            />
          </div>

          {inCartQty > 0 ? (
            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="flex h-9 w-full items-center justify-center gap-1 rounded-lg bg-[#282828] px-2 py-2 text-[11px] sm:text-xs font-semibold text-white shadow-sm hover:bg-neutral-800 active:scale-[0.98] transition-all cursor-pointer"
            >
              <Check className="h-3.5 w-3.5 shrink-0 text-[#F68B1E]" />
              <span className="truncate">VIEW CART ({inCartQty})</span>
            </button>
          ) : (
            <button
              type="button"
              disabled={!isAvailable}
              onClick={() => {
                if (!isAvailable) return;
                addToCart(product, displayQty);
                setPendingQty(1);
              }}
              className="flex h-9 w-full items-center justify-center gap-1.5 rounded-lg bg-[#F68B1E] px-2.5 py-2 text-xs font-semibold text-white shadow-sm hover:bg-[#E0760C] active:scale-[0.98] disabled:bg-neutral-300 disabled:text-neutral-600 disabled:cursor-not-allowed transition-all cursor-pointer"
            >
              <ShoppingCart className="h-3.5 w-3.5 shrink-0" />
              <span className="truncate">{isAvailable ? 'ADD TO CART' : 'OUT OF STOCK'}</span>
            </button>
          )}
        </div>
      </div>
    </article>
  );
}
