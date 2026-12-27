import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  ChevronLeft,
  ChevronRight,
  Croissant,
  Coffee,
  CakeSlice,
  Gift,
  Flame,
  PackageSearch,
  MessageCircle,
  Truck,
  ArrowRight,
  UtensilsCrossed,
} from 'lucide-react';
import { ProductCard } from '../components/ProductCard';
import { ProductImage } from '../components/ProductImage';
import { CustomerFeedbackSection } from '../components/CustomerFeedbackSection';
import { WelcomeVideoSection } from '../components/WelcomeVideoSection';
import { useStore } from '../context/StoreContext';
import { CATEGORIES, HERO_IMAGES } from '../lib/constants';
import { buildWhatsAppLink } from '../lib/format';
import type { Product } from '../lib/types';

const HERO_SLIDES = [
  {
    id: 'bakery',
    image: HERO_IMAGES.bakery,
    kicker: 'Baked Fresh Every Morning in Auchi',
    title: 'Golden Bread & Flaky Artisan Pastries',
    subtitle: 'Soft brioche loaves, crusty sourdough, and warm savory meat pies delivered same-day.',
    ctaLabel: 'SHOP BAKERY',
    ctaTo: `/shop?category=${encodeURIComponent('Bakery & Bread')}`,
  },
  {
    id: 'croissants',
    image: HERO_IMAGES.croissants,
    kicker: 'All-Butter Morning Batch',
    title: 'Crisp Croissants, Cinnamon Rolls & Donuts',
    subtitle: 'Flaky laminated croissants, warm glazed cinnamon rolls, and savory sausage rolls baked hourly.',
    ctaLabel: 'SHOP PASTRIES',
    ctaTo: `/shop?category=${encodeURIComponent('Pastries & Coffee')}`,
  },
  {
    id: 'cupcakes',
    image: HERO_IMAGES.redVelvetCupcakes,
    kicker: 'Sweet Treats & Celebration Boxes',
    title: 'Red Velvet Cupcakes & Chocolate Muffins',
    subtitle: 'Plush frosted cupcakes, rich cocoa muffins, and golden glazed donuts ready to share or gift.',
    ctaLabel: 'EXPLORE TREATS',
    ctaTo: `/shop?category=${encodeURIComponent('Pastries & Coffee')}`,
  },
  {
    id: 'hampers',
    image: HERO_IMAGES.hampers,
    kicker: 'Curated Gifts from Local Artisans',
    title: 'Ribbon-Wrapped Hampers for Every Milestone',
    subtitle: 'Thoughtful wicker baskets, scented candles, mugs, and gourmet treats packed to impress.',
    ctaLabel: 'SHOP GIFT HAMPERS',
    ctaTo: `/shop?category=${encodeURIComponent('Gift Hampers')}`,
  },
  {
    id: 'cake',
    image: HERO_IMAGES.cake,
    kicker: 'Made to Order for Your Celebration',
    title: 'Custom Tiered Cakes & Birthday Creations',
    subtitle: 'Choose your size, flavor, tiers, and personal inscription for weddings, birthdays, and events.',
    ctaLabel: 'REQUEST CAKE QUOTE',
    ctaTo: '/custom-cakes',
  },
];

const PASTRY_SPOTLIGHTS = [
  {
    title: 'Warm Cinnamon Rolls',
    subtitle: 'Swirled with cream cheese icing',
    image: HERO_IMAGES.cinnamonRolls,
    to: `/shop?search=${encodeURIComponent('Cinnamon')}`,
  },
  {
    title: 'Golden Sausage Rolls',
    subtitle: 'Savory flaky Nigerian classics',
    image: HERO_IMAGES.sausageRolls,
    to: `/shop?search=${encodeURIComponent('Sausage')}`,
  },
  {
    title: 'Vanilla Glazed Donuts',
    subtitle: 'Soft golden rings baked daily',
    image: HERO_IMAGES.glazedDonuts,
    to: `/shop?search=${encodeURIComponent('Donut')}`,
  },
];

