export const STORE_NAME = 'Hosanna Bakery & Gifted Collections';
export const STORE_ADDRESS = 'KM 132, Benin/Abuja Okene Expressway, Auchi, Edo State';
export const STORE_HOURS = 'Mon – Sat: 7:00 AM – 8:30 PM | Sun: 12:00 PM – 7:00 PM';
export const STORE_PHONE = import.meta.env.VITE_STORE_PHONE || '+234 802 655 3251';
export const WHATSAPP_NUMBER = (
  import.meta.env.VITE_WHATSAPP_NUMBER || '2347047125868'
).replace(/\D/g, '');
export const PAYSTACK_PUBLIC_KEY =
  (import.meta.env.VITE_PAYSTACK_PUBLIC_KEY || '').trim();

export const CATEGORIES = [
  'Bakery & Bread',
  'Pastries & Coffee',
  'Custom Cakes',
  'Gift Hampers',
  'Candles, Mugs & Apparel',
  'Small Chops & Platters',
] as const;

export type ProductCategory = (typeof CATEGORIES)[number];

export const DELIVERY_OPTIONS = [
  {
    id: 'pickup',
    label: 'Auchi Local Pickup',
    description: 'Collect fresh at KM 132, Benin/Abuja Okene Expressway, Auchi',
    feeNgn: 0,
    estimate: 'Ready in 1–2 hours',
  },
  {
    id: 'auchi_dispatch',
    label: 'Auchi Same-Day Dispatch',
    description: 'Doorstep rider delivery across Auchi & Polytechnic axis',
    feeNgn: 1500,
    estimate: 'Same-day Auchi dispatch',
  },
  {
    id: 'interstate',
    label: 'Interstate Delivery',
    description: 'Benin City, Abuja, Lagos, Lokoja & nationwide courier',
    feeNgn: 4500,
    estimate: '1–3 days interstate',
  },
] as const;

export type DeliveryMethodId = (typeof DELIVERY_OPTIONS)[number]['id'];

export const ORDER_STATUS_STEPS = [
  'Pending',
  'Confirmed',
  'Out for Delivery',
  'Delivered',
] as const;

export const ORDER_STATUS_LABELS: Record<string, string> = {
  Pending: 'Order Received',
  Confirmed: 'Confirmed & Baking/Packing',
  'Out for Delivery': 'Out for Delivery',
  Delivered: 'Delivered',
};

export const CAKE_SIZES = [
  '6 inches (Serves 6–8)',
  '8 inches (Serves 12–16)',
  '10 inches (Serves 20–25)',
  '12 inches (Serves 30–40)',
] as const;

export const CAKE_FLAVORS = [
  'Rich Vanilla Buttercream',
  'Classic Chocolate Fudge',
  'Red Velvet & Cream Cheese',
  'Strawberry Swirl',
  'Coconut & Pineapple',
  'Mixed Fruit Celebration',
] as const;

export const HERO_IMAGES = {
  bakery: '/src/assets/images/hero_bakery_bread_1798074998813.jpg',
  hampers: '/src/assets/images/hero_gift_hampers_1798074999333.jpg',
  cake: '/src/assets/images/hero_custom_cake_1798074997350.jpg',
  pastries: '/src/assets/images/product_pastries_coffee_1798074999818.jpg',
  candlesMugs: '/src/assets/images/product_candles_mugs_1798074998898.jpg',
  apparelGiftbox: '/src/assets/images/product_apparel_giftbox_1798075000697.jpg',
  croissants: '/src/assets/images/pastry_croissants_1798093095603.jpg',
  cinnamonRolls: '/src/assets/images/pastry_cinnamon_rolls_1798093096315.jpg',
  sausageRolls: '/src/assets/images/pastry_sausage_rolls_1798093095772.jpg',
  redVelvetCupcakes: '/src/assets/images/pastry_red_velvet_cupcakes_1798093097300.jpg',
  chocolateMuffins: '/src/assets/images/pastry_chocolate_muffins_1798093098623.jpg',
  glazedDonuts: '/src/assets/images/pastry_glazed_donuts_1798093096985.jpg',
  smallChops: '/src/assets/images/category_small_chops_platters_1798093761549.jpg',
  customCakesShowcase: '/src/assets/images/custom_cakes_showcase_1798300956739.jpg',
  giftHampersShowcase: '/src/assets/images/gift_hampers_showcase_1798300956880.jpg',
} as const;
