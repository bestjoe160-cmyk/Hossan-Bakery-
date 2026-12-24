import { Link } from 'react-router-dom';
import { Croissant, Gift, Truck, MapPin } from 'lucide-react';
import { HERO_IMAGES, STORE_ADDRESS, STORE_HOURS } from '../lib/constants';
import { ProductImage } from '../components/ProductImage';

export function AboutPage() {
  return (
    <div className="mx-auto max-w-[1280px] px-4 py-8 space-y-8">
      <section className="overflow-hidden rounded-lg bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center space-y-4">
            <p className="text-xs font-semibold text-[#F68B1E] tracking-wide">
              Our Story · Launched July 2026
            </p>
            <h1 className="font-display text-3xl sm:text-4xl font-bold text-[#282828] leading-tight">
              Hosanna Bakery &amp; Gifted Collections
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-neutral-600">
              Born in the heart of Auchi, Edo State, Hosanna Bakery &amp; Gifted Collections
              started with a simple conviction: celebrations and everyday moments deserve both
              warm, honest food and unforgettable presentation.
            </p>
            <p className="text-sm sm:text-base leading-relaxed text-neutral-600">
              Every morning, our ovens turn out golden bromate-free loaves, flaky beef meat
              pies, butter croissants, and bespoke celebration cakes. Beside our bakery counter,
              our gifting studio curates luxury hampers, hand-poured scented candles, custom
              ceramic mugs, and heavyweight apparel crafted alongside talented local artisans.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                to="/shop"
                className="inline-flex h-10 items-center justify-center rounded-md bg-[#F68B1E] px-5 text-xs font-semibold text-white hover:bg-[#E0760C] transition-colors"
              >
                SHOP COLLECTIONS
              </Link>
              <Link
                to="/custom-cakes"
                className="inline-flex h-10 items-center justify-center rounded-md border border-neutral-300 px-5 text-xs font-semibold text-[#282828] hover:border-[#F68B1E] hover:text-[#F68B1E] transition-colors"
              >
                ORDER A CUSTOM CAKE
              </Link>
            </div>
          </div>
          <div className="lg:col-span-6 min-h-[280px]">
            <ProductImage
              src={HERO_IMAGES.bakery}
              alt="Hosanna Bakery counter display with fresh loaves and croissants"
              className="h-full w-full object-cover"
            />
          </div>
        </div>
      </section>

      <section className="grid grid-cols-1 gap-5 md:grid-cols-3">
        <div className="rounded-lg bg-white p-6 shadow-sm space-y-2">
          <Croissant className="h-6 w-6 text-[#F68B1E]" />
          <h2 className="font-display text-base font-bold text-[#282828]">
            Fresh Daily Baking
          </h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Zero-bromate sliced loaves, sourdough, pastries, and espresso prepared fresh each
            morning before doors open at 7:00 AM.
          </p>
        </div>

        <div className="rounded-lg bg-white p-6 shadow-sm space-y-2">
          <Gift className="h-6 w-6 text-[#F68B1E]" />
          <h2 className="font-display text-base font-bold text-[#282828]">
            Curated Local Artisans
          </h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Our hampers pair gourmet bakery favorites with candles, ceramic stoneware, and
            cotton apparel finished with signature orange ribboning.
          </p>
        </div>

        <div className="rounded-lg bg-white p-6 shadow-sm space-y-2">
          <Truck className="h-6 w-6 text-[#F68B1E]" />
          <h2 className="font-display text-base font-bold text-[#282828]">
            Auchi &amp; Nationwide Delivery
          </h2>
          <p className="text-sm text-neutral-600 leading-relaxed">
            Free local pickup at KM 132 Auchi, same-day doorstep riders around town, and
            dependable 1–3 day interstate shipping across Nigeria.
          </p>
        </div>
      </section>

      <section className="overflow-hidden rounded-lg bg-white shadow-sm">
        <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
          <div className="lg:col-span-6 min-h-[280px] order-2 lg:order-1">
            <ProductImage
              src={HERO_IMAGES.hampers}
              alt="Curated Hosanna gift hampers with orange satin ribbons"
              className="h-full w-full object-cover"
            />
          </div>
          <div className="lg:col-span-6 p-8 sm:p-10 flex flex-col justify-center space-y-4 order-1 lg:order-2">
            <h2 className="font-display text-2xl font-bold text-[#282828]">
              Visit Us on the Okene Expressway
            </h2>
            <p className="text-sm text-neutral-600 leading-relaxed">
              Whether you are stopping by for morning coffee and warm meat pies, picking up a
              birthday cake, or arranging corporate hampers across Edo State and Abuja, our
              team is glad to welcome you.
            </p>
            <div className="flex items-start gap-2.5 text-sm text-[#282828]">
              <MapPin className="h-5 w-5 text-[#F68B1E] shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold">{STORE_ADDRESS}</p>
                <p className="text-neutral-500 mt-0.5">{STORE_HOURS}</p>
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}