const CATEGORY_CARDS = [
  {
    name: 'Bakery & Bread',
    subtitle: 'Daily fresh loaves',
    image: HERO_IMAGES.bakery,
    icon: Croissant,
  },
  {
    name: 'Pastries & Coffee',
    subtitle: 'Croissants, pies & rolls',
    image: HERO_IMAGES.croissants,
    icon: Coffee,
  },
  {
    name: 'Custom Cakes',
    subtitle: 'Celebration tiers',
    image: HERO_IMAGES.cake,
    icon: CakeSlice,
  },
  {
    name: 'Gift Hampers',
    subtitle: 'Ribbon-wrapped sets',
    image: HERO_IMAGES.hampers,
    icon: Gift,
  },
  {
    name: 'Candles, Mugs & Apparel',
    subtitle: 'Artisan keepsakes',
    image: HERO_IMAGES.candlesMugs,
    icon: Flame,
  },
  {
    name: 'Small Chops & Platters',
    subtitle: 'Event boxes & party packs',
    image: HERO_IMAGES.smallChops,
    icon: UtensilsCrossed,
  },
];

const CATEGORY_ICONS: Record<string, typeof Croissant> = {
  'Bakery & Bread': Croissant,
  'Pastries & Coffee': Coffee,
  'Custom Cakes': CakeSlice,
  'Gift Hampers': Gift,
  'Candles, Mugs & Apparel': Flame,
  'Small Chops & Platters': UtensilsCrossed,
};

interface CategoryFillerCard {
  title: string;
  subtitle: string;
  cta: string;
  image: string;
  to: string;
}

const CATEGORY_FILLER_CARDS: Record<string, CategoryFillerCard[]> = {
  'Custom Cakes': [
    {
      title: 'Design Your Custom Cake',
      subtitle: 'Pick your size, flavor, tiers & personal message',
      cta: 'REQUEST QUOTE',
      image: HERO_IMAGES.customCakesShowcase,
      to: '/custom-cakes',
    },
  ],
  'Gift Hampers': [
    {
      title: 'Ribbon-Wrapped Keepsakes',
      subtitle: 'Curated wicker hampers & gift boxes ready to impress',
      cta: 'EXPLORE HAMPERS',
      image: HERO_IMAGES.giftHampersShowcase,
      to: `/shop?category=${encodeURIComponent('Gift Hampers')}`,
    },
  ],
  'Pastries & Coffee': [
    {
      title: 'Warm Cinnamon Rolls',
      subtitle: 'Swirled fresh with cream cheese glaze',
      cta: 'VIEW PASTRIES',
      image: HERO_IMAGES.cinnamonRolls,
      to: `/shop?search=${encodeURIComponent('Cinnamon')}`,
    },
    {
      title: 'Golden Glazed Donuts',
      subtitle: 'Soft morning rings baked fresh daily',
      cta: 'SHOP TREATS',
      image: HERO_IMAGES.glazedDonuts,
      to: `/shop?search=${encodeURIComponent('Donut')}`,
    },
  ],
  'Small Chops & Platters': [
    {
      title: 'Event & Party Platters',
      subtitle: 'Crisp samosas, spring rolls, puff-puff & grilled bites',
      cta: 'ORDER PLATTERS',
      image: HERO_IMAGES.smallChops,
      to: `/shop?category=${encodeURIComponent('Small Chops & Platters')}`,
    },
    {
      title: 'Pair With a Custom Cake',
      subtitle: 'Bundle celebration cakes with small chops for events',
      cta: 'CAKE QUOTE',
      image: HERO_IMAGES.customCakesShowcase,
      to: '/custom-cakes',
    },
  ],
};

