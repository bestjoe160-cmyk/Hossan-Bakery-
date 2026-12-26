import { useEffect, useState, useMemo } from 'react';
import { useSearchParams } from 'react-router-dom';
import { SlidersHorizontal, Heart, RotateCcw } from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { useStore } from '../context/StoreContext';
import { CATEGORIES } from '../lib/constants';
import type { Product } from '../lib/types';

export function ShopPage() {
  const [searchParams, setSearchParams] = useSearchParams();
  const { wishlist } = useStore();

  const urlCategory = searchParams.get('category') || 'All Products';
  const urlSearch = searchParams.get('search') || '';
  const urlWishlistOnly = searchParams.get('wishlist') === 'true';

  const [category, setCategory] = useState(urlCategory);
  const [search, setSearch] = useState(urlSearch);
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [wishlistOnly, setWishlistOnly] = useState(urlWishlistOnly);
  const [sort, setSort] = useState<'newest' | 'price_asc' | 'price_desc'>('newest');
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [showMobileFilters, setShowMobileFilters] = useState(false);

  useEffect(() => {
    setCategory(urlCategory);
    setSearch(urlSearch);
    setWishlistOnly(urlWishlistOnly);
  }, [urlCategory, urlSearch, urlWishlistOnly]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const params = new URLSearchParams();
    if (category && category !== 'All Products') params.set('category', category);
    if (search.trim()) params.set('search', search.trim());
    if (minPrice.trim()) params.set('minPrice', minPrice.trim());
    if (maxPrice.trim()) params.set('maxPrice', maxPrice.trim());
    if (inStockOnly) params.set('inStockOnly', 'true');
    params.set('sort', sort);

    fetch(`/api/products?${params.toString()}`, { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Failed to fetch catalog');
        return res.json();
      })
      .then((data) => {
        if (active) {
          setProducts(data.products || []);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Unable to load the catalog right now. Please try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });

    return () => {
      active = false;
    };
  }, [category, search, minPrice, maxPrice, inStockOnly, sort]);

  const displayedProducts = useMemo(() => {
    if (!wishlistOnly) return products;
    return products.filter((p) => wishlist.includes(p.id));
  }, [products, wishlistOnly, wishlist]);

  const handleSelectCategory = (nextCat: string) => {
    setCategory(nextCat);
    const next = new URLSearchParams(searchParams);
    if (nextCat === 'All Products') {
      next.delete('category');
    } else {
      next.set('category', nextCat);
    }
    setSearchParams(next);
  };

  const resetFilters = () => {
    setCategory('All Products');
    setSearch('');
    setMinPrice('');
    setMaxPrice('');
    setInStockOnly(false);
    setWishlistOnly(false);
    setSort('newest');
    setSearchParams({});
  };

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold text-[#282828]">
            {wishlistOnly
              ? 'Your Saved Wishlist'
              : search
                ? `Results for "${search}"`
                : category}
          </h1>
          <p className="text-sm text-neutral-500 tabular-nums">
            {displayedProducts.length} {displayedProducts.length === 1 ? 'item' : 'items'} available
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowMobileFilters((v) => !v)}
          className="inline-flex lg:hidden items-center gap-2 rounded-md border border-neutral-300 bg-white px-3.5 py-2 text-xs font-semibold text-[#282828]"
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>{showMobileFilters ? 'Hide Filters' : 'Filter Products'}</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-12 items-start">
        {/* Left Filter Sidebar */}
        <aside
          className={`lg:col-span-3 rounded-lg bg-white p-5 shadow-sm space-y-6 ${
            showMobileFilters ? 'block' : 'hidden lg:block'
          }`}
        >
          <div className="flex items-center justify-between border-b border-neutral-100 pb-3">
            <h2 className="font-display text-sm font-bold text-[#282828]">Filters</h2>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-xs font-medium text-[#F68B1E] hover:underline cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>Reset</span>
            </button>
          </div>

          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-neutral-500 tracking-wide">
              Category
            </h3>
            <ul className="space-y-1">
              {['All Products', ...CATEGORIES].map((cat) => (
                <li key={cat}>
                  <button
                    type="button"
                    onClick={() => handleSelectCategory(cat)}
                    className={`w-full rounded-md px-3 py-2 text-left text-sm transition-colors cursor-pointer ${
                      category === cat
                        ? 'bg-orange-50 font-semibold text-[#F68B1E]'
                        : 'text-neutral-700 hover:bg-neutral-50'
                    }`}
                  >
                    {cat}
                  </button>
                </li>
              ))}
            </ul>
          </div>

          <div className="space-y-3 border-t border-neutral-100 pt-5">
            <h3 className="text-xs font-semibold text-neutral-500 tracking-wide">
              Price Range (₦)
            </h3>
            <div className="grid grid-cols-2 gap-2.5">
              <input
                type="number"
                min={0}
                value={minPrice}
                onChange={(e) => setMinPrice(e.target.value)}
                placeholder="Min ₦"
                aria-label="Minimum price in Naira"
                className="h-9 w-full rounded-md border border-neutral-300 px-2.5 text-sm text-[#282828] tabular-nums focus:border-[#F68B1E] focus:outline-none"
              />
              <input
                type="number"
                min={0}
                value={maxPrice}
                onChange={(e) => setMaxPrice(e.target.value)}
                placeholder="Max ₦"
                aria-label="Maximum price in Naira"
                className="h-9 w-full rounded-md border border-neutral-300 px-2.5 text-sm text-[#282828] tabular-nums focus:border-[#F68B1E] focus:outline-none"
              />
            </div>
          </div>

          <div className="space-y-3 border-t border-neutral-100 pt-5">
            <label className="flex items-center gap-2.5 text-sm text-[#282828] cursor-pointer">
              <input
                type="checkbox"
                checked={inStockOnly}
                onChange={(e) => setInStockOnly(e.target.checked)}
                className="h-4 w-4 rounded border-neutral-300 accent-[#F68B1E]"
              />
              <span>In Stock Only</span>
            </label>

            <label className="flex items-center gap-2.5 text-sm text-[#282828] cursor-pointer">
              <input
                type="checkbox"
                checked={wishlistOnly}
                onChange={(e) => {
                  const checked = e.target.checked;
                  setWishlistOnly(checked);
                  const next = new URLSearchParams(searchParams);
                  if (checked) next.set('wishlist', 'true');
                  else next.delete('wishlist');
                  setSearchParams(next);
                }}
                className="h-4 w-4 rounded border-neutral-300 accent-[#F68B1E]"
              />
              <span className="inline-flex items-center gap-1.5">
                <Heart className="h-3.5 w-3.5 text-[#F68B1E]" />
                Saved Wishlist ({wishlist.length})
              </span>
            </label>
          </div>
        </aside>

        {/* Product Grid Area */}
        <div className="lg:col-span-9 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-white px-4 py-3 shadow-sm">
            <p className="text-sm text-neutral-600">
              Showing <strong className="text-[#282828] tabular-nums">{displayedProducts.length}</strong> products
            </p>
            <div className="flex items-center gap-2">
              <label htmlFor="sort-select" className="text-xs font-medium text-neutral-500 whitespace-nowrap">
                Sort by:
              </label>
              <select
                id="sort-select"
                value={sort}
                onChange={(e) => setSort(e.target.value as 'newest' | 'price_asc' | 'price_desc')}
                className="h-9 rounded-md border border-neutral-300 bg-white px-3 text-sm font-medium text-[#282828] focus:border-[#F68B1E] focus:outline-none"
              >
                <option value="newest">Newest</option>
                <option value="price_asc">Price: Low to High</option>
                <option value="price_desc">Price: High to Low</option>
              </select>
            </div>
          </div>

          {error && (
            <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <div key={i} className="h-64 sm:h-72 animate-pulse rounded-lg bg-white shadow-sm" />
              ))}
            </div>
          ) : displayedProducts.length === 0 ? (
            <div className="rounded-lg bg-white px-6 py-16 text-center shadow-sm">
              <p className="font-display text-lg font-semibold text-[#282828]">
                {wishlistOnly ? 'Your wishlist is empty' : 'No products match these filters'}
              </p>
              <p className="mt-1 text-sm text-neutral-500">
                {wishlistOnly
                  ? 'Tap the heart icon on any bakery treat or gift item to save it for later.'
                  : 'Try clearing your price range or selecting another category.'}
              </p>
              <button
                type="button"
                onClick={resetFilters}
                className="mt-5 rounded-md bg-[#F68B1E] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors cursor-pointer"
              >
                VIEW ALL PRODUCTS
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 xl:grid-cols-4">
              {displayedProducts.map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
