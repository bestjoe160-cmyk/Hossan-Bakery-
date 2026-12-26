-- =========================================================================
-- Hosanna Bakery & Gifted Collections — Complete Supabase PostgreSQL Script
-- Run this entire script inside: Supabase Dashboard -> SQL Editor -> New Query
-- Matches every table and column in src/db/schema.ts and seeds all 18 products.
-- =========================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- -------------------------------------------------------------------------
-- 1. Tables
-- -------------------------------------------------------------------------

-- Products Catalog
CREATE TABLE IF NOT EXISTS public.products (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  category TEXT NOT NULL,
  description TEXT NOT NULL,
  price_ngn INTEGER NOT NULL,
  compare_price_ngn INTEGER,
  image_url TEXT NOT NULL,
  gallery_urls TEXT NOT NULL DEFAULT '[]',
  badge TEXT,
  in_stock BOOLEAN NOT NULL DEFAULT TRUE,
  featured BOOLEAN NOT NULL DEFAULT FALSE,
  is_flash_sale BOOLEAN NOT NULL DEFAULT FALSE,
  stock_count INTEGER NOT NULL DEFAULT 20,
  delivery_estimate TEXT NOT NULL DEFAULT 'Same-day Auchi dispatch | 1–3 days interstate',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Uploaded Product Photos (persisted as base64 in DB)
CREATE TABLE IF NOT EXISTS public.media_uploads (
  id SERIAL PRIMARY KEY,
  mime_type TEXT NOT NULL,
  data_base64 TEXT NOT NULL,
  uploaded_by_uid TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Customer Orders (Order via WhatsApp Checkout)
CREATE TABLE IF NOT EXISTS public.orders (
  id SERIAL PRIMARY KEY,
  tracking_id TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  customer_phone TEXT NOT NULL,
  delivery_method TEXT NOT NULL CHECK (delivery_method IN ('pickup', 'auchi_dispatch', 'interstate')),
  delivery_address TEXT NOT NULL DEFAULT '',
  gift_note TEXT NOT NULL DEFAULT '',
  items_json TEXT NOT NULL,
  subtotal_ngn INTEGER NOT NULL,
  delivery_fee_ngn INTEGER NOT NULL,
  total_ngn INTEGER NOT NULL,
  payment_method TEXT NOT NULL DEFAULT 'whatsapp_transfer' CHECK (payment_method IN ('whatsapp_transfer', 'paystack')),
  payment_status TEXT NOT NULL DEFAULT 'Pending WhatsApp Confirmation',
  payment_reference TEXT NOT NULL DEFAULT '',
  tracking_status TEXT NOT NULL DEFAULT 'Pending' CHECK (tracking_status IN ('Pending', 'Confirmed', 'Out for Delivery', 'Delivered')),
  archived BOOLEAN NOT NULL DEFAULT FALSE,
  archived_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Custom Cake Quote Requests
CREATE TABLE IF NOT EXISTS public.cake_inquiries (
  id SERIAL PRIMARY KEY,
  reference_code TEXT NOT NULL UNIQUE,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT NOT NULL DEFAULT '',
  size TEXT NOT NULL,
  flavor TEXT NOT NULL,
  tiers INTEGER NOT NULL DEFAULT 1,
  inscription TEXT NOT NULL DEFAULT '',
  event_date TEXT NOT NULL,
  fulfillment_date TEXT NOT NULL,
  fulfillment_type TEXT NOT NULL DEFAULT 'pickup',
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'New' CHECK (status IN ('New', 'Quoted', 'Confirmed', 'Completed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Contact Form Messages
CREATE TABLE IF NOT EXISTS public.contact_messages (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  email TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  subject TEXT NOT NULL DEFAULT 'General Inquiry',
  message TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Newsletter Subscribers
CREATE TABLE IF NOT EXISTS public.newsletter_subscribers (
  id SERIAL PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Password-Only Admin Credentials (stores salted scrypt hash only)
CREATE TABLE IF NOT EXISTS public.admin_credentials (
  id SERIAL PRIMARY KEY,
  key_name TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Users Table (reserved for staff accounts if expanded later)
CREATE TABLE IF NOT EXISTS public.users (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'staff',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Live Support Chat Sessions (Supabase Realtime)
CREATE TABLE IF NOT EXISTS public.chat_sessions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  last_message TEXT NOT NULL DEFAULT '',
  unread_admin INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Live Support Chat Messages (Supabase Realtime)
CREATE TABLE IF NOT EXISTS public.chat_messages (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id UUID NOT NULL REFERENCES public.chat_sessions(id) ON DELETE CASCADE,
  sender_role TEXT NOT NULL CHECK (sender_role IN ('customer', 'admin')),
  message_text TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- -------------------------------------------------------------------------
-- 2. Indexes
-- -------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_products_category ON public.products (category);
CREATE INDEX IF NOT EXISTS idx_orders_tracking_id ON public.orders (tracking_id);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON public.orders (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_orders_archived ON public.orders (archived);
CREATE INDEX IF NOT EXISTS idx_cake_inquiries_created_at ON public.cake_inquiries (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_sessions_updated_at ON public.chat_sessions (updated_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_messages_session_created ON public.chat_messages (session_id, created_at ASC);

-- -------------------------------------------------------------------------
-- 3. Row Level Security (RLS)
-- Server-side Postgres / service_role connections bypass RLS automatically.
-- Direct browser (anon key) access is restricted to public catalog reads.
-- -------------------------------------------------------------------------
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.media_uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cake_inquiries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.contact_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.admin_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Public read products" ON public.products;
CREATE POLICY "Public read products"
  ON public.products FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Public read media uploads" ON public.media_uploads;
CREATE POLICY "Public read media uploads"
  ON public.media_uploads FOR SELECT
  TO anon, authenticated
  USING (true);

ALTER TABLE public.chat_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_messages ENABLE ROW LEVEL SECURITY;

-- Writes go exclusively through your Express API (service_role key) so roles
-- and validation are enforced server-side. SELECT allows Supabase Realtime
-- postgres_changes to push instant updates to connected browsers.
DROP POLICY IF EXISTS "Realtime read chat sessions" ON public.chat_sessions;
CREATE POLICY "Realtime read chat sessions"
  ON public.chat_sessions FOR SELECT
  TO anon, authenticated
  USING (true);

DROP POLICY IF EXISTS "Realtime read chat messages" ON public.chat_messages;
CREATE POLICY "Realtime read chat messages"
  ON public.chat_messages FOR SELECT
  TO anon, authenticated
  USING (true);

-- Enable Supabase Realtime replication idempotently
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_sessions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_sessions;
  END IF;

  IF NOT EXISTS (
    SELECT 1
    FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime'
      AND schemaname = 'public'
      AND tablename = 'chat_messages'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_messages;
  END IF;
END
$$;

-- -------------------------------------------------------------------------
-- 4. Supabase Storage Bucket & Policies for Product Photos
-- -------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('product-images', 'product-images', TRUE)
ON CONFLICT (id) DO NOTHING;

DROP POLICY IF EXISTS "Public read product images" ON storage.objects;
CREATE POLICY "Public read product images"
  ON storage.objects FOR SELECT
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Authenticated upload product images" ON storage.objects;
CREATE POLICY "Authenticated upload product images"
  ON storage.objects FOR INSERT
  TO authenticated
  WITH CHECK (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Authenticated update product images" ON storage.objects;
CREATE POLICY "Authenticated update product images"
  ON storage.objects FOR UPDATE
  TO authenticated
  USING (bucket_id = 'product-images');

DROP POLICY IF EXISTS "Authenticated delete product images" ON storage.objects;
CREATE POLICY "Authenticated delete product images"
  ON storage.objects FOR DELETE
  TO authenticated
  USING (bucket_id = 'product-images');

-- -------------------------------------------------------------------------
-- 5. Seed All 18 Existing Products (idempotent — safe to re-run)
-- -------------------------------------------------------------------------
INSERT INTO public.products (
  slug,
  name,
  category,
  description,
  price_ngn,
  compare_price_ngn,
  image_url,
  gallery_urls,
  badge,
  in_stock,
  featured,
  is_flash_sale,
  stock_count,
  delivery_estimate
)
VALUES
  (
    'hosanna-golden-brioche-loaf',
    'Hosanna Golden Sliced Brioche Loaf',
    'Bakery & Bread',
    'Baked fresh every morning in Auchi with rich farm butter, whole milk, and zero bromate. Soft, golden slices ideal for family breakfasts, toasted sandwiches, and morning tea.',
    2200,
    2600,
    '/src/assets/images/hero_bakery_bread_1798074998813.jpg',
    '["/src/assets/images/hero_bakery_bread_1798074998813.jpg","/src/assets/images/product_pastries_coffee_1798074999818.jpg"]',
    'Fresh Today',
    TRUE,
    TRUE,
    TRUE,
    45,
    'Same-day Auchi dispatch | Pickup ready hourly'
  ),
  (
    'artisan-sourdough-crust-loaf',
    'Artisan Crusty Sourdough Loaf',
    'Bakery & Bread',
    'Slow-fermented 24 hours for a deeply aromatic crust and tender, airy crumb. Hand-scored and stone-baked daily at our KM 132 Auchi bakery.',
    3500,
    NULL,
    '/src/assets/images/hero_bakery_bread_1798074998813.jpg',
    '["/src/assets/images/hero_bakery_bread_1798074998813.jpg"]',
    'Bakery Pick',
    TRUE,
    FALSE,
    TRUE,
    18,
    'Same-day Auchi dispatch | 1–2 days interstate'
  ),
  (
    'flaky-nigerian-meat-pie-box',
    'Flaky Beef Meat Pie & Croissant Box (6 pcs)',
    'Pastries & Coffee',
    'Three generous golden beef meat pies filled with spiced minced beef, potatoes, and carrots paired with three buttery French croissants. Served warm for local Auchi delivery.',
    6500,
    7800,
    '/src/assets/images/product_pastries_coffee_1798074999818.jpg',
    '["/src/assets/images/product_pastries_coffee_1798074999818.jpg","/src/assets/images/hero_bakery_bread_1798074998813.jpg"]',
    'Best Seller',
    TRUE,
    TRUE,
    TRUE,
    30,
    'Same-day Auchi dispatch | Pickup ready hourly'
  ),
  (
    'morning-latte-pastry-combo',
    'Hot Signature Latte & Croissant Pairing',
    'Pastries & Coffee',
    'Freshly pulled espresso folded into silky steamed milk with microfoam art, accompanied by a crisp all-butter croissant straight off the morning tray.',
    4800,
    NULL,
    '/src/assets/images/product_pastries_coffee_1798074999818.jpg',
    '["/src/assets/images/product_pastries_coffee_1798074999818.jpg"]',
    NULL,
    TRUE,
    FALSE,
    FALSE,
    25,
    'Same-day Auchi dispatch | Local pickup'
  ),
  (
    'ivory-gold-two-tier-celebration-cake',
    'Ivory Gold Two-Tier Celebration Cake',
    'Custom Cakes',
    'Signature two-tier buttercream celebration cake accented with edible gold leaf and delicate dried botanicals. Available in vanilla, chocolate fudge, or red velvet for weddings, birthdays, and anniversaries.',
    65000,
    75000,
    '/src/assets/images/hero_custom_cake_1798074997350.jpg',
    '["/src/assets/images/hero_custom_cake_1798074997350.jpg","/src/assets/images/hero_gift_hampers_1798074999333.jpg"]',
    'Signature',
    TRUE,
    TRUE,
    FALSE,
    6,
    '48 hrs notice | Auchi & Edo State delivery'
  ),
  (
    'classic-birthday-buttercream-cake-8in',
    'Classic 8-Inch Birthday Cake (Custom Note)',
    'Custom Cakes',
    'Moist three-layer 8-inch cake frosted in velvety ivory Swiss meringue buttercream with a personalized piped inscription included.',
    28000,
    32000,
    '/src/assets/images/hero_custom_cake_1798074997350.jpg',
    '["/src/assets/images/hero_custom_cake_1798074997350.jpg"]',
    'Popular',
    TRUE,
    TRUE,
    TRUE,
    10,
    'Same-day Auchi dispatch | 24 hrs custom text'
  ),
  (
    'royal-executive-gift-hamper',
    'Royal Executive Wicker Gift Hamper',
    'Gift Hampers',
    'Hand-woven wicker basket wrapped in Hosanna orange satin ribbon featuring artisan cocoa chocolate, sea salt caramels, wildflower honey, fig crackers, a ceramic mug, and an amber scented candle.',
    48500,
    55000,
    '/src/assets/images/hero_gift_hampers_1798074999333.jpg',
    '["/src/assets/images/hero_gift_hampers_1798074999333.jpg","/src/assets/images/product_candles_mugs_1798074998898.jpg","/src/assets/images/product_apparel_giftbox_1798075000697.jpg"]',
    'Save 12%',
    TRUE,
    TRUE,
    TRUE,
    14,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'heritage-celebration-gift-box',
    'Heritage Matte Gift Box with Loose-Leaf Tea',
    'Gift Hampers',
    'Forest-slate keepsake box tied with burnt orange ribbon, curated with organic loose-leaf tea, wildflower honey, spiced amber soy candle, single-origin chocolate bar, and embossed mug.',
    34000,
    NULL,
    '/src/assets/images/hero_gift_hampers_1798074999333.jpg',
    '["/src/assets/images/hero_gift_hampers_1798074999333.jpg","/src/assets/images/product_apparel_giftbox_1798075000697.jpg"]',
    'Gift Ready',
    TRUE,
    TRUE,
    FALSE,
    19,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'spiced-amber-soy-candle-and-mug',
    'Spiced Amber Soy Candle & Ceramic Mug Set',
    'Candles, Mugs & Apparel',
    'Hand-poured wooden-wick soy wax candle in warm spiced amber glass paired with a matte white ceramic coffee mug trimmed in signature orange glaze. Ideal for desks, homes, and thoughtful thank-you gifts.',
    15500,
    18500,
    '/src/assets/images/product_candles_mugs_1798074998898.jpg',
    '["/src/assets/images/product_candles_mugs_1798074998898.jpg","/src/assets/images/hero_gift_hampers_1798074999333.jpg"]',
    'Top Rated',
    TRUE,
    TRUE,
    TRUE,
    28,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'custom-ceramic-coffee-mug',
    'Minimalist Orange-Rim Ceramic Coffee Mug',
    'Candles, Mugs & Apparel',
    'Durable 350ml matte stoneware mug crafted by partner local artisans with a hand-painted orange rim. Microwave-safe and ready for optional name printing.',
    6800,
    NULL,
    '/src/assets/images/product_candles_mugs_1798074998898.jpg',
    '["/src/assets/images/product_candles_mugs_1798074998898.jpg"]',
    NULL,
    TRUE,
    FALSE,
    FALSE,
    40,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'heavyweight-cream-tee-gift-box',
    'Heavyweight Cream Cotton Tee in Gift Box',
    'Candles, Mugs & Apparel',
    'Premium 240gsm breathable combed cotton T-shirt presented flat inside a crisp white keepsake box finished with vibrant orange grosgrain ribbon. Ready to gift with your personal note.',
    19500,
    23000,
    '/src/assets/images/product_apparel_giftbox_1798075000697.jpg',
    '["/src/assets/images/product_apparel_giftbox_1798075000697.jpg"]',
    'New Arrival',
    TRUE,
    TRUE,
    FALSE,
    22,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'signature-ribbon-occasion-gift-box',
    'Build-Your-Own Ribbon Occasion Gift Box',
    'Gift Hampers',
    'Sturdy rigid white presentation box with signature Hosanna orange grosgrain ribbon, tissue lining, and custom calligraphy gift card—ready for bakery treats or artisan keepsakes.',
    8500,
    10000,
    '/src/assets/images/product_apparel_giftbox_1798075000697.jpg',
    '["/src/assets/images/product_apparel_giftbox_1798075000697.jpg"]',
    NULL,
    TRUE,
    FALSE,
    FALSE,
    35,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'meat-pie-aaf7',
    'Meat pie',
    'Pastries & Coffee',
    'Delicious and yummy',
    1800,
    2500,
    '/api/media/1',
    '["/api/media/1"]',
    NULL,
    TRUE,
    TRUE,
    TRUE,
    20,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'meat-pie-c9b6',
    'Meat pie',
    'Bakery & Bread',
    'Delicious meat pie',
    50000,
    7000,
    '/api/media/2',
    '["/api/media/2"]',
    NULL,
    TRUE,
    TRUE,
    FALSE,
    20,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'bread-035d',
    'Bread',
    'Bakery & Bread',
    'Freshly baked bread',
    8000,
    NULL,
    '/api/media/3',
    '["/api/media/3"]',
    NULL,
    TRUE,
    TRUE,
    TRUE,
    20,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'bread-762f',
    'Bread',
    'Bakery & Bread',
    'Freshly baked bread',
    10000,
    NULL,
    '/api/media/4',
    '["/api/media/4"]',
    NULL,
    TRUE,
    TRUE,
    TRUE,
    20,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'bread-472b',
    'Bread',
    'Bakery & Bread',
    'Freshly baked bread',
    5000,
    NULL,
    '/api/media/5',
    '["/api/media/5"]',
    NULL,
    TRUE,
    TRUE,
    FALSE,
    20,
    'Same-day Auchi dispatch | 1–3 days interstate'
  ),
  (
    'donut-4197',
    'Donut',
    'Pastries & Coffee',
    'Yummy',
    2000,
    NULL,
    '/api/media/6',
    '["/api/media/6"]',
    NULL,
    TRUE,
    TRUE,
    FALSE,
    20,
    'Same-day Auchi dispatch | 1–3 days interstate'
  )
ON CONFLICT (slug) DO NOTHING;

-- Keep serial sequence aligned with the latest row
SELECT setval(
  pg_get_serial_sequence('public.products', 'id'),
  COALESCE((SELECT MAX(id) FROM public.products), 1),
  TRUE
);
