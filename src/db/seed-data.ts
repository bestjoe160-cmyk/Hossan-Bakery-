export interface SeedProduct {
  slug: string;
  name: string;
  category: string;
  description: string;
  priceNgn: number;
  comparePriceNgn: number | null;
  imageUrl: string;
  galleryUrls: string;
  badge: string | null;
  inStock: boolean;
  featured: boolean;
  isFlashSale: boolean;
  stockCount: number;
  deliveryEstimate: string;
}

const IMG_BAKERY = '/src/assets/images/hero_bakery_bread_1798074998813.jpg';
const IMG_HAMPERS = '/src/assets/images/hero_gift_hampers_1798074999333.jpg';
const IMG_CAKE = '/src/assets/images/hero_custom_cake_1798074997350.jpg';
const IMG_PASTRIES = '/src/assets/images/product_pastries_coffee_1798074999818.jpg';
const IMG_CANDLES = '/src/assets/images/product_candles_mugs_1798074998898.jpg';
const IMG_APPAREL = '/src/assets/images/product_apparel_giftbox_1798075000697.jpg';

export const STARTER_PRODUCTS: SeedProduct[] = [
  {
    slug: 'hosanna-golden-brioche-loaf',
    name: 'Hosanna Golden Sliced Brioche Loaf',
    category: 'Bakery & Bread',
    description:
      'Baked fresh every morning in Auchi with rich farm butter, whole milk, and zero bromate. Soft, golden slices ideal for family breakfasts, toasted sandwiches, and morning tea.',
    priceNgn: 2200,
    comparePriceNgn: 2600,
    imageUrl: IMG_BAKERY,
    galleryUrls: JSON.stringify([IMG_BAKERY, IMG_PASTRIES]),
    badge: 'Fresh Today',
    inStock: true,
    featured: true,
    isFlashSale: true,
    stockCount: 45,
    deliveryEstimate: 'Same-day Auchi dispatch | Pickup ready hourly',
  },
  {
    slug: 'artisan-sourdough-crust-loaf',
    name: 'Artisan Crusty Sourdough Loaf',
    category: 'Bakery & Bread',
    description:
      'Slow-fermented 24 hours for a deeply aromatic crust and tender, airy crumb. Hand-scored and stone-baked daily at our KM 132 Auchi bakery.',
    priceNgn: 3500,
    comparePriceNgn: null,
    imageUrl: IMG_BAKERY,
    galleryUrls: JSON.stringify([IMG_BAKERY]),
    badge: 'Bakery Pick',
    inStock: true,
    featured: false,
    isFlashSale: true,
    stockCount: 18,
    deliveryEstimate: 'Same-day Auchi dispatch | 1–2 days interstate',
  },
  {
    slug: 'flaky-nigerian-meat-pie-box',
    name: 'Flaky Beef Meat Pie & Croissant Box (6 pcs)',
    category: 'Pastries & Coffee',
    description:
      'Three generous golden beef meat pies filled with spiced minced beef, potatoes, and carrots paired with three buttery French croissants. Served warm for local Auchi delivery.',
    priceNgn: 6500,
    comparePriceNgn: 7800,
    imageUrl: IMG_PASTRIES,
    galleryUrls: JSON.stringify([IMG_PASTRIES, IMG_BAKERY]),
    badge: 'Best Seller',
    inStock: true,
    featured: true,
    isFlashSale: true,
    stockCount: 30,
    deliveryEstimate: 'Same-day Auchi dispatch | Pickup ready hourly',
  },
  {
    slug: 'morning-latte-pastry-combo',
    name: 'Hot Signature Latte & Croissant Pairing',
    category: 'Pastries & Coffee',
    description:
      'Freshly pulled espresso folded into silky steamed milk with microfoam art, accompanied by a crisp all-butter croissant straight off the morning tray.',
    priceNgn: 4800,
    comparePriceNgn: null,
    imageUrl: IMG_PASTRIES,
    galleryUrls: JSON.stringify([IMG_PASTRIES]),
    badge: null,
    inStock: true,
    featured: false,
    isFlashSale: false,
    stockCount: 25,
    deliveryEstimate: 'Same-day Auchi dispatch | Local pickup',
  },
  {
    slug: 'ivory-gold-two-tier-celebration-cake',
    name: 'Ivory Gold Two-Tier Celebration Cake',
    category: 'Custom Cakes',
    description:
      'Signature two-tier buttercream celebration cake accented with edible gold leaf and delicate dried botanicals. Available in vanilla, chocolate fudge, or red velvet for weddings, birthdays, and anniversaries.',
    priceNgn: 65000,
    comparePriceNgn: 75000,
    imageUrl: IMG_CAKE,
    galleryUrls: JSON.stringify([IMG_CAKE, IMG_HAMPERS]),
    badge: 'Signature',
    inStock: true,
    featured: true,
    isFlashSale: false,
    stockCount: 6,
    deliveryEstimate: '48 hrs notice | Auchi & Edo State delivery',
  },
  {
    slug: 'classic-birthday-buttercream-cake-8in',
    name: 'Classic 8-Inch Birthday Cake (Custom Note)',
    category: 'Custom Cakes',
    description:
      'Moist three-layer 8-inch cake frosted in velvety ivory Swiss meringue buttercream with a personalized piped inscription included.',
    priceNgn: 28000,
    comparePriceNgn: 32000,
    imageUrl: IMG_CAKE,
    galleryUrls: JSON.stringify([IMG_CAKE]),
    badge: 'Popular',
    inStock: true,
    featured: true,
    isFlashSale: true,
    stockCount: 10,
    deliveryEstimate: 'Same-day Auchi dispatch | 24 hrs custom text',
  },
  {
    slug: 'royal-executive-gift-hamper',
    name: 'Royal Executive Wicker Gift Hamper',
    category: 'Gift Hampers',
    description:
      'Hand-woven wicker basket wrapped in Hosanna orange satin ribbon featuring artisan cocoa chocolate, sea salt caramels, wildflower honey, fig crackers, a ceramic mug, and an amber scented candle.',
    priceNgn: 48500,
    comparePriceNgn: 55000,
    imageUrl: IMG_HAMPERS,
    galleryUrls: JSON.stringify([IMG_HAMPERS, IMG_CANDLES, IMG_APPAREL]),
    badge: 'Save 12%',
    inStock: true,
    featured: true,
    isFlashSale: true,
    stockCount: 14,
    deliveryEstimate: 'Same-day Auchi dispatch | 1–3 days interstate',
  },
  {
    slug: 'heritage-celebration-gift-box',
    name: 'Heritage Matte Gift Box with Loose-Leaf Tea',
    category: 'Gift Hampers',
    description:
      'Forest-slate keepsake box tied with burnt orange ribbon, curated with organic loose-leaf tea, wildflower honey, spiced amber soy candle, single-origin chocolate bar, and embossed mug.',
    priceNgn: 34000,
    comparePriceNgn: null,
    imageUrl: IMG_HAMPERS,
    galleryUrls: JSON.stringify([IMG_HAMPERS, IMG_APPAREL]),
    badge: 'Gift Ready',
    inStock: true,
    featured: true,
    isFlashSale: false,
    stockCount: 19,
    deliveryEstimate: 'Same-day Auchi dispatch | 1–3 days interstate',
  },
  {
    slug: 'spiced-amber-soy-candle-and-mug',
    name: 'Spiced Amber Soy Candle & Ceramic Mug Set',
    category: 'Candles, Mugs & Apparel',
    description:
      'Hand-poured wooden-wick soy wax candle in warm spiced amber glass paired with a matte white ceramic coffee mug trimmed in signature orange glaze. Ideal for desks, homes, and thoughtful thank-you gifts.',
    priceNgn: 15500,
    comparePriceNgn: 18500,
    imageUrl: IMG_CANDLES,
    galleryUrls: JSON.stringify([IMG_CANDLES, IMG_HAMPERS]),
    badge: 'Top Rated',
    inStock: true,
    featured: true,
    isFlashSale: true,
    stockCount: 28,
    deliveryEstimate: 'Same-day Auchi dispatch | 1–3 days interstate',
  },
  {
    slug: 'custom-ceramic-coffee-mug',
    name: 'Minimalist Orange-Rim Ceramic Coffee Mug',
    category: 'Candles, Mugs & Apparel',
    description:
      'Durable 350ml matte stoneware mug crafted by partner local artisans with a hand-painted orange rim. Microwave-safe and ready for optional name printing.',
    priceNgn: 6800,
    comparePriceNgn: null,
    imageUrl: IMG_CANDLES,
    galleryUrls: JSON.stringify([IMG_CANDLES]),
    badge: null,
    inStock: true,
    featured: false,
    isFlashSale: false,
    stockCount: 40,
    deliveryEstimate: 'Same-day Auchi dispatch | 1–3 days interstate',
  },
  {
    slug: 'heavyweight-cream-tee-gift-box',
    name: 'Heavyweight Cream Cotton Tee in Gift Box',
    category: 'Candles, Mugs & Apparel',
    description:
      'Premium 240gsm breathable combed cotton T-shirt presented flat inside a crisp white keepsake box finished with vibrant orange grosgrain ribbon. Ready to gift with your personal note.',
    priceNgn: 19500,
    comparePriceNgn: 23000,
    imageUrl: IMG_APPAREL,
    galleryUrls: JSON.stringify([IMG_APPAREL, IMG_HAMPERS]),
    badge: 'New Arrival',
    inStock: true,
    featured: true,
    isFlashSale: false,
    stockCount: 22,
    deliveryEstimate: 'Same-day Auchi dispatch | 1–3 days interstate',
  },
  {
    slug: 'signature-ribbon-occasion-gift-box',
    name: 'Build-Your-Own Ribbon Occasion Gift Box',
    category: 'Gift Hampers',
    description:
      'Sturdy rigid white presentation box with signature Hosanna orange grosgrain ribbon, tissue lining, and custom calligraphy gift card—ready for bakery treats or artisan keepsakes.',
    priceNgn: 8500,
    comparePriceNgn: 10000,
    imageUrl: IMG_APPAREL,
    galleryUrls: JSON.stringify([IMG_APPAREL]),
    badge: null,
    inStock: true,
    featured: false,
    isFlashSale: false,
    stockCount: 35,
    deliveryEstimate: 'Same-day Auchi dispatch | 1–3 days interstate',
  },
];
