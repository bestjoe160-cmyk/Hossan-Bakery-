import { useState, useEffect, useRef, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Search,
  ShoppingCart,
  Heart,
  PackageSearch,
  Phone,
  X,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo';
import { ProductImage } from './ProductImage';
import { useStore } from '../context/StoreContext';
import { CATEGORIES } from '../lib/constants';
import { formatNaira } from '../lib/format';
import type { Product } from '../lib/types';

export function Header() {
  const navigate = useNavigate();
  const { cartCount, wishlist, setIsCartOpen, config } = useStore();
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Product[]>([]);
  const [showDropdown, setShowDropdown] = useState(false);
  const [showBanner, setShowBanner] = useState(true);
  const searchBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const trimmed = query.trim();
    if (trimmed.length < 2) {
      setResults([]);
      return;
    }

    const timer = window.setTimeout(() => {
      fetch(`/api/products?search=${encodeURIComponent(trimmed)}`)
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (data?.products) {
            setResults(data.products.slice(0, 6));
          }
        })
        .catch(() => setResults([]));
    }, 180);

    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => {
    function handleOutside(e: MouseEvent) {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) {
        setShowDropdown(false);
      }
    }
    document.addEventListener('mousedown', handleOutside);
    return () => document.removeEventListener('mousedown', handleOutside);
  }, []);

  const handleSearchSubmit = (e: FormEvent) => {
    e.preventDefault();
    setShowDropdown(false);
    const trimmed = query.trim();
    if (trimmed) {
      navigate(`/shop?search=${encodeURIComponent(trimmed)}`);
    } else {
      navigate('/shop');
    }
  };

  const secondaryLinks = [
    { label: 'All Products', to: '/shop' },
    ...CATEGORIES.map((cat) => ({
      label: cat,
      to: `/shop?category=${encodeURIComponent(cat)}`,
    })),
    { label: 'About Us', to: '/about' },
    { label: 'Contact', to: '/contact' },
  ];

  const marqueeText =
    '✨ Shop with Hosanna Bakery & Gifted Collections • Freshly Baked Daily in Auchi, Edo State • Same-Day Delivery & Custom Hampers ✨';

  return (
    <header className="w-full bg-white shadow-sm relative md:sticky md:top-0 z-40">
      {/* Management Review Prototype Notice */}
      <div className="no-print border-b border-[#F68B1E]/30 bg-[#1F1F1F] px-3 py-1 text-center text-[11px] font-medium tracking-wide text-amber-100">
        Preview Prototype — For Management Review
      </div>

      {/* Top Scrolling Marquee Announcement Banner */}
      {showBanner && (
        <div className="bg-[#F68B1E] text-white overflow-hidden">
          <div className="mx-auto flex max-w-[1440px] items-center">
            <div
              className="marquee-container relative flex-1 overflow-hidden py-1.5"
              role="region"
              aria-label="Store announcements"
            >
              <div className="animate-marquee text-xs font-medium tracking-wide">
                <span className="shrink-0 whitespace-nowrap pr-12">{marqueeText}</span>
                <span aria-hidden="true" className="shrink-0 whitespace-nowrap pr-12">
                  {marqueeText}
                </span>
                <span aria-hidden="true" className="shrink-0 whitespace-nowrap pr-12">
                  {marqueeText}
                </span>
                <span aria-hidden="true" className="shrink-0 whitespace-nowrap pr-12">
                  {marqueeText}
                </span>
              </div>
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 left-0 w-6 bg-gradient-to-r from-[#F68B1E] to-transparent"
              />
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-y-0 right-0 w-8 bg-gradient-to-l from-[#F68B1E] to-transparent"
              />
            </div>

            <div className="relative z-10 flex items-center gap-2.5 bg-[#F68B1E] pl-2 pr-3 py-1.5 text-xs font-medium shrink-0">
              <a
                href={`tel:${config.storePhone.replace(/\s+/g, '')}`}
                className="hidden sm:inline-flex items-center gap-1 hover:underline whitespace-nowrap"
              >
                <Phone className="h-3.5 w-3.5" />
                <span>Call to Order</span>
              </a>
              <button
                type="button"
                onClick={() => setShowBanner(false)}
                aria-label="Dismiss announcement"
                className="rounded p-0.5 hover:bg-white/20 transition-colors cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Storefront Header */}
      <div className="mx-auto max-w-[1280px] px-4 py-3">
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
          {/* Left: Brand Logo */}
          <Link to="/" className="shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#F68B1E] rounded-lg">
            <BrandLogo size="md" tone="light" />
          </Link>

          {/* Center: Prominent Search Bar */}
          <div ref={searchBoxRef} className="relative order-3 w-full md:order-2 md:flex-1 md:max-w-xl">
            <form onSubmit={handleSearchSubmit} className="flex items-stretch gap-2">
              <div className="relative flex-1">
                <Search className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-neutral-400" />
                <input
                  type="search"
                  value={query}
                  onFocus={() => setShowDropdown(true)}
                  onChange={(e) => {
                    setQuery(e.target.value);
                    setShowDropdown(true);
                  }}
                  placeholder="Search bread, pastries, cakes, gift hampers, candles..."
                  aria-label="Search products"
                  className="h-10 w-full rounded-md border border-neutral-300 bg-white pl-10 pr-3 text-sm text-[#282828] placeholder:text-neutral-400 focus:border-[#F68B1E] focus:outline-none focus:ring-2 focus:ring-[#F68B1E]/25"
                />
              </div>
              <button
                type="submit"
                className="h-10 rounded-md bg-[#F68B1E] px-5 text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] active:scale-[0.98] transition-all whitespace-nowrap shrink-0 cursor-pointer"
              >
                SEARCH
              </button>
            </form>

            {/* Live Search Dropdown */}
            {showDropdown && query.trim().length >= 2 && (
              <div className="absolute left-0 right-0 top-12 z-50 rounded-lg border border-neutral-200 bg-white shadow-xl overflow-hidden">
                {results.length === 0 ? (
                  <div className="px-4 py-4 text-sm text-neutral-500">
                    No matching items found for &ldquo;{query.trim()}&rdquo;.
                  </div>
                ) : (
                  <ul className="divide-y divide-neutral-100">
                    {results.map((item) => (
                      <li key={item.id}>
                        <Link
                          to={`/product/${item.id}`}
                          onClick={() => setShowDropdown(false)}
                          className="flex items-center gap-3 px-4 py-2.5 hover:bg-orange-50/60 transition-colors"
                        >
                          <div className="h-11 w-14 shrink-0 overflow-hidden rounded bg-neutral-100">
                            <ProductImage src={item.imageUrl} alt={item.name} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <p className="truncate text-sm font-medium text-[#282828]">
                              {item.name}
                            </p>
                            <p className="text-xs text-neutral-500">{item.category}</p>
                          </div>
                          <span className="text-sm font-semibold text-[#F68B1E] tabular-nums shrink-0">
                            {formatNaira(item.priceNgn)}
                          </span>
                        </Link>
                      </li>
                    ))}
                    <li className="bg-neutral-50 px-4 py-2 text-right">
                      <button
                        type="button"
                        onClick={() => {
                          setShowDropdown(false);
                          navigate(`/shop?search=${encodeURIComponent(query.trim())}`);
                        }}
                        className="text-xs font-semibold text-[#F68B1E] hover:underline cursor-pointer"
                      >
                        View all results &rarr;
                      </button>
                    </li>
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right: Action Links */}
          <div className="flex items-center gap-1 sm:gap-2 order-2 md:order-3 shrink-0">
            <Link
              to="/track-order"
              className="inline-flex h-10 items-center gap-2 rounded-md px-2.5 text-sm font-medium text-[#282828] hover:text-[#F68B1E] hover:bg-orange-50/60 transition-colors whitespace-nowrap shrink-0"
            >
              <PackageSearch className="h-5 w-5" />
              <span className="hidden lg:inline">Track Order</span>
            </Link>

            <Link
              to="/shop?wishlist=true"
              className="relative inline-flex h-10 items-center gap-2 rounded-md px-2.5 text-sm font-medium text-[#282828] hover:text-[#F68B1E] hover:bg-orange-50/60 transition-colors whitespace-nowrap shrink-0"
              aria-label="Wishlist"
            >
              <Heart className="h-5 w-5" />
              <span className="hidden lg:inline">Wishlist</span>
              {wishlist.length > 0 && (
                <span className="inline-flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-[#282828] px-1 text-[10px] font-bold text-white tabular-nums">
                  {wishlist.length}
                </span>
              )}
            </Link>

            <button
              type="button"
              onClick={() => setIsCartOpen(true)}
              className="relative inline-flex h-10 items-center gap-2 rounded-md px-2.5 text-sm font-semibold text-[#282828] hover:text-[#F68B1E] hover:bg-orange-50/60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              aria-label="Open Cart"
            >
              <ShoppingCart className="h-5 w-5" />
              <span className="hidden sm:inline">Cart</span>
              <span className="inline-flex min-w-[20px] h-[20px] items-center justify-center rounded-full bg-[#F68B1E] px-1.5 text-[11px] font-bold text-white tabular-nums">
                {cartCount}
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* Secondary Horizontal Category Bar */}
      <nav
        aria-label="Categories"
        className="border-t border-neutral-100 bg-white"
      >
        <div className="mx-auto flex max-w-[1280px] items-center gap-1 overflow-x-auto hide-scrollbar px-4">
          {secondaryLinks.map((item) => (
            <Link
              key={item.label}
              to={item.to}
              className="px-3 py-2.5 text-[13px] font-medium text-neutral-700 hover:text-[#F68B1E] border-b-2 border-transparent hover:border-[#F68B1E] transition-colors whitespace-nowrap shrink-0"
            >
              {item.label}
            </Link>
          ))}
        </div>
      </nav>
    </header>
  );
}