export function HomePage() {
  const { config } = useStore();
  const [activeSlide, setActiveSlide] = useState(0);
  const [products, setProducts] = useState<Product[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    const id = window.setInterval(() => {
      setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length);
    }, 6500);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    fetch('/api/products', { cache: 'no-store' })
      .then((res) => {
        if (!res.ok) throw new Error('Unable to load products');
        return res.json();
      })
      .then((data) => {
        if (active) {
          setProducts(data.products || []);
          setError('');
        }
      })
      .catch(() => {
        if (active) setError('Could not load products right now. Please refresh to try again.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const flashProducts = products.filter((p) => p.isFlashSale).slice(0, 10);
  const topSellingProducts = products.filter((p) => p.featured).slice(0, 12);
  const categoryOrder: string[] = [
    ...CATEGORIES,
    ...Array.from(
      new Set(
        products
          .map((p) => p.category)
          .filter((cat) => !CATEGORIES.includes(cat as (typeof CATEGORIES)[number])),
      ),
    ),
  ];
  const productsByCategory = categoryOrder
    .map((categoryName) => ({
      name: categoryName,
      items: products.filter((p) => p.category === categoryName),
    }))
    .filter((group) => group.items.length > 0);
  const slide = HERO_SLIDES[activeSlide]!;

  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 space-y-8">
      {/* Classic 3-Column E-Commerce Hero Grid */}
      <section aria-label="Featured collections" className="grid grid-cols-1 gap-4 lg:grid-cols-12 items-stretch">
        {/* Left Category Sidebar */}
        <aside className="hidden lg:flex lg:col-span-3 flex-col justify-between rounded-lg bg-white p-3 shadow-sm">
          <ul className="space-y-1">
            {CATEGORIES.map((category) => {
              const Icon = CATEGORY_ICONS[category] || Gift;
              return (
                <li key={category}>
                  <Link
                    to={`/shop?category=${encodeURIComponent(category)}`}
                    className="flex items-center gap-3 rounded-md px-3 py-2.5 text-sm font-medium text-[#282828] hover:bg-orange-50 hover:text-[#F68B1E] transition-colors"
                  >
                    <Icon className="h-4 w-4 text-neutral-500 shrink-0" />
                    <span className="truncate">{category}</span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <div className="mt-3 border-t border-neutral-100 pt-3">
            <Link
              to="/shop"
              className="flex items-center justify-between rounded-md bg-neutral-50 px-3 py-2 text-xs font-semibold text-[#282828] hover:bg-orange-50 hover:text-[#F68B1E] transition-colors"
            >
              <span>Browse All Products</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </Link>
          </div>
        </aside>

        {/* Center Promotional Banner Slider */}
        <div className="relative lg:col-span-6 overflow-hidden rounded-lg bg-[#282828] shadow-sm min-h-[300px] sm:min-h-[360px] flex">
          <img
            src={slide.image}
            alt={slide.title}
            referrerPolicy="no-referrer"
            className="absolute inset-0 h-full w-full object-cover transition-opacity duration-500"
          />
          <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/45 to-black/15" />

          <div className="relative z-10 mt-auto flex flex-col items-start p-6 sm:p-8 max-w-lg">
            <p className="text-xs font-semibold tracking-wide text-[#FFB870]">
              {slide.kicker}
            </p>
            <h1 className="mt-2 font-display text-2xl sm:text-3xl font-bold leading-tight text-white">
              {slide.title}
            </h1>
            <p className="mt-2 text-sm text-neutral-200 leading-relaxed">
              {slide.subtitle}
            </p>
            <Link
              to={slide.ctaTo}
              className="mt-5 inline-flex h-10 items-center justify-center rounded-md bg-[#F68B1E] px-5 text-xs font-semibold tracking-wide text-white shadow-sm hover:bg-[#E0760C] transition-colors whitespace-nowrap"
            >
              {slide.ctaLabel}
            </Link>
          </div>

          <button
            type="button"
            onClick={() =>
              setActiveSlide((prev) => (prev - 1 + HERO_SLIDES.length) % HERO_SLIDES.length)
            }
            aria-label="Previous banner"
            className="absolute left-3 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/65 transition-colors cursor-pointer"
          >
            <ChevronLeft className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={() => setActiveSlide((prev) => (prev + 1) % HERO_SLIDES.length)}
            aria-label="Next banner"
            className="absolute right-3 top-1/2 -translate-y-1/2 z-10 flex h-9 w-9 items-center justify-center rounded-full bg-black/40 text-white hover:bg-black/65 transition-colors cursor-pointer"
          >
            <ChevronRight className="h-5 w-5" />
          </button>

          <div className="absolute bottom-4 right-5 z-10 flex items-center gap-1.5">
            {HERO_SLIDES.map((s, idx) => (
              <button
                key={s.id}
                type="button"
                aria-label={`View slide ${idx + 1}`}
                onClick={() => setActiveSlide(idx)}
                className={`h-2 rounded-full transition-all cursor-pointer ${
                  idx === activeSlide ? 'w-6 bg-[#F68B1E]' : 'w-2 bg-white/60 hover:bg-white'
                }`}
              />
            ))}
          </div>
        </div>

        {/* Right Quick-Action Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-3 lg:grid-cols-1 lg:col-span-3 gap-3">
          <Link
            to="/custom-cakes"
            className="flex flex-1 items-center gap-3.5 rounded-lg bg-white p-4 shadow-sm hover:shadow-md transition-all"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-orange-50 text-[#F68B1E]">
              <CakeSlice className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#282828]">Custom Cake Quote</p>
              <p className="text-xs text-neutral-500">Birthdays &amp; weddings</p>
            </div>
          </Link>

          <Link
            to="/track-order"
            className="flex flex-1 items-center gap-3.5 rounded-lg bg-white p-4 shadow-sm hover:shadow-md transition-all"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-orange-50 text-[#F68B1E]">
              <PackageSearch className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#282828]">Track Your Order</p>
              <p className="text-xs text-neutral-500">Live status by Order ID</p>
            </div>
          </Link>

          <a
            href={buildWhatsAppLink(
              config.whatsappNumber,
              'Hello Hosanna Bakery & Gifted Collections, I want to place an order.',
            )}
            target="_blank"
            rel="noopener noreferrer"
            className="flex flex-1 items-center gap-3.5 rounded-lg bg-white p-4 shadow-sm hover:shadow-md transition-all"
          >
            <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-orange-50 text-[#F68B1E]">
              <MessageCircle className="h-5 w-5" />
            </span>
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[#282828]">Chat on WhatsApp</p>
              <p className="text-xs text-neutral-500">Direct Auchi order line</p>
            </div>
          </a>

          <div className="hidden lg:flex items-center gap-3 rounded-lg bg-[#282828] px-4 py-3.5 text-white shadow-sm">
            <Truck className="h-5 w-5 text-[#F68B1E] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-semibold">Same-Day Auchi Dispatch</p>
              <p className="text-[11px] text-neutral-300">1–3 days interstate delivery</p>
            </div>
          </div>
        </div>
      </section>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">
          {error}
        </div>
      )}

      {/* Flash Sales / Today's Fresh Bakes */}
      <section className="overflow-hidden rounded-lg bg-white shadow-sm">
        <div className="flex items-center justify-between bg-[#F68B1E] px-5 py-3 text-white">
          <div>
            <h2 className="font-display text-base sm:text-lg font-bold">
              Today&apos;s Fresh Bakes &amp; Flash Deals
            </h2>
          </div>
          <Link
            to="/shop"
            className="inline-flex items-center gap-1 text-xs font-semibold tracking-wide hover:underline whitespace-nowrap shrink-0"
          >
            <span>SEE ALL</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        <div className="p-3 sm:p-4">
          {loading ? (
            <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
              {[0, 1, 2, 3].map((i) => (
                <div key={i} className="h-64 sm:h-72 animate-pulse rounded-lg bg-neutral-100" />
              ))}
            </div>
          ) : (
            <div className="flex gap-3 sm:gap-4 overflow-x-auto pb-2 hide-scrollbar snap-x snap-mandatory">
              {flashProducts.map((product) => (
                <div
                  key={product.id}
                  className="w-[47%] sm:w-[220px] md:w-[240px] shrink-0 snap-start"
                >
                  <ProductCard product={product} />
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Category Showcase Grid */}
      <section
        id="shop-by-category"
        className="scroll-mt-28 rounded-lg bg-white p-5 shadow-sm"
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#282828]">
            Shop by Category
          </h2>
          <Link
            to="/shop"
            className="text-xs font-semibold text-[#F68B1E] hover:underline whitespace-nowrap"
          >
            View All &rarr;
          </Link>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:gap-4 sm:grid-cols-3 lg:grid-cols-6">
          {CATEGORY_CARDS.map((cat) => (
            <Link
              key={cat.name}
              to={`/shop?category=${encodeURIComponent(cat.name)}`}
              className="group overflow-hidden rounded-lg border border-neutral-100 bg-white hover:shadow-md hover:-translate-y-0.5 transition-all"
            >
              <div className="aspect-[4/3] overflow-hidden bg-neutral-100">
                <ProductImage
                  src={cat.image}
                  alt={cat.name}
                  className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                />
              </div>
              <div className="p-3 text-center">
                <p className="text-sm font-semibold text-[#282828] truncate">
                  {cat.name}
                </p>
                <p className="mt-0.5 text-xs text-neutral-500">{cat.subtitle}</p>
              </div>
            </Link>
          ))}
        </div>

        {/* Fresh From the Oven Visual Spotlight */}
        <div className="mt-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
          {PASTRY_SPOTLIGHTS.map((item) => (
            <Link
              key={item.title}
              to={item.to}
              className="group relative aspect-[4/3] overflow-hidden rounded-lg bg-[#282828]"
            >
              <ProductImage
                src={item.image}
                alt={item.title}
                className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="absolute inset-x-0 bottom-0 p-4 text-white">
                <p className="font-display text-base font-bold leading-snug">{item.title}</p>
                <p className="mt-0.5 text-xs text-neutral-200">{item.subtitle}</p>
              </div>
            </Link>
          ))}
        </div>
      </section>

      {/* Top Selling Gifts & Pastries */}
      <section className="rounded-lg bg-white p-5 shadow-sm">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="font-display text-lg font-bold text-[#282828]">
            Top Selling Gifts &amp; Pastries
          </h2>
          <Link
            to="/shop"
            className="inline-flex items-center gap-1 text-xs font-semibold text-[#F68B1E] hover:underline whitespace-nowrap"
          >
            <span>Explore Catalog</span>
            <ChevronRight className="h-4 w-4" />
          </Link>
        </div>

        {loading ? (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {[0, 1, 2, 3].map((i) => (
              <div key={i} className="h-64 sm:h-72 animate-pulse rounded-lg bg-neutral-100" />
            ))}
          </div>
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
            {topSellingProducts.map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
        )}
      </section>

      {/* Every Product Category with Add to Cart & Qty Stepper */}
      {!loading &&
        productsByCategory.map((group) => {
          const remainder4 = group.items.length % 4;
          const neededDesktopFillers = remainder4 === 0 ? 0 : 4 - remainder4;
          const fillerPool = CATEGORY_FILLER_CARDS[group.name] || [];
          const fillersToShow = fillerPool.slice(0, neededDesktopFillers);
          const needsMobileFiller = group.items.length % 2 === 1;

          return (
            <div key={group.name} className="space-y-8">
              <section className="overflow-hidden rounded-lg bg-white shadow-sm">
                <div className="flex items-center justify-between border-b border-neutral-100 px-5 py-3.5">
                  <div className="min-w-0">
                    <h2 className="font-display text-base sm:text-lg font-bold text-[#282828] truncate">
                      {group.name}
                    </h2>
                    <p className="text-xs text-neutral-500 tabular-nums">
                      {group.items.length} {group.items.length === 1 ? 'item' : 'items'}
                    </p>
                  </div>
                  <Link
                    to={`/shop?category=${encodeURIComponent(group.name)}`}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#F68B1E] hover:underline whitespace-nowrap shrink-0"
                  >
                    <span>See All</span>
                    <ChevronRight className="h-4 w-4" />
                  </Link>
                </div>
                <div className="p-3 sm:p-4">
                  <div className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
                    {group.items.map((product) => (
                      <ProductCard key={product.id} product={product} />
                    ))}
                    {fillersToShow.map((card, idx) => (
                      <Link
                        key={card.title}
                        to={card.to}
                        className={`group h-full flex-col overflow-hidden rounded-lg border border-orange-100 bg-white shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-200 ${
                          idx === 0 && needsMobileFiller
                            ? group.items.length % 3 === 0
                              ? 'flex md:hidden lg:flex'
                              : 'flex'
                            : 'hidden lg:flex'
                        }`}
                      >
                        <div className="relative h-36 sm:h-auto sm:aspect-[4/3] w-full overflow-hidden bg-neutral-100">
                          <ProductImage
                            src={card.image}
                            alt={card.title}
                            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                          />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/45 via-transparent to-transparent" />
                          <span className="absolute left-2 top-2 rounded bg-[#F68B1E] px-1.5 py-0.5 text-[10px] font-semibold text-white shadow-sm">
                            Featured
                          </span>
                        </div>
                        <div className="flex flex-1 flex-col p-2.5 sm:p-3.5">
                          <p className="text-[10px] sm:text-[11px] font-medium text-[#F68B1E] truncate">
                            {group.name}
                          </p>
                          <h3 className="mt-0.5 line-clamp-2 text-xs sm:text-sm font-bold leading-snug text-[#282828]">
                            {card.title}
                          </h3>
                          <p className="mt-1 line-clamp-2 text-[11px] sm:text-xs text-neutral-500">
                            {card.subtitle}
                          </p>
                          <span className="mt-auto pt-3 inline-flex h-9 w-full items-center justify-center gap-1 rounded-lg bg-[#282828] px-2.5 text-[11px] sm:text-xs font-semibold text-white group-hover:bg-[#F68B1E] transition-colors">
                            <span>{card.cta}</span>
                            <ArrowRight className="h-3.5 w-3.5" />
                          </span>
                        </div>
                      </Link>
                    ))}
                  </div>
                </div>
              </section>

              {/* Two Showcase Boxes Between Custom Cakes & Gift Hampers */}
              {group.name === 'Custom Cakes' && (
                <section
                  aria-label="Custom Cakes and Gift Hampers Showcase"
                  className="grid grid-cols-2 gap-3 sm:gap-4"
                >
                  <Link
                    to="/custom-cakes"
                    className="group relative aspect-[4/3] sm:aspect-[16/9] overflow-hidden rounded-lg bg-[#282828] shadow-sm"
                  >
                    <ProductImage
                      src={HERO_IMAGES.customCakesShowcase}
                      alt="Bespoke Celebration Cakes"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3 sm:p-5 text-white">
                      <p className="text-[10px] sm:text-xs font-semibold text-[#FFB870]">
                        Made to Order
                      </p>
                      <h3 className="mt-0.5 font-display text-sm sm:text-xl font-bold leading-tight">
                        Bespoke Celebration Cakes
                      </h3>
                      <p className="mt-0.5 hidden sm:block text-xs text-neutral-200">
                        Custom flavors, tiers &amp; piped inscriptions for weddings and birthdays.
                      </p>
                      <span className="mt-2 inline-flex items-center gap-1 rounded bg-[#F68B1E] px-2.5 py-1 text-[10px] sm:text-xs font-semibold text-white group-hover:bg-[#E0760C] transition-colors">
                        <span>Request Quote</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </Link>

                  <Link
                    to={`/shop?category=${encodeURIComponent('Gift Hampers')}`}
                    className="group relative aspect-[4/3] sm:aspect-[16/9] overflow-hidden rounded-lg bg-[#282828] shadow-sm"
                  >
                    <ProductImage
                      src={HERO_IMAGES.giftHampersShowcase}
                      alt="Curated Gift Hampers & Keepsakes"
                      className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/30 to-transparent" />
                    <div className="absolute inset-x-0 bottom-0 p-3 sm:p-5 text-white">
                      <p className="text-[10px] sm:text-xs font-semibold text-[#FFB870]">
                        Gift Ready
                      </p>
                      <h3 className="mt-0.5 font-display text-sm sm:text-xl font-bold leading-tight">
                        Curated Gift Hampers
                      </h3>
                      <p className="mt-0.5 hidden sm:block text-xs text-neutral-200">
                        Handwoven wicker baskets &amp; ribbon-wrapped keepsakes delivered fresh.
                      </p>
                      <span className="mt-2 inline-flex items-center gap-1 rounded bg-[#F68B1E] px-2.5 py-1 text-[10px] sm:text-xs font-semibold text-white group-hover:bg-[#E0760C] transition-colors">
                        <span>Shop Hampers</span>
                        <ArrowRight className="h-3 w-3" />
                      </span>
                    </div>
                  </Link>
                </section>
              )}
            </div>
          );
        })}

      {/* Welcome Video Showcase (Above Customer Feedback) */}
      <WelcomeVideoSection catalogAnchorId="shop-by-category" />

      {/* Customer Feedback & Reviews (Above Footer) */}
      <CustomerFeedbackSection />
    </div>
  );
}
