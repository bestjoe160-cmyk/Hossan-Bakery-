import { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  ShoppingCart,
  Heart,
  Truck,
  CheckCircle2,
  XCircle,
  Minus,
  Plus,
  MessageCircle,
  ChevronRight,
  CreditCard,
} from 'lucide-react';
import { ProductImage } from '../components/ProductImage';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { buildWhatsAppLink, calcDiscountPercent, formatNaira } from '../lib/format';
import type { Product } from '../lib/types';

export function ProductDetailPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  const { addToCart, toggleWishlist, isWishlisted, config } = useStore();

  const [product, setProduct] = useState<Product | null>(null);
  const [related, setRelated] = useState<Product[]>([]);
  const [selectedImage, setSelectedImage] = useState('');
  const [quantity, setQuantity] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!id) return;
    let active = true;
    setLoading(true);
    setQuantity(1);

    fetch(`/api/products/${encodeURIComponent(id)}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Not found');
        return res.json();
      })
      .then((data) => {
        if (!active) return;
        const found: Product = data.product;
        setProduct(found);
        setSelectedImage(found.imageUrl);
        setError('');
        return fetch(`/api/products?category=${encodeURIComponent(found.category)}`, {
          cache: 'no-store',
        })
          .then((r) => (r.ok ? r.json() : null))
          .then((rel) => {
            if (active && rel?.products) {
              setRelated(
                rel.products.filter((p: Product) => p.id !== found.id).slice(0, 4),
              );
            }
          });
      })
      .catch(() => {
        if (active) setError('This product could not be found.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-8">
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <div className="lg:col-span-6 h-[420px] animate-pulse rounded-lg bg-white" />
          <div className="lg:col-span-6 h-[420px] animate-pulse rounded-lg bg-white" />
        </div>
      </div>
    );
  }

  if (error || !product) {
    return (
      <div className="mx-auto max-w-[1280px] px-4 py-16 text-center">
        <div className="mx-auto max-w-md rounded-lg bg-white p-8 shadow-sm">
          <h1 className="font-display text-xl font-bold text-[#282828]">Product Not Found</h1>
          <p className="mt-2 text-sm text-neutral-500">
            {error || 'The item you are looking for may have moved or sold out.'}
          </p>
          <Link
            to="/shop"
            className="mt-5 inline-flex h-10 items-center justify-center rounded-md bg-[#F68B1E] px-5 text-xs font-semibold text-white hover:bg-[#E0760C]"
          >
            BACK TO SHOP
          </Link>
        </div>
      </div>
    );
  }

  const saved = isWishlisted(product.id);
  const discount = calcDiscountPercent(product.priceNgn, product.comparePriceNgn);
  const gallery = product.galleryUrls.length > 0 ? product.galleryUrls : [product.imageUrl];

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-6 space-y-6">
      {/* Breadcrumb */}
      <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-neutral-500">
        <Link to="/" className="hover:text-[#F68B1E]">Home</Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <Link
          to={`/shop?category=${encodeURIComponent(product.category)}`}
          className="hover:text-[#F68B1E]"
        >
          {product.category}
        </Link>
        <ChevronRight className="h-3.5 w-3.5" />
        <span className="truncate text-[#282828] font-medium">{product.name}</span>
      </nav>

      {/* Main Product Grid */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12 items-start">
        {/* Left Gallery */}
        <div className="lg:col-span-6 rounded-lg bg-white p-4 shadow-sm lg:sticky lg:top-36">
          <div className="aspect-[4/3] w-full overflow-hidden rounded-lg bg-neutral-100">
            <ProductImage
              src={selectedImage || product.imageUrl}
              alt={product.name}
              className="h-full w-full object-cover"
            />
          </div>

          {gallery.length > 1 && (
            <div className="mt-3 flex items-center gap-2.5 overflow-x-auto pb-1">
              {gallery.map((url, i) => (
                <button
                  key={`${url}-${i}`}
                  type="button"
                  onClick={() => setSelectedImage(url)}
                  className={`h-16 w-20 shrink-0 overflow-hidden rounded-md border-2 transition-all cursor-pointer ${
                    (selectedImage || product.imageUrl) === url
                      ? 'border-[#F68B1E]'
                      : 'border-transparent opacity-75 hover:opacity-100'
                  }`}
                >
                  <ProductImage src={url} alt={`${product.name} view ${i + 1}`} />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Right Purchase Module */}
        <div className="lg:col-span-6 rounded-lg bg-white p-6 shadow-sm space-y-5">
          <div>
            <p className="text-xs font-medium text-neutral-500">
              {product.category}
              {product.badge ? ` · ${product.badge}` : ''}
            </p>
            <h1 className="mt-1.5 font-display text-2xl sm:text-3xl font-bold text-[#282828] leading-tight">
              {product.name}
            </h1>
          </div>

          {/* Availability */}
          <div className="flex items-center gap-2">
            {product.inStock ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-emerald-700">
                <CheckCircle2 className="h-4 w-4" />
                <span>In Stock</span>
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-red-700">
                <XCircle className="h-4 w-4" />
                <span>Out of Stock</span>
              </span>
            )}
          </div>

          {/* Price */}
          <div className="flex flex-wrap items-baseline gap-3 border-y border-neutral-100 py-4">
            <span className="text-3xl font-bold text-[#282828] tabular-nums">
              {formatNaira(product.priceNgn)}
            </span>
            {product.comparePriceNgn && product.comparePriceNgn > product.priceNgn && (
              <>
                <span className="text-base text-neutral-400 line-through tabular-nums">
                  {formatNaira(product.comparePriceNgn)}
                </span>
                <span className="text-xs font-semibold text-[#F68B1E] tabular-nums">
                  Save {discount}%
                </span>
              </>
            )}
          </div>

          {/* Quantity & Actions */}
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <span className="text-sm font-medium text-neutral-700">Quantity</span>
              <div className="inline-flex items-center rounded-md border border-neutral-300">
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.max(1, q - 1))}
                  aria-label="Decrease quantity"
                  className="h-10 w-10 inline-flex items-center justify-center hover:bg-neutral-100 cursor-pointer"
                >
                  <Minus className="h-4 w-4" />
                </button>
                <span className="min-w-[40px] text-center text-sm font-bold tabular-nums">
                  {quantity}
                </span>
                <button
                  type="button"
                  onClick={() => setQuantity((q) => Math.min(50, q + 1))}
                  aria-label="Increase quantity"
                  className="h-10 w-10 inline-flex items-center justify-center hover:bg-neutral-100 cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </div>
            </div>

            <div className="flex items-center gap-3 pt-1">
              <button
                type="button"
                disabled={!product.inStock}
                onClick={() => addToCart(product, quantity)}
                className="flex h-12 flex-1 items-center justify-center gap-2 rounded-md bg-[#F68B1E] px-6 text-sm font-semibold text-white shadow-sm hover:bg-[#E0760C] active:scale-[0.99] disabled:bg-neutral-300 disabled:text-neutral-600 transition-all cursor-pointer"
              >
                <ShoppingCart className="h-4 w-4" />
                <span>{product.inStock ? 'ADD TO CART' : 'OUT OF STOCK'}</span>
              </button>

              <button
                type="button"
                onClick={() => toggleWishlist(product.id, product.name)}
                aria-label={saved ? 'Remove from wishlist' : 'Add to wishlist'}
                className={`flex h-12 w-12 shrink-0 items-center justify-center rounded-md border transition-colors cursor-pointer ${
                  saved
                    ? 'border-[#F68B1E] bg-orange-50 text-[#F68B1E]'
                    : 'border-neutral-300 bg-white text-neutral-600 hover:border-[#F68B1E] hover:text-[#F68B1E]'
                }`}
              >
                <Heart className={`h-5 w-5 ${saved ? 'fill-[#F68B1E]' : ''}`} />
              </button>
            </div>

            {product.inStock && (
              <button
                type="button"
                onClick={() => {
                  addToCart(product, quantity);
                  navigate('/checkout?method=paystack');
                }}
                className="flex h-11 w-full items-center justify-center gap-2 rounded-md bg-[#282828] px-5 text-xs font-semibold tracking-wide text-white hover:bg-neutral-800 transition-colors cursor-pointer"
              >
                <CreditCard className="h-4 w-4 text-[#F68B1E]" />
                <span>BUY NOW — PAY WITH PAYSTACK</span>
              </button>
            )}

            <a
              href={buildWhatsAppLink(
                config.whatsappNumber,
                `Hello Hosanna Bakery & Gifted Collections, I want to ask about "${product.name}" (${formatNaira(product.priceNgn)}).`,
              )}
              target="_blank"
              rel="noopener noreferrer"
              className="flex h-10 w-full items-center justify-center gap-2 rounded-md border border-[#F68B1E] bg-white text-xs font-semibold text-[#F68B1E] hover:bg-orange-50 transition-colors"
            >
              <MessageCircle className="h-4 w-4" />
              <span>ASK ABOUT THIS ITEM ON WHATSAPP</span>
            </a>
          </div>

          {/* Delivery Info */}
          <div className="rounded-lg bg-neutral-50 p-4 space-y-2 border border-neutral-100">
            <div className="flex items-start gap-3">
              <Truck className="h-5 w-5 text-[#F68B1E] shrink-0 mt-0.5" />
              <div className="text-sm">
                <p className="font-semibold text-[#282828]">Delivery &amp; Pickup</p>
                <p className="text-neutral-600 mt-0.5">{product.deliveryEstimate}</p>
                <p className="text-xs text-neutral-500 mt-1">
                  Free pickup at KM 132, Benin/Abuja Okene Expressway, Auchi.
                </p>
              </div>
            </div>
          </div>

          {/* Description */}
          <div className="space-y-2 pt-1">
            <h2 className="font-display text-base font-bold text-[#282828]">
              Product Description
            </h2>
            <p className="text-sm leading-relaxed text-neutral-600 whitespace-pre-line">
              {product.description}
            </p>
          </div>
        </div>
      </div>

      {/* Related Products */}
      {related.length > 0 && (
        <section className="rounded-lg bg-white p-5 shadow-sm">
          <h2 className="mb-4 font-display text-lg font-bold text-[#282828]">
            You May Also Like
          </h2>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {related.map((item) => (
              <ProductCard key={item.id} product={item} />
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
