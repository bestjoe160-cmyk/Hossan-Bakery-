import express, { type Request, type Response } from 'express';
import dotenv from 'dotenv';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { desc, eq, ilike, or, and, gte, lte, asc, count } from 'drizzle-orm';
import { z } from 'zod';
import { db } from './src/db/index.ts';
import {
  products,
  orders,
  cakeInquiries,
  contactMessages,
  newsletterSubscribers,
  mediaUploads,
  chatSessions,
  chatMessages,
  customerFeedback,
  type ProductRow,
  type OrderRow,
} from './src/db/schema.ts';
import { STARTER_PRODUCTS } from './src/db/seed-data.ts';
import {
  requireAdmin,
  type AuthRequest,
} from './src/middleware/auth.ts';
import { getGeminiClient } from './src/lib/geminiServer.ts';
import {
  CHAT_LINK_BLOCKED_MESSAGE,
  containsSuspiciousLink,
} from './src/lib/chatSafety.ts';
import {
  createRateLimiter,
  signChatSessionToken,
  verifyChatSessionToken,
  verifyPaystackWebhookSignature,
} from './src/lib/securityServer.ts';
import {
  formatSupabaseError,
  getSupabaseAnonClient,
  isSupabaseAuthError,
  markSupabaseAdminRejected,
  resolveSupabaseAdminClient,
  serializeSupabaseCakeInquiry,
  serializeSupabaseChatMessage,
  serializeSupabaseChatSession,
  serializeSupabaseContactMessage,
  serializeSupabaseOrder,
  serializeSupabaseProduct,
  serializePublicFeedback,
  serializeAdminFeedback,
  type SupabaseCakeInquiryRow,
  type SupabaseChatMessageRow,
  type SupabaseChatSessionRow,
  type SupabaseContactMessageRow,
  type SupabaseCustomerFeedbackRow,
  type SupabaseOrderRow,
  type SupabaseProductRow,
} from './src/lib/supabaseServer.ts';

dotenv.config();

const app = express();
const PORT = Number(process.env['PORT'] || 3000);
const isProduction = process.env['NODE_ENV'] === 'production';

app.disable('x-powered-by');
app.set('trust proxy', true);

// Baseline HTTP security headers (iframe-safe for preview hosting)
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  if (req.path.startsWith('/api/')) {
    res.setHeader('X-Robots-Tag', 'noindex, nofollow');
  }
  next();
});

app.use(
  express.json({
    limit: '5mb',
    verify: (req, _res, buf) => {
      if ((req as Request).originalUrl?.startsWith('/api/webhooks/paystack')) {
        (req as Request & { rawBody?: Buffer }).rawBody = Buffer.from(buf);
      }
    },
  }),
);

// Bounded per-IP rate limiters protecting payments, order lookup, storage, and Gemini quota
const ordersRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 20,
  keyPrefix: 'orders',
  message: 'Too many checkout requests from your network. Please wait a few minutes and try again.',
});
const paystackRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 25,
  keyPrefix: 'paystack',
  message: 'Too many payment attempts. Please wait a moment and try again.',
});
const trackOrderRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 30,
  keyPrefix: 'track',
  message: 'Too many order lookup attempts. Please wait a few minutes and try again.',
});
const chatCreateRateLimiter = createRateLimiter({
  windowMs: 15 * 60 * 1000,
  max: 10,
  keyPrefix: 'chat-create',
  message: 'Too many new chat sessions started. Please wait a few minutes before starting another.',
});
const chatMessageRateLimiter = createRateLimiter({
  windowMs: 2 * 60 * 1000,
  max: 30,
  keyPrefix: 'chat-msg',
  message: 'You are sending messages too quickly. Please pause for a few seconds.',
});
const chatUploadRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  keyPrefix: 'chat-upload',
  message: 'Upload limit reached temporarily. Please wait a few minutes before uploading again.',
});
const chatAiRateLimiter = createRateLimiter({
  windowMs: 5 * 60 * 1000,
  max: 15,
  keyPrefix: 'chat-ai',
  message: 'Our assistant is taking a short breather. A team member can still reply shortly.',
});
const chatHandoffRateLimiter = createRateLimiter({
  windowMs: 10 * 60 * 1000,
  max: 10,
  keyPrefix: 'chat-handoff',
  message: 'Support has already been notified. Please wait a moment.',
});

const DELIVERY_FEES: Record<string, number> = {
  pickup: 0,
  auchi_dispatch: 1500,
  interstate: 4500,
};

const VALID_CATEGORIES = [
  'Bakery & Bread',
  'Pastries & Coffee',
  'Custom Cakes',
  'Gift Hampers',
  'Candles, Mugs & Apparel',
  'Small Chops & Platters',
] as const;

const VALID_TRACKING_STATUSES = [
  'Pending',
  'Confirmed',
  'Out for Delivery',
  'Delivered',
] as const;

const VALID_PAYMENT_STATUSES = [
  'Paid',
  'Pending WhatsApp Confirmation',
  'Awaiting Transfer',
  'Awaiting Payment',
] as const;

const VALID_INQUIRY_STATUSES = ['New', 'Quoted', 'Confirmed', 'Completed'] as const;

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_UPLOAD_BYTES = 2 * 1024 * 1024;

let seedPromise: Promise<void> | null = null;

async function ensureProductsSeeded(): Promise<void> {
  if (seedPromise) {
    return seedPromise;
  }
  seedPromise = (async () => {
    try {
      const existing = await db.select({ total: count() }).from(products);
      const total = Number(existing[0]?.total ?? 0);
      if (total === 0) {
        await db
          .insert(products)
          .values(STARTER_PRODUCTS)
          .onConflictDoNothing();
      }
    } catch (error) {
      seedPromise = null;
      console.error('Database seed check failed:', error);
      throw new Error('Failed to load catalog data.', { cause: error });
    }
  })();
  return seedPromise;
}

function normalizeDeliveryZone(raw?: string | null): 'auchi_only' | 'edo_state' | 'worldwide' {
  if (raw === 'auchi_only' || raw === 'edo_state') return raw;
  return 'worldwide';
}

function isMissingDeliveryZoneColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = String(rec.code || '');
  const message = String(rec.message || '').toLowerCase();
  if (code !== '42703' && code !== 'PGRST204' && !message.includes('column')) return false;
  return message.includes('is_perishable') || message.includes('delivery_zone');
}

function getDeliveryZoneConstraintMessage(error: unknown): string | null {
  if (!error || typeof error !== 'object') return null;
  const rec = error as { code?: unknown; message?: unknown };
  const code = String(rec.code || '');
  const message = String(rec.message || '').trim();
  const lower = message.toLowerCase();
  if (
    code === '23514' &&
    (lower.includes('perishable') || lower.includes('edo state') || lower.includes('auchi'))
  ) {
    return message;
  }
  return null;
}

function serializeProduct(row: ProductRow) {
  let galleryUrls: string[] = [];
  try {
    const parsed = JSON.parse(row.galleryUrls);
    if (Array.isArray(parsed)) {
      galleryUrls = parsed.filter((u): u is string => typeof u === 'string');
    }
  } catch {
    galleryUrls = [];
  }
  if (!galleryUrls.includes(row.imageUrl)) {
    galleryUrls.unshift(row.imageUrl);
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    description: row.description,
    priceNgn: row.priceNgn,
    comparePriceNgn: row.comparePriceNgn,
    imageUrl: row.imageUrl,
    galleryUrls,
    badge: row.badge,
    inStock: row.inStock,
    featured: row.featured,
    isFlashSale: row.isFlashSale,
    stockCount: row.stockCount,
    deliveryEstimate: row.deliveryEstimate,
    isPerishable: Boolean(row.isPerishable),
    deliveryZone: normalizeDeliveryZone(row.deliveryZone),
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

function serializeOrder(row: OrderRow) {
  let items: unknown[] = [];
  try {
    const parsed = JSON.parse(row.itemsJson);
    if (Array.isArray(parsed)) items = parsed;
  } catch {
    items = [];
  }
  return {
    id: row.id,
    trackingId: row.trackingId,
    customerName: row.customerName,
    customerEmail: row.customerEmail,
    customerPhone: row.customerPhone,
    deliveryMethod: row.deliveryMethod,
    deliveryAddress: row.deliveryAddress,
    giftNote: row.giftNote,
    items,
    subtotalNgn: row.subtotalNgn,
    deliveryFeeNgn: row.deliveryFeeNgn,
    totalNgn: row.totalNgn,
    paymentMethod: row.paymentMethod,
    paymentStatus: row.paymentStatus,
    paymentReference: row.paymentReference,
    trackingStatus: row.trackingStatus,
    archived: Boolean(row.archived),
    archivedAt: row.archivedAt ? row.archivedAt.toISOString() : null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

function generateTrackingId(): string {
  const num = crypto.randomInt(1000, 9999);
  const suffix = crypto.randomBytes(1).toString('hex').toUpperCase();
  return `HSN-${num}${suffix}`;
}

function generateCakeRef(): string {
  const num = crypto.randomInt(100, 999);
  return `CAKE-${num}${crypto.randomBytes(1).toString('hex').toUpperCase()}`;
}

function slugify(text: string): string {
  const base = text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${base || 'item'}-${crypto.randomBytes(2).toString('hex')}`;
}

function normalizePhoneTail(phone: string): string {
  return phone.replace(/\D/g, '').slice(-10);
}

function sanitizePostgrestSearch(raw: string): string {
  return raw.replace(/[(),.%*"'\\]/g, ' ').replace(/\s+/g, ' ').trim();
}

// ---------- Public Endpoints ----------

app.get('/api/keep-alive', async (_req: Request, res: Response) => {
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    const sb = sbAdmin || getSupabaseAnonClient();
    if (sb) {
      const { error } = await sb.from('products').select('id').limit(1);
      if (error) {
        if (sb === sbAdmin && isSupabaseAuthError(error)) {
          markSupabaseAdminRejected(error);
          const anon = getSupabaseAnonClient();
          if (anon) {
            const { error: anonErr } = await anon.from('products').select('id').limit(1);
            if (!anonErr) {
              res.status(200).json({ status: 'alive' });
              return;
            }
          }
        }
        throw error;
      }
      res.status(200).json({ status: 'alive' });
      return;
    }
    await db.select({ id: products.id }).from(products).limit(1);
    res.status(200).json({ status: 'alive' });
  } catch (error) {
    console.error('Keep-alive check failed:', formatSupabaseError(error));
    res.status(503).json({ status: 'unavailable' });
  }
});

app.get('/api/config', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const sbAdmin = await resolveSupabaseAdminClient();
  const supabaseMode = sbAdmin
    ? 'service_role'
    : getSupabaseAnonClient()
      ? 'anon'
      : 'disabled';
  res.json({
    whatsappNumber: (process.env['VITE_WHATSAPP_NUMBER'] || '2347047125868').replace(
      /\D/g,
      '',
    ),
    storePhone: process.env['VITE_STORE_PHONE'] || '+234 802 655 3251',
    paystackPublicKey: (
      process.env['VITE_PAYSTACK_PUBLIC_KEY'] ||
      process.env['PAYSTACK_PUBLIC_KEY'] ||
      ''
    )
      .trim()
      .replace(/^['"]|['"]$/g, ''),
    paystackServerVerifyConfigured: Boolean(
      (
        process.env['PAYSTACK_SECRET_KEY'] ||
        process.env['PAYSTACK_SECRET'] ||
        ''
      )
        .trim()
        .replace(/^['"]|['"]$/g, ''),
    ),
    supabaseConfigured: supabaseMode !== 'disabled',
    supabaseMode,
  });
});

app.get('/api/media/:id', async (req: Request, res: Response) => {
  const mediaId = Number(req.params['id']);
  if (!Number.isInteger(mediaId) || mediaId <= 0) {
    res.status(400).send('Invalid media ID');
    return;
  }
  try {
    const sb = (await resolveSupabaseAdminClient()) || getSupabaseAnonClient();
    if (sb) {
      const { data: sbMedia } = await sb
        .from('media_uploads')
        .select('mime_type,data_base64,uploaded_by_uid')
        .eq('id', mediaId)
        .maybeSingle();
      if (
        sbMedia &&
        !String(sbMedia.uploaded_by_uid || '').startsWith('chat:') &&
        ALLOWED_IMAGE_MIMES.has(sbMedia.mime_type)
      ) {
        const buf = Buffer.from(sbMedia.data_base64, 'base64');
        res.setHeader('Content-Type', sbMedia.mime_type);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        res.send(buf);
        return;
      }
    }
    const rows = await db
      .select()
      .from(mediaUploads)
      .where(eq(mediaUploads.id, mediaId))
      .limit(1);
    const media = rows[0];
    if (
      !media ||
      String(media.uploadedByUid || '').startsWith('chat:') ||
      !ALLOWED_IMAGE_MIMES.has(media.mimeType)
    ) {
      res.status(404).send('Image not found');
      return;
    }
    const buf = Buffer.from(media.dataBase64, 'base64');
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    res.send(buf);
  } catch (error) {
    console.error('Media fetch error:', error);
    res.status(500).send('Unable to load image');
  }
});

app.get('/api/products', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const category = typeof req.query['category'] === 'string' ? req.query['category'].trim() : '';
    const search = typeof req.query['search'] === 'string' ? req.query['search'].trim() : '';
    const sort = typeof req.query['sort'] === 'string' ? req.query['sort'].trim() : 'newest';
    const inStockOnly = req.query['inStockOnly'] === 'true';
    const flashOnly = req.query['flash'] === 'true';
    const featuredOnly = req.query['featured'] === 'true';
    const minPrice = req.query['minPrice'] ? Number(req.query['minPrice']) : null;
    const maxPrice = req.query['maxPrice'] ? Number(req.query['maxPrice']) : null;

    const sbAdmin = await resolveSupabaseAdminClient();
    const sb = sbAdmin || getSupabaseAnonClient();
    if (sb) {
      const runProductsQuery = async (client: typeof sb) => {
        let query = client.from('products').select('*');
        if (category && category !== 'All Products') {
          query = query.eq('category', category);
        }
        if (search) {
          const cleanSearch = sanitizePostgrestSearch(search);
          if (cleanSearch) {
            query = query.or(
              `name.ilike.%${cleanSearch}%,category.ilike.%${cleanSearch}%,description.ilike.%${cleanSearch}%`,
            );
          }
        }
        if (inStockOnly) {
          query = query.eq('in_stock', true);
        }
        if (flashOnly) {
          query = query.eq('is_flash_sale', true);
        }
        if (featuredOnly) {
          query = query.eq('featured', true);
        }
        if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) {
          query = query.gte('price_ngn', Math.round(minPrice));
        }
        if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice > 0) {
          query = query.lte('price_ngn', Math.round(maxPrice));
        }
        if (sort === 'price_asc') {
          query = query.order('price_ngn', { ascending: true });
        } else if (sort === 'price_desc') {
          query = query.order('price_ngn', { ascending: false });
        } else {
          query = query.order('id', { ascending: false });
        }
        return query;
      };

      let { data, error } = await runProductsQuery(sb);
      if (error && sb === sbAdmin && isSupabaseAuthError(error)) {
        markSupabaseAdminRejected(error);
        const anon = getSupabaseAnonClient();
        if (anon) {
          const retried = await runProductsQuery(anon);
          data = retried.data;
          error = retried.error;
        }
      }
      if (!error && Array.isArray(data)) {
        res.json({
          products: (data as SupabaseProductRow[]).map(serializeSupabaseProduct),
        });
        return;
      }
      console.error(
        'Supabase products query error, falling back to local DB:',
        formatSupabaseError(error),
      );
    }

    await ensureProductsSeeded();

    const conditions = [];
    if (category && category !== 'All Products') {
      conditions.push(eq(products.category, category));
    }
    if (search) {
      const pattern = `%${search}%`;
      conditions.push(
        or(
          ilike(products.name, pattern),
          ilike(products.category, pattern),
          ilike(products.description, pattern),
        ),
      );
    }
    if (inStockOnly) {
      conditions.push(eq(products.inStock, true));
    }
    if (flashOnly) {
      conditions.push(eq(products.isFlashSale, true));
    }
    if (featuredOnly) {
      conditions.push(eq(products.featured, true));
    }
    if (minPrice !== null && Number.isFinite(minPrice) && minPrice >= 0) {
      conditions.push(gte(products.priceNgn, Math.round(minPrice)));
    }
    if (maxPrice !== null && Number.isFinite(maxPrice) && maxPrice > 0) {
      conditions.push(lte(products.priceNgn, Math.round(maxPrice)));
    }

    const orderByClause =
      sort === 'price_asc'
        ? asc(products.priceNgn)
        : sort === 'price_desc'
          ? desc(products.priceNgn)
          : desc(products.id);

    const rows =
      conditions.length > 0
        ? await db
            .select()
            .from(products)
            .where(and(...conditions))
            .orderBy(orderByClause)
        : await db.select().from(products).orderBy(orderByClause);

    res.json({ products: rows.map(serializeProduct) });
  } catch (error) {
    console.error('Failed to fetch products:', error);
    res.status(500).json({ error: 'Unable to load products right now.' });
  }
});

app.get('/api/products/:idOrSlug', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const raw = (req.params['idOrSlug'] || '').trim();
    if (!raw) {
      res.status(400).json({ error: 'Product identifier is required.' });
      return;
    }

    const numericId = Number(raw);
    const isNumericId =
      Number.isInteger(numericId) && numericId > 0 && String(numericId) === raw;

    const sbAdmin = await resolveSupabaseAdminClient();
    const sb = sbAdmin || getSupabaseAnonClient();
    if (sb) {
      const fetchDetail = (client: typeof sb) =>
        isNumericId
          ? client.from('products').select('*').eq('id', numericId).maybeSingle()
          : client.from('products').select('*').eq('slug', raw).maybeSingle();
      let { data, error } = await fetchDetail(sb);
      if (error && sb === sbAdmin && isSupabaseAuthError(error)) {
        markSupabaseAdminRejected(error);
        const anon = getSupabaseAnonClient();
        if (anon) {
          const retried = await fetchDetail(anon);
          data = retried.data;
          error = retried.error;
        }
      }
      if (!error && data) {
        res.json({ product: serializeSupabaseProduct(data as SupabaseProductRow) });
        return;
      }
      if (!error && !data) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      console.error(
        'Supabase product detail error, falling back to local DB:',
        formatSupabaseError(error),
      );
    }

    await ensureProductsSeeded();
    const rows = isNumericId
      ? await db.select().from(products).where(eq(products.id, numericId)).limit(1)
      : await db.select().from(products).where(eq(products.slug, raw)).limit(1);

    const product = rows[0];
    if (!product) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }

    res.json({ product: serializeProduct(product) });
  } catch (error) {
    console.error('Failed to fetch product detail:', error);
    res.status(500).json({ error: 'Unable to load product details.' });
  }
});

const createOrderSchema = z.object({
  customerName: z.string().trim().min(2).max(120),
  customerEmail: z.string().trim().email().max(160).or(z.literal('')).default(''),
  customerPhone: z.string().trim().min(7).max(25),
  deliveryMethod: z.enum(['pickup', 'auchi_dispatch', 'interstate']),
  deliveryAddress: z.string().trim().max(300).default(''),
  giftNote: z.string().trim().max(400).default(''),
  paymentMethod: z.enum(['whatsapp_transfer', 'paystack']).default('whatsapp_transfer'),
  items: z
    .array(
      z.object({
        productId: z.number().int().positive(),
        quantity: z.number().int().min(1).max(50),
      }),
    )
    .min(1)
    .max(30),
});

app.post('/api/orders', ordersRateLimiter, async (req: Request, res: Response) => {
  const parsed = createOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please check your name, phone number, email address, delivery option, and cart items.',
    });
    return;
  }

  const input = parsed.data;
  if (input.paymentMethod === 'paystack' && !input.customerEmail.trim()) {
    res.status(400).json({
      error: 'Please enter a valid email address to pay online with Paystack.',
    });
    return;
  }
  if (input.deliveryMethod !== 'pickup' && input.deliveryAddress.trim().length < 5) {
    res.status(400).json({
      error: 'Please provide your delivery address for dispatch or interstate shipping.',
    });
    return;
  }

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    const sbRead = sbAdmin || getSupabaseAnonClient();

    // Compute authoritative totals strictly from the database
    const itemSummaries: Array<{
      productId: number;
      name: string;
      priceNgn: number;
      quantity: number;
      imageUrl: string;
    }> = [];
    let subtotalNgn = 0;
    let hasPerishableItem = false;
    let hasAuchiOnlyItem = false;

    for (const item of input.items) {
      let prod: {
        id: number;
        name: string;
        priceNgn: number;
        inStock: boolean;
        imageUrl: string;
        isPerishable: boolean;
        deliveryZone: 'auchi_only' | 'edo_state' | 'worldwide';
      } | null = null;

      if (sbRead) {
        let sbRes: {
          data: {
            id: number;
            name: string;
            price_ngn: number;
            in_stock: boolean;
            image_url: string;
            is_perishable?: boolean | null;
            delivery_zone?: string | null;
          } | null;
          error: { code?: string; message?: string } | null;
        } = await sbRead
          .from('products')
          .select('id,name,price_ngn,in_stock,image_url,is_perishable,delivery_zone')
          .eq('id', item.productId)
          .maybeSingle();

        if (sbRes.error && isMissingDeliveryZoneColumnError(sbRes.error)) {
          sbRes = await sbRead
            .from('products')
            .select('id,name,price_ngn,in_stock,image_url')
            .eq('id', item.productId)
            .maybeSingle();
        }

        if (!sbRes.error && sbRes.data) {
          prod = {
            id: sbRes.data.id,
            name: sbRes.data.name,
            priceNgn: sbRes.data.price_ngn,
            inStock: sbRes.data.in_stock,
            imageUrl: sbRes.data.image_url,
            isPerishable: Boolean(sbRes.data.is_perishable),
            deliveryZone: normalizeDeliveryZone(sbRes.data.delivery_zone),
          };
        }
      }

      if (!prod && !sbAdmin) {
        await ensureProductsSeeded();
        const [dbProd] = await db
          .select()
          .from(products)
          .where(eq(products.id, item.productId))
          .limit(1);
        if (dbProd) {
          prod = {
            id: dbProd.id,
            name: dbProd.name,
            priceNgn: dbProd.priceNgn,
            inStock: dbProd.inStock,
            imageUrl: dbProd.imageUrl,
            isPerishable: Boolean(dbProd.isPerishable),
            deliveryZone: normalizeDeliveryZone(dbProd.deliveryZone),
          };
        }
      }

      if (!prod) {
        res.status(400).json({ error: 'One of the items in your cart is no longer available.' });
        return;
      }
      if (!prod.inStock) {
        res.status(400).json({ error: `${prod.name} is currently out of stock.` });
        return;
      }

      if (prod.deliveryZone === 'auchi_only') {
        hasAuchiOnlyItem = true;
      }
      if (prod.isPerishable || prod.deliveryZone === 'edo_state' || prod.deliveryZone === 'auchi_only') {
        hasPerishableItem = true;
      }

      const lineTotal = prod.priceNgn * item.quantity;
      subtotalNgn += lineTotal;
      itemSummaries.push({
        productId: prod.id,
        name: prod.name,
        priceNgn: prod.priceNgn,
        quantity: item.quantity,
        imageUrl: prod.imageUrl,
      });
    }

    // Mirror the PostgreSQL delivery-zone trigger so customers get clear 400 feedback
    if (input.deliveryMethod === 'interstate') {
      if (hasAuchiOnlyItem) {
        res.status(400).json({
          error:
            'Some items in your cart are restricted to Auchi pickup or local Auchi dispatch only.',
        });
        return;
      }
      if (hasPerishableItem && !/\bedo\b/i.test(input.deliveryAddress)) {
        res.status(400).json({
          error: 'Perishable bakery items can only be delivered within Edo State.',
        });
        return;
      }
    }

    const deliveryFeeNgn = DELIVERY_FEES[input.deliveryMethod] ?? 1500;
    const totalNgn = subtotalNgn + deliveryFeeNgn;
    const trackingId = generateTrackingId();
    const isPaystack = input.paymentMethod === 'paystack';
    const paymentStatus = isPaystack ? 'Awaiting Payment' : 'Pending WhatsApp Confirmation';
    const paymentReference = isPaystack
      ? `${trackingId}-${crypto.randomBytes(4).toString('hex').toUpperCase()}`
      : '';

    if (sbAdmin) {
      const baseInsert = {
        tracking_id: trackingId,
        customer_name: input.customerName,
        customer_email: input.customerEmail,
        customer_phone: input.customerPhone,
        delivery_method: input.deliveryMethod,
        delivery_address: input.deliveryAddress,
        gift_note: input.giftNote,
        items_json: JSON.stringify(itemSummaries),
        subtotal_ngn: subtotalNgn,
        delivery_fee_ngn: deliveryFeeNgn,
        total_ngn: totalNgn,
        payment_method: input.paymentMethod,
        payment_status: paymentStatus,
        payment_reference: paymentReference,
        tracking_status: 'Pending',
      };

      let { data: created, error } = await sbAdmin
        .from('orders')
        .insert(baseInsert)
        .select('*')
        .single();

      // Compatibility fallback if the live Supabase orders table still has the older
      // CHECK (payment_method IN ('whatsapp_transfer')) constraint.
      const errCode = (error as { code?: string } | null)?.code;
      const errMsg = String(error?.message || '');
      if (
        error &&
        isPaystack &&
        (errCode === '23514' || errMsg.includes('orders_payment_method_check'))
      ) {
        const retry = await sbAdmin
          .from('orders')
          .insert({
            ...baseInsert,
            payment_method: 'whatsapp_transfer',
            payment_status: 'Awaiting Paystack Payment',
          })
          .select('*')
          .single();
        created = retry.data;
        error = retry.error;
      }

      if (error || !created) throw error || new Error('Order insert failed.');
      const serialized = serializeSupabaseOrder(created as SupabaseOrderRow);
      // Preserve logical paymentMethod for the checkout flow even on legacy constraint DBs.
      res.status(201).json({
        order: isPaystack ? { ...serialized, paymentMethod: 'paystack' } : serialized,
      });
      return;
    }

    const [created] = await db
      .insert(orders)
      .values({
        trackingId,
        customerName: input.customerName,
        customerEmail: input.customerEmail,
        customerPhone: input.customerPhone,
        deliveryMethod: input.deliveryMethod,
        deliveryAddress: input.deliveryAddress,
        giftNote: input.giftNote,
        itemsJson: JSON.stringify(itemSummaries),
        subtotalNgn,
        deliveryFeeNgn,
        totalNgn,
        paymentMethod: input.paymentMethod,
        paymentStatus,
        paymentReference,
        trackingStatus: 'Pending',
      })
      .returning();

    res.status(201).json({ order: serializeOrder(created!) });
  } catch (error) {
    const zoneViolation = getDeliveryZoneConstraintMessage(error);
    if (zoneViolation) {
      res.status(400).json({ error: zoneViolation });
      return;
    }
    console.error('Failed to create order:', error);
    res.status(500).json({ error: 'Could not place your order right now. Please try again.' });
  }
});

const initializePaystackSchema = z.object({
  trackingId: z.string().trim().min(4).max(32),
});

function buildSafeCallbackOrigin(req: Request): string | null {
  const configuredAppUrl = (process.env['APP_URL'] || '').trim().replace(/\/+$/, '');
  if (configuredAppUrl) {
    try {
      const u = new URL(configuredAppUrl);
      if (u.protocol === 'https:' || u.protocol === 'http:') {
        return u.origin;
      }
    } catch {
      // Fall through to request header check
    }
  }

  const rawProto = String(req.headers['x-forwarded-proto'] || req.protocol || 'https')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const proto = rawProto === 'http' ? 'http' : 'https';
  const rawHost = String(req.headers['x-forwarded-host'] || req.headers.host || '')
    .split(',')[0]
    .trim();

  if (!rawHost || !/^[a-zA-Z0-9.-]+(?::\d{1,5})?$/.test(rawHost)) {
    return null;
  }
  return `${proto}://${rawHost}`;
}

function isTrustedPaystackUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:') return false;
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'checkout.paystack.com' ||
      host.endsWith('.paystack.com') ||
      host === 'paystack.co' ||
      host.endsWith('.paystack.co')
    );
  } catch {
    return false;
  }
}

app.post('/api/orders/initialize-paystack', paystackRateLimiter, async (req: Request, res: Response) => {
  const parsed = initializePaystackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing or invalid order ID.' });
    return;
  }

  const secretKey = (
    process.env['PAYSTACK_SECRET_KEY'] ||
    process.env['PAYSTACK_SECRET'] ||
    ''
  )
    .trim()
    .replace(/^['"]|['"]$/g, '');

  if (!secretKey) {
    res.status(503).json({
      error: 'Online payment initialization is not configured on the server yet.',
    });
    return;
  }

  const cleanTrackingId = parsed.data.trackingId.toUpperCase();

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    let orderRecord: ReturnType<typeof serializeOrder> | null = null;

    if (sbAdmin) {
      const { data: sbOrder, error } = await sbAdmin
        .from('orders')
        .select('*')
        .eq('tracking_id', cleanTrackingId)
        .maybeSingle();
      if (!error && sbOrder) {
        orderRecord = serializeSupabaseOrder(sbOrder as SupabaseOrderRow);
      }
    }

    if (!orderRecord) {
      const [dbOrder] = await db
        .select()
        .from(orders)
        .where(eq(orders.trackingId, cleanTrackingId))
        .limit(1);
      if (dbOrder) {
        orderRecord = serializeOrder(dbOrder);
      }
    }

    if (!orderRecord) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (orderRecord.paymentStatus === 'Paid') {
      res.status(400).json({ error: 'This order has already been paid.' });
      return;
    }

    if (!orderRecord.paymentReference) {
      res.status(400).json({ error: 'This order does not have a Paystack reference.' });
      return;
    }

    if (!orderRecord.customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(orderRecord.customerEmail)) {
      res.status(400).json({ error: 'A valid customer email is required for Paystack checkout.' });
      return;
    }

    const origin = buildSafeCallbackOrigin(req);
    const callbackUrl = origin
      ? `${origin}/checkout?trackingId=${encodeURIComponent(orderRecord.trackingId)}&reference=${encodeURIComponent(orderRecord.paymentReference)}`
      : undefined;

    const initResp = await fetch('https://api.paystack.co/transaction/initialize', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        email: orderRecord.customerEmail.trim(),
        amount: Math.round(orderRecord.totalNgn * 100),
        currency: 'NGN',
        reference: orderRecord.paymentReference,
        ...(callbackUrl ? { callback_url: callbackUrl } : {}),
        metadata: {
          tracking_id: orderRecord.trackingId,
          customer_name: orderRecord.customerName,
          phone_number: orderRecord.customerPhone,
        },
      }),
    });

    const initJson = (await initResp.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: {
        authorization_url?: string;
        access_code?: string;
        reference?: string;
      };
    } | null;

    const authorizationUrl = initJson?.data?.authorization_url?.trim() || '';
    if (!initResp.ok || !initJson?.status || !authorizationUrl) {
      res.status(502).json({
        error:
          initJson?.message ||
          'Could not generate a Paystack payment page right now. Please try again.',
      });
      return;
    }

    if (!isTrustedPaystackUrl(authorizationUrl)) {
      res.status(502).json({
        error: 'Received an unexpected checkout URL from Paystack. Please try again.',
      });
      return;
    }

    res.json({
      authorizationUrl,
      reference: orderRecord.paymentReference,
      trackingId: orderRecord.trackingId,
    });
  } catch (error) {
    console.error('Paystack initialize failed:', error);
    res.status(500).json({ error: 'Unable to initialize hosted Paystack payment right now.' });
  }
});

app.post('/api/orders/bank-transfer', paystackRateLimiter, async (req: Request, res: Response) => {
  const parsed = initializePaystackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing or invalid order ID.' });
    return;
  }

  const secretKey = (
    process.env['PAYSTACK_SECRET_KEY'] ||
    process.env['PAYSTACK_SECRET'] ||
    ''
  )
    .trim()
    .replace(/^['"]|['"]$/g, '');

  if (!secretKey) {
    res.status(503).json({
      error: 'Online bank transfer is not configured on the server yet.',
    });
    return;
  }

  const cleanTrackingId = parsed.data.trackingId.toUpperCase();

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    let orderRecord: ReturnType<typeof serializeOrder> | null = null;

    if (sbAdmin) {
      const { data: sbOrder, error } = await sbAdmin
        .from('orders')
        .select('*')
        .eq('tracking_id', cleanTrackingId)
        .maybeSingle();
      if (!error && sbOrder) {
        orderRecord = serializeSupabaseOrder(sbOrder as SupabaseOrderRow);
      }
    }

    if (!orderRecord) {
      const [dbOrder] = await db
        .select()
        .from(orders)
        .where(eq(orders.trackingId, cleanTrackingId))
        .limit(1);
      if (dbOrder) {
        orderRecord = serializeOrder(dbOrder);
      }
    }

    if (!orderRecord) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (orderRecord.paymentStatus === 'Paid') {
      res.status(400).json({ error: 'This order has already been paid.' });
      return;
    }

    if (!orderRecord.paymentReference) {
      res.status(400).json({ error: 'This order does not have a Paystack reference.' });
      return;
    }

    if (!orderRecord.customerEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(orderRecord.customerEmail)) {
      res.status(400).json({ error: 'A valid customer email is required to generate a transfer account.' });
      return;
    }

    const expiresAtIso = new Date(Date.now() + 30 * 60 * 1000).toISOString();

    const chargeResp = await fetch('https://api.paystack.co/charge', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secretKey}`,
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        email: orderRecord.customerEmail.trim(),
        amount: Math.round(orderRecord.totalNgn * 100),
        currency: 'NGN',
        reference: orderRecord.paymentReference,
        bank_transfer: {
          account_expires_at: expiresAtIso,
        },
        metadata: {
          tracking_id: orderRecord.trackingId,
          customer_name: orderRecord.customerName,
          phone_number: orderRecord.customerPhone,
        },
      }),
    });

    const chargeJson = (await chargeResp.json().catch(() => null)) as {
      status?: boolean;
      message?: string;
      data?: {
        reference?: string;
        status?: string;
        display_text?: string;
        account_name?: string;
        account_number?: string;
        account_expires_at?: string;
        bank?: { name?: string };
      };
    } | null;

    const rawAccountNumber = String(chargeJson?.data?.account_number ?? '').trim();
    const accountNumber = rawAccountNumber.replace(/\D/g, '');
    const bankName = String(chargeJson?.data?.bank?.name ?? '').trim();
    const accountName =
      String(chargeJson?.data?.account_name ?? '').trim() || 'Paystack Virtual Account';
    const isTestAccount =
      secretKey.startsWith('sk_test_') || bankName.toLowerCase().includes('test');

    if (!chargeResp.ok || !chargeJson?.status || accountNumber.length !== 10 || !bankName) {
      res.status(502).json({
        error:
          chargeJson?.message ||
          chargeJson?.data?.display_text ||
          'Paystack could not generate a valid 10-digit bank transfer account right now. Please try Card/USSD or WhatsApp transfer.',
      });
      return;
    }

    res.json({
      accountNumber,
      accountName,
      bankName,
      isTestAccount,
      amountNgn: orderRecord.totalNgn,
      reference: chargeJson.data?.reference?.trim() || orderRecord.paymentReference,
      trackingId: orderRecord.trackingId,
      expiresAt: chargeJson.data?.account_expires_at || expiresAtIso,
      displayText:
        chargeJson.data?.display_text ||
        'Transfer the exact amount to the account below before it expires.',
    });
  } catch (error) {
    console.error('Paystack bank transfer charge failed:', error);
    res.status(500).json({ error: 'Unable to generate bank transfer account right now.' });
  }
});

const verifyPaystackSchema = z.object({
  trackingId: z.string().trim().min(4).max(32),
  reference: z.string().trim().min(4).max(120),
});

app.post('/api/orders/verify-paystack', paystackRateLimiter, async (req: Request, res: Response) => {
  const parsed = verifyPaystackSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Missing order ID or Paystack transaction reference.' });
    return;
  }

  const cleanTrackingId = parsed.data.trackingId.toUpperCase();
  const cleanRef = parsed.data.reference.trim();
  const secretKey = (
    process.env['PAYSTACK_SECRET_KEY'] ||
    process.env['PAYSTACK_SECRET'] ||
    ''
  )
    .trim()
    .replace(/^['"]|['"]$/g, '');

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    let orderRecord: ReturnType<typeof serializeOrder> | null = null;
    let usingSupabase = false;

    if (sbAdmin) {
      const { data: sbOrder, error } = await sbAdmin
        .from('orders')
        .select('*')
        .eq('tracking_id', cleanTrackingId)
        .maybeSingle();
      if (!error && sbOrder) {
        orderRecord = serializeSupabaseOrder(sbOrder as SupabaseOrderRow);
        usingSupabase = true;
      }
    }

    if (!orderRecord) {
      const [dbOrder] = await db
        .select()
        .from(orders)
        .where(eq(orders.trackingId, cleanTrackingId))
        .limit(1);
      if (dbOrder) {
        orderRecord = serializeOrder(dbOrder);
      }
    }

    if (!orderRecord) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }

    if (
      !orderRecord.paymentReference ||
      orderRecord.paymentReference !== cleanRef
    ) {
      res.status(400).json({ error: 'Transaction reference does not match this order.' });
      return;
    }

    if (orderRecord.paymentStatus === 'Paid') {
      res.json({ verified: true, pendingVerification: false, order: orderRecord });
      return;
    }

    let nextPaymentStatus = 'Pending Verification';
    let nextTrackingStatus = orderRecord.trackingStatus;
    let verified = false;
    let paymentChannel = '';
    let paidAt = '';

    if (secretKey) {
      const verifyResp = await fetch(
        `https://api.paystack.co/transaction/verify/${encodeURIComponent(cleanRef)}`,
        {
          headers: {
            Authorization: `Bearer ${secretKey}`,
            Accept: 'application/json',
          },
        },
      );
      const verifyJson = (await verifyResp.json().catch(() => null)) as {
        status?: boolean;
        message?: string;
        data?: {
          status?: string;
          amount?: number;
          currency?: string;
          reference?: string;
          channel?: string;
          paid_at?: string;
        };
      } | null;

      if (
        verifyResp.ok &&
        verifyJson?.status &&
        verifyJson.data?.status === 'success' &&
        verifyJson.data?.currency === 'NGN' &&
        verifyJson.data?.reference === cleanRef &&
        Number(verifyJson.data?.amount ?? 0) >= orderRecord.totalNgn * 100
      ) {
        verified = true;
        nextPaymentStatus = 'Paid';
        nextTrackingStatus = 'Confirmed';
        paymentChannel = String(verifyJson.data?.channel || '').trim();
        paidAt = String(verifyJson.data?.paid_at || '').trim();
      } else if (
        verifyResp.ok &&
        verifyJson?.status &&
        verifyJson.data?.reference === cleanRef &&
        ['pending', 'pending_bank_transfer', 'ongoing'].includes(
          String(verifyJson.data?.status || '').toLowerCase(),
        )
      ) {
        res.json({
          verified: false,
          awaitingTransfer: true,
          pendingVerification: true,
          order: orderRecord,
          message:
            'We have not detected your transfer yet. If you just sent it, please wait a few seconds and check again.',
        });
        return;
      } else {
        res.status(400).json({
          error:
            verifyJson?.message ||
            'Paystack could not confirm this transaction amount yet. Please contact support with your reference.',
        });
        return;
      }
    }

    if (usingSupabase && sbAdmin) {
      const { data: updated, error: updErr } = await sbAdmin
        .from('orders')
        .update({
          payment_status: nextPaymentStatus,
          payment_reference: cleanRef,
          tracking_status: nextTrackingStatus,
        })
        .eq('id', orderRecord.id)
        .select('*')
        .single();
      if (updErr || !updated) throw updErr || new Error('Order update failed.');
      res.json({
        verified,
        pendingVerification: !verified,
        paymentChannel,
        paidAt,
        order: serializeSupabaseOrder(updated as SupabaseOrderRow),
      });
      return;
    }

    const [updated] = await db
      .update(orders)
      .set({
        paymentStatus: nextPaymentStatus,
        paymentReference: cleanRef,
        trackingStatus: nextTrackingStatus,
      })
      .where(eq(orders.id, orderRecord.id))
      .returning();

    res.json({
      verified,
      pendingVerification: !verified,
      paymentChannel,
      paidAt,
      order: serializeOrder(updated!),
    });
  } catch (error) {
    console.error('Paystack verification failed:', error);
    res.status(500).json({ error: 'Unable to verify payment right now.' });
  }
});

// Signature-verified Paystack Webhook so paid orders confirm even if customer closes browser
app.post('/api/webhooks/paystack', async (req: Request, res: Response) => {
  const secretKey = (process.env['PAYSTACK_SECRET_KEY'] || '').trim();
  if (!secretKey) {
    res.status(503).json({ error: 'Paystack webhook secret is not configured.' });
    return;
  }

  const rawBody = (req as Request & { rawBody?: Buffer }).rawBody;
  const signature = req.header('x-paystack-signature');
  if (!rawBody || !verifyPaystackWebhookSignature(rawBody, signature, secretKey)) {
    res.status(401).json({ error: 'Invalid webhook signature.' });
    return;
  }

  try {
    const payload = req.body as {
      event?: string;
      data?: {
        reference?: string;
        status?: string;
        currency?: string;
        amount?: number;
      };
    };

    if (payload?.event !== 'charge.success') {
      res.json({ received: true, ignored: true });
      return;
    }

    const reference = String(payload.data?.reference || '').trim();
    const txStatus = String(payload.data?.status || '').toLowerCase();
    const currency = String(payload.data?.currency || '').toUpperCase();
    const amountKobo = Number(payload.data?.amount ?? 0);

    if (!reference || txStatus !== 'success' || currency !== 'NGN' || amountKobo <= 0) {
      res.json({ received: true, ignored: true });
      return;
    }

    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: existing, error: fetchErr } = await sbAdmin
        .from('orders')
        .select('id,total_ngn,payment_status')
        .eq('payment_reference', reference)
        .maybeSingle();
      if (fetchErr) throw fetchErr;
      if (!existing) {
        res.json({ received: true, unmatched: true });
        return;
      }
      if (existing.payment_status === 'Paid') {
        res.json({ received: true, alreadyPaid: true });
        return;
      }
      if (amountKobo < Number(existing.total_ngn || 0) * 100) {
        console.warn(`Paystack webhook amount mismatch for ref ${reference}`);
        res.status(400).json({ error: 'Payment amount mismatch.' });
        return;
      }
      const { error: updErr } = await sbAdmin
        .from('orders')
        .update({
          payment_status: 'Paid',
          tracking_status: 'Confirmed',
        })
        .eq('id', existing.id);
      if (updErr) throw updErr;
      res.json({ received: true, verified: true });
      return;
    }

    const [existingLocal] = await db
      .select()
      .from(orders)
      .where(eq(orders.paymentReference, reference))
      .limit(1);
    if (!existingLocal) {
      res.json({ received: true, unmatched: true });
      return;
    }
    if (existingLocal.paymentStatus === 'Paid') {
      res.json({ received: true, alreadyPaid: true });
      return;
    }
    if (amountKobo < existingLocal.totalNgn * 100) {
      console.warn(`Paystack webhook amount mismatch for ref ${reference}`);
      res.status(400).json({ error: 'Payment amount mismatch.' });
      return;
    }
    await db
      .update(orders)
      .set({
        paymentStatus: 'Paid',
        trackingStatus: 'Confirmed',
      })
      .where(eq(orders.id, existingLocal.id));

    res.json({ received: true, verified: true });
  } catch (error) {
    console.error('Paystack webhook processing error:', error);
    res.status(500).json({ error: 'Unable to process webhook.' });
  }
});

const trackOrderSchema = z.object({
  trackingId: z.string().trim().min(4).max(32),
  phone: z.string().trim().min(7).max(25),
});

app.post('/api/track-order', trackOrderRateLimiter, async (req: Request, res: Response) => {
  const parsed = trackOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Enter both your Order ID (e.g., HSN-1042) and phone number.' });
    return;
  }

  try {
    const cleanId = parsed.data.trackingId.toUpperCase();
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: order, error } = await sbAdmin
        .from('orders')
        .select('*')
        .eq('tracking_id', cleanId)
        .maybeSingle();
      if (error) throw error;
      if (!order) {
        res.status(404).json({
          error: 'No order found matching that Order ID and phone number.',
        });
        return;
      }
      const inputTail = normalizePhoneTail(parsed.data.phone);
      const storedTail = normalizePhoneTail(order.customer_phone || '');
      if (!inputTail || inputTail !== storedTail) {
        res.status(404).json({
          error: 'No order found matching that Order ID and phone number.',
        });
        return;
      }
      res.json({ order: serializeSupabaseOrder(order as SupabaseOrderRow) });
      return;
    }

    const [order] = await db
      .select()
      .from(orders)
      .where(eq(orders.trackingId, cleanId))
      .limit(1);

    if (!order) {
      res.status(404).json({
        error: 'No order found matching that Order ID and phone number.',
      });
      return;
    }

    const inputTail = normalizePhoneTail(parsed.data.phone);
    const storedTail = normalizePhoneTail(order.customerPhone);

    if (!inputTail || inputTail !== storedTail) {
      res.status(404).json({
        error: 'No order found matching that Order ID and phone number.',
      });
      return;
    }

    res.json({ order: serializeOrder(order) });
  } catch (error) {
    console.error('Track order failed:', error);
    res.status(500).json({ error: 'Unable to track your order right now.' });
  }
});

const cakeInquirySchema = z.object({
  customerName: z.string().trim().min(2).max(120),
  customerPhone: z.string().trim().min(7).max(25),
  customerEmail: z.string().trim().email().max(160).or(z.literal('')).default(''),
  size: z.string().trim().min(2).max(80),
  flavor: z.string().trim().min(2).max(100),
  tiers: z.number().int().min(1).max(5),
  inscription: z.string().trim().max(120).default(''),
  eventDate: z.string().trim().min(4).max(40),
  fulfillmentDate: z.string().trim().min(4).max(40),
  fulfillmentType: z.enum(['pickup', 'delivery']).default('pickup'),
  notes: z.string().trim().max(600).default(''),
});

app.post('/api/cake-inquiries', async (req: Request, res: Response) => {
  const parsed = cakeInquirySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please complete all required cake order fields.' });
    return;
  }

  try {
    const referenceCode = generateCakeRef();
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: created, error } = await sbAdmin
        .from('cake_inquiries')
        .insert({
          reference_code: referenceCode,
          customer_name: parsed.data.customerName,
          customer_phone: parsed.data.customerPhone,
          customer_email: parsed.data.customerEmail,
          size: parsed.data.size,
          flavor: parsed.data.flavor,
          tiers: parsed.data.tiers,
          inscription: parsed.data.inscription,
          event_date: parsed.data.eventDate,
          fulfillment_date: parsed.data.fulfillmentDate,
          fulfillment_type: parsed.data.fulfillmentType,
          notes: parsed.data.notes,
          status: 'New',
        })
        .select('*')
        .single();
      if (error || !created) throw error || new Error('Cake inquiry insert failed.');
      res.status(201).json({
        inquiry: serializeSupabaseCakeInquiry(created as SupabaseCakeInquiryRow),
      });
      return;
    }

    const [created] = await db
      .insert(cakeInquiries)
      .values({
        referenceCode,
        ...parsed.data,
        status: 'New',
      })
      .returning();

    res.status(201).json({
      inquiry: {
        ...created!,
        createdAt: created?.createdAt ? created.createdAt.toISOString() : null,
      },
    });
  } catch (error) {
    console.error('Failed to submit cake inquiry:', error);
    res.status(500).json({ error: 'Unable to submit your custom cake request right now.' });
  }
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(160),
  phone: z.string().trim().max(25).default(''),
  subject: z.string().trim().min(2).max(140).default('General Inquiry'),
  message: z.string().trim().min(5).max(1200),
});

app.post('/api/contact', async (req: Request, res: Response) => {
  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid name, email, and message.' });
    return;
  }

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: created, error } = await sbAdmin
        .from('contact_messages')
        .insert(parsed.data)
        .select('id')
        .single();
      if (error) throw error;
      res.status(201).json({ ok: true, id: created?.id });
      return;
    }
    const [created] = await db.insert(contactMessages).values(parsed.data).returning();
    res.status(201).json({ ok: true, id: created?.id });
  } catch (error) {
    console.error('Failed to save contact message:', error);
    res.status(500).json({ error: 'Unable to send your message right now.' });
  }
});

const newsletterSchema = z.object({
  email: z.string().trim().email().max(160),
});

app.post('/api/newsletter', async (req: Request, res: Response) => {
  const parsed = newsletterSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  try {
    const normalizedEmail = parsed.data.email.toLowerCase();
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { error } = await sbAdmin
        .from('newsletter_subscribers')
        .upsert({ email: normalizedEmail }, { onConflict: 'email', ignoreDuplicates: true });
      if (error) throw error;
      res.status(201).json({ ok: true });
      return;
    }
    await db
      .insert(newsletterSubscribers)
      .values({ email: normalizedEmail })
      .onConflictDoNothing();
    res.status(201).json({ ok: true });
  } catch (error) {
    console.error('Newsletter signup failed:', error);
    res.status(500).json({ error: 'Could not subscribe right now.' });
  }
});

// ---------- Live Support Chat (Supabase Realtime + Server Validation) ----------

const uuidParamSchema = z.string().uuid();

const createChatSessionSchema = z.object({
  customerName: z.string().trim().min(1, 'Please enter your name.').max(100),
  customerPhone: z.string().trim().max(32).optional().default(''),
  initialMessage: z.string().trim().max(2000).optional().default(''),
});

const chatMessageBodySchema = z.object({
  messageText: z.string().trim().min(1, 'Please write a message.').max(2000),
});

const updateChatSessionSchema = z.object({
  status: z.enum(['open', 'resolved']).optional(),
  clearUnread: z.boolean().optional(),
  isHumanTakeover: z.boolean().optional(),
});

const autoReplySchema = z.object({
  sessionId: z.string().uuid('Invalid chat session ID.'),
  messageText: z.string().trim().max(2000).optional(),
});

function isMissingAiChatColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = String(rec.code || '');
  const message = String(rec.message || '').toLowerCase();
  if (code !== '42703' && code !== 'PGRST204' && !message.includes('column')) return false;
  return message.includes('is_human_takeover') || message.includes('sender_type');
}

function serializeDrizzleChatSession(row: typeof chatSessions.$inferSelect) {
  return {
    id: row.id,
    customerName: row.customerName,
    customerPhone: row.customerPhone,
    status: row.status === 'resolved' ? ('resolved' as const) : ('open' as const),
    isHumanTakeover: Boolean(row.isHumanTakeover),
    lastMessage: row.lastMessage,
    unreadAdmin: row.unreadAdmin,
    updatedAt: row.updatedAt ? row.updatedAt.toISOString() : null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

function serializeDrizzleChatMessage(row: typeof chatMessages.$inferSelect) {
  const senderType =
    row.senderType === 'ai' || row.senderType === 'admin' || row.senderType === 'customer'
      ? row.senderType
      : row.senderRole === 'ai'
        ? ('ai' as const)
        : row.senderRole === 'admin'
          ? ('admin' as const)
          : ('customer' as const);
  return {
    id: row.id,
    sessionId: row.sessionId,
    senderRole: senderType === 'customer' ? ('customer' as const) : ('admin' as const),
    senderType,
    messageText: row.messageText,
    attachmentPath: row.attachmentPath || null,
    attachmentUrl: null as string | null,
    createdAt: row.createdAt ? row.createdAt.toISOString() : null,
  };
}

const CHAT_ATTACHMENTS_BUCKET = 'chat-attachments';
const CHAT_SIGNED_URL_TTL_SECONDS = 3600;

const chatAttachmentUploadSchema = z.object({
  fileName: z.string().trim().max(160).optional(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(32).max(4_000_000),
  caption: z.string().trim().max(500).optional(),
});

function matchesImageMagicBytes(
  buf: Buffer,
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp',
): boolean {
  if (buf.length < 12) return false;
  if (mimeType === 'image/jpeg') {
    return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buf[0] === 0x89 &&
      buf[1] === 0x50 &&
      buf[2] === 0x4e &&
      buf[3] === 0x47 &&
      buf[4] === 0x0d &&
      buf[5] === 0x0a &&
      buf[6] === 0x1a &&
      buf[7] === 0x0a
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}

function isValidSupabaseChatAttachmentPath(rawPath: string, sessionId: string): boolean {
  if (!rawPath || rawPath.includes('..') || rawPath.includes('\\')) return false;
  if (!rawPath.startsWith(`${sessionId}/`)) return false;
  return /^[0-9a-f-]{36}\/[a-zA-Z0-9._-]+$/i.test(rawPath);
}

function isMissingAttachmentColumnError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = String(rec.code || '');
  const message = String(rec.message || '').toLowerCase();
  if (code !== '42703' && code !== 'PGRST204' && !message.includes('column')) return false;
  return message.includes('attachment_path');
}

function isMissingBucketError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as { statusCode?: unknown; status?: unknown; message?: unknown };
  const message = String(rec.message || '').toLowerCase();
  return (
    message.includes('bucket not found') ||
    (message.includes('bucket') && message.includes('not exist')) ||
    String(rec.statusCode || '') === '404'
  );
}

async function hydrateChatMessagesWithAttachmentUrls<
  T extends { attachmentPath: string | null; attachmentUrl: string | null },
>(
  sbAdmin: Awaited<ReturnType<typeof resolveSupabaseAdminClient>>,
  sessionId: string,
  messages: T[],
  viewer: 'customer' | 'admin',
  customerToken?: string,
): Promise<T[]> {
  if (messages.length === 0) return messages;
  const storagePaths: string[] = [];
  for (const m of messages) {
    if (m.attachmentPath && !m.attachmentPath.startsWith('local:')) {
      if (isValidSupabaseChatAttachmentPath(m.attachmentPath, sessionId)) {
        storagePaths.push(m.attachmentPath);
      }
    }
  }

  const signedMap = new Map<string, string>();
  if (sbAdmin && storagePaths.length > 0) {
    const uniquePaths = Array.from(new Set(storagePaths));
    const { data, error } = await sbAdmin.storage
      .from(CHAT_ATTACHMENTS_BUCKET)
      .createSignedUrls(uniquePaths, CHAT_SIGNED_URL_TTL_SECONDS);
    if (!error && Array.isArray(data)) {
      for (const entry of data) {
        if (entry?.path && entry?.signedUrl) {
          signedMap.set(entry.path, entry.signedUrl);
        }
      }
    }
  }

  return messages.map((m) => {
    if (!m.attachmentPath) return m;
    if (m.attachmentPath.startsWith('local:')) {
      const mediaId = Number(m.attachmentPath.slice('local:'.length));
      if (Number.isInteger(mediaId) && mediaId > 0) {
        if (viewer === 'admin') {
          return {
            ...m,
            attachmentUrl: `/api/admin/chat/sessions/${encodeURIComponent(sessionId)}/attachments/${mediaId}`,
          };
        }
        const tokenQuery = customerToken ? `?token=${encodeURIComponent(customerToken)}` : '';
        return {
          ...m,
          attachmentUrl: `/api/chat/sessions/${encodeURIComponent(sessionId)}/attachments/${mediaId}${tokenQuery}`,
        };
      }
      return m;
    }
    const signedUrl = signedMap.get(m.attachmentPath) || null;
    return { ...m, attachmentUrl: signedUrl };
  });
}

function verifyCustomerChatRequestToken(req: Request, res: Response, sessionId: string): string | null {
  const token = (req.header('x-chat-token') || String(req.query['token'] || '')).trim();
  if (!verifyChatSessionToken(sessionId, token)) {
    res.status(401).json({
      error: 'Chat session expired. Please start a new chat.',
      code: 'CHAT_TOKEN_INVALID',
    });
    return null;
  }
  return token;
}

const activeAutoReplySessions = new Set<string>();

function isMissingChatTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = String(rec.code || '');
  const message = String(rec.message || '').toLowerCase();
  return (
    code === '42P01' ||
    code === 'PGRST205' ||
    message.includes('chat_sessions') ||
    message.includes('chat_messages')
  );
}

// ---------- Customer Feedback & Reviews ----------

const VALID_FEEDBACK_CATEGORIES = [
  'Bakery & Pastries',
  'Gifted Collections',
  'Delivery & Rider',
  'Website & Ordering',
] as const;

const createFeedbackSchema = z.object({
  customerName: z
    .string()
    .trim()
    .min(2, 'Please enter your name.')
    .max(80, 'Name must be 80 characters or fewer.'),
  contactInfo: z
    .string()
    .trim()
    .max(120, 'Contact info must be 120 characters or fewer.')
    .optional()
    .default(''),
  category: z.enum(VALID_FEEDBACK_CATEGORIES, {
    message: 'Please select a valid experience category.',
  }),
  rating: z
    .number()
    .int('Rating must be a whole number.')
    .min(1, 'Please select a rating from 1 to 5 stars.')
    .max(5, 'Please select a rating from 1 to 5 stars.'),
  comment: z
    .string()
    .trim()
    .min(5, 'Please share a brief comment (at least 5 characters).')
    .max(500, 'Feedback message must be 500 characters or fewer.'),
  website_url: z.string().optional().default(''),
});

const FEEDBACK_COOLDOWN_MS = 60_000;
const feedbackCooldownMap = new Map<string, number>();

function isMissingFeedbackTableError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const rec = error as { code?: unknown; message?: unknown };
  const code = String(rec.code || '');
  const message = String(rec.message || '').toLowerCase();
  return code === '42P01' || code === 'PGRST205' || message.includes('customer_feedback');
}

function getFeedbackCooldownSecondsForIp(ip: string): number {
  const now = Date.now();
  const last = feedbackCooldownMap.get(ip);
  if (!last) return 0;
  const remainingMs = FEEDBACK_COOLDOWN_MS - (now - last);
  if (remainingMs <= 0) {
    feedbackCooldownMap.delete(ip);
    return 0;
  }
  return Math.ceil(remainingMs / 1000);
}

function recordFeedbackCooldownForIp(ip: string): void {
  const now = Date.now();
  if (feedbackCooldownMap.size > 1000) {
    for (const [key, ts] of feedbackCooldownMap.entries()) {
      if (now - ts >= FEEDBACK_COOLDOWN_MS) {
        feedbackCooldownMap.delete(key);
      }
    }
  }
  feedbackCooldownMap.set(ip, now);
}

app.get('/api/feedback', async (_req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    const sbClient = sbAdmin ?? getSupabaseAnonClient();
    if (sbClient) {
      // Explicitly omit contact_info so private contact details are never exposed publicly
      const { data, error } = await sbClient
        .from('customer_feedback')
        .select('id, created_at, customer_name, category, rating, comment')
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) {
        if (isMissingFeedbackTableError(error)) {
          res.json({ feedback: [], setupRequired: true });
          return;
        }
        throw error;
      }
      res.json({
        feedback: ((data || []) as Omit<SupabaseCustomerFeedbackRow, 'contact_info'>[]).map(
          serializePublicFeedback,
        ),
        setupRequired: false,
      });
      return;
    }

    const rows = await db
      .select({
        id: customerFeedback.id,
        createdAt: customerFeedback.createdAt,
        customerName: customerFeedback.customerName,
        category: customerFeedback.category,
        rating: customerFeedback.rating,
        comment: customerFeedback.comment,
      })
      .from(customerFeedback)
      .orderBy(desc(customerFeedback.createdAt))
      .limit(100);

    res.json({
      feedback: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
        customerName: row.customerName,
        category: row.category,
        rating: row.rating,
        comment: row.comment,
      })),
      setupRequired: false,
    });
  } catch (error) {
    console.error('Public feedback fetch failed:', error);
    res.status(500).json({ error: 'Unable to load customer reviews right now.' });
  }
});

app.post('/api/feedback', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');

  // Silent honeypot rejection before validation or DB writes
  const rawHoneypot =
    req.body && typeof req.body === 'object' ? (req.body as Record<string, unknown>)['website_url'] : '';
  if (typeof rawHoneypot === 'string' && rawHoneypot.trim().length > 0) {
    res.status(200).json({ ok: true, silentlyIgnored: true });
    return;
  }

  const clientIp = String(req.ip || req.socket.remoteAddress || 'unknown').slice(0, 100);
  const waitSeconds = getFeedbackCooldownSecondsForIp(clientIp);
  if (waitSeconds > 0) {
    res.status(429).json({
      error: `Please wait ${waitSeconds} seconds before submitting another review.`,
      retryAfterSeconds: waitSeconds,
    });
    return;
  }

  const parsed = createFeedbackSchema.safeParse({
    ...req.body,
    rating: req.body && typeof req.body === 'object' ? Number((req.body as Record<string, unknown>)['rating']) : undefined,
  });
  if (!parsed.success) {
    res.status(400).json({
      error: parsed.error.issues[0]?.message || 'Please check your feedback details.',
    });
    return;
  }

  const { customerName, contactInfo, category, rating, comment } = parsed.data;

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    const sbClient = sbAdmin ?? getSupabaseAnonClient();
    if (sbClient) {
      const { data, error } = await sbClient
        .from('customer_feedback')
        .insert({
          customer_name: customerName,
          contact_info: contactInfo,
          category,
          rating,
          comment,
        })
        .select('id, created_at, customer_name, category, rating, comment')
        .single();
      if (error) {
        if (isMissingFeedbackTableError(error)) {
          res.status(409).json({
            error: 'Customer feedback table is not set up yet. Run the feedback SQL in Supabase.',
          });
          return;
        }
        throw error;
      }
      recordFeedbackCooldownForIp(clientIp);
      res.status(201).json({
        ok: true,
        feedback: serializePublicFeedback(data as Omit<SupabaseCustomerFeedbackRow, 'contact_info'>),
      });
      return;
    }

    const [created] = await db
      .insert(customerFeedback)
      .values({
        customerName,
        contactInfo,
        category,
        rating,
        comment,
      })
      .returning({
        id: customerFeedback.id,
        createdAt: customerFeedback.createdAt,
        customerName: customerFeedback.customerName,
        category: customerFeedback.category,
        rating: customerFeedback.rating,
        comment: customerFeedback.comment,
      });

    recordFeedbackCooldownForIp(clientIp);
    res.status(201).json({
      ok: true,
      feedback: created
        ? {
            id: created.id,
            createdAt: created.createdAt ? created.createdAt.toISOString() : null,
            customerName: created.customerName,
            category: created.category,
            rating: created.rating,
            comment: created.comment,
          }
        : null,
    });
  } catch (error) {
    console.error('Feedback submission failed:', error);
    res.status(500).json({ error: 'Unable to save your feedback right now. Please try again.' });
  }
});

app.post('/api/chat/sessions', chatCreateRateLimiter, async (req: Request, res: Response) => {
  const parsed = createChatSessionSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid chat details.' });
    return;
  }

  const { customerName, customerPhone, initialMessage } = parsed.data;
  if (containsSuspiciousLink(customerName) || containsSuspiciousLink(initialMessage)) {
    res.status(400).json({ error: CHAT_LINK_BLOCKED_MESSAGE });
    return;
  }
  const hasInitial = initialMessage.length > 0;
  const nowIso = new Date().toISOString();

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: sessionRow, error: sessError } = await sbAdmin
        .from('chat_sessions')
        .insert({
          customer_name: customerName,
          customer_phone: customerPhone,
          status: 'open',
          last_message: hasInitial ? initialMessage : 'Started a live chat',
          unread_admin: hasInitial ? 1 : 0,
          updated_at: nowIso,
        })
        .select('*')
        .single();
      if (sessError) {
        if (isMissingChatTableError(sessError)) {
          res.status(409).json({
            error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
          });
          return;
        }
        throw sessError;
      }

      const serializedSession = serializeSupabaseChatSession(sessionRow as SupabaseChatSessionRow);
      const createdMessages = [];

      if (hasInitial) {
        const { data: msgRow, error: msgError } = await sbAdmin
          .from('chat_messages')
          .insert({
            session_id: serializedSession.id,
            sender_role: 'customer',
            message_text: initialMessage,
          })
          .select('*')
          .single();
        if (msgError) throw msgError;
        createdMessages.push(serializeSupabaseChatMessage(msgRow as SupabaseChatMessageRow));
      }

      res.status(201).json({
        session: serializedSession,
        messages: createdMessages,
        sessionToken: signChatSessionToken(serializedSession.id),
      });
      return;
    }

    const nowDate = new Date();
    const [sessionRow] = await db
      .insert(chatSessions)
      .values({
        customerName,
        customerPhone,
        status: 'open',
        lastMessage: hasInitial ? initialMessage : 'Started a live chat',
        unreadAdmin: hasInitial ? 1 : 0,
        updatedAt: nowDate,
      })
      .returning();

    const createdMessages = [];
    if (hasInitial) {
      const [msgRow] = await db
        .insert(chatMessages)
        .values({
          sessionId: sessionRow!.id,
          senderRole: 'customer',
          senderType: 'customer',
          messageText: initialMessage,
        })
        .returning();
      createdMessages.push(serializeDrizzleChatMessage(msgRow!));
    }

    const serializedLocalSession = serializeDrizzleChatSession(sessionRow!);
    res.status(201).json({
      session: serializedLocalSession,
      messages: createdMessages,
      sessionToken: signChatSessionToken(serializedLocalSession.id),
    });
  } catch (error) {
    console.error('Create chat session failed:', error);
    res.status(500).json({ error: 'Unable to start live chat right now.' });
  }
});

app.get('/api/chat/sessions/:id', async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const idParsed = uuidParamSchema.safeParse(req.params['id']);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid chat session ID.' });
    return;
  }
  const sessionId = idParsed.data;
  const chatToken = verifyCustomerChatRequestToken(req, res, sessionId);
  if (!chatToken) return;

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: sessionRow, error: sessError } = await sbAdmin
        .from('chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();
      if (sessError) {
        if (isMissingChatTableError(sessError)) {
          res.status(409).json({
            error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
          });
          return;
        }
        throw sessError;
      }
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }
      const { data: msgRows, error: msgError } = await sbAdmin
        .from('chat_messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: true });
      if (msgError) throw msgError;

      const serializedMessages = await hydrateChatMessagesWithAttachmentUrls(
        sbAdmin,
        sessionId,
        ((msgRows || []) as SupabaseChatMessageRow[]).map(serializeSupabaseChatMessage),
        'customer',
        chatToken,
      );

      res.json({
        session: serializeSupabaseChatSession(sessionRow as SupabaseChatSessionRow),
        messages: serializedMessages,
      });
      return;
    }

    const [sessionRow] = await db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId));
    if (!sessionRow) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }
    const msgRows = await db
      .select()
      .from(chatMessages)
      .where(eq(chatMessages.sessionId, sessionId))
      .orderBy(asc(chatMessages.createdAt));

    const serializedMessages = await hydrateChatMessagesWithAttachmentUrls(
      null,
      sessionId,
      msgRows.map(serializeDrizzleChatMessage),
      'customer',
      chatToken,
    );

    res.json({
      session: serializeDrizzleChatSession(sessionRow),
      messages: serializedMessages,
    });
  } catch (error) {
    console.error('Fetch chat session failed:', error);
    res.status(500).json({ error: 'Unable to load chat conversation.' });
  }
});

app.post('/api/chat/sessions/:id/messages', chatMessageRateLimiter, async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params['id']);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid chat session ID.' });
    return;
  }
  const sessionId = idParsed.data;
  if (!verifyCustomerChatRequestToken(req, res, sessionId)) return;
  const parsed = chatMessageBodySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid message.' });
    return;
  }
  const { messageText } = parsed.data;
  if (containsSuspiciousLink(messageText)) {
    res.status(400).json({ error: CHAT_LINK_BLOCKED_MESSAGE });
    return;
  }
  const nowIso = new Date().toISOString();

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: sessionRow, error: sessError } = await sbAdmin
        .from('chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();
      if (sessError) {
        if (isMissingChatTableError(sessError)) {
          res.status(409).json({
            error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
          });
          return;
        }
        throw sessError;
      }
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }

      const { data: msgRow, error: msgError } = await sbAdmin
        .from('chat_messages')
        .insert({
          session_id: sessionId,
          sender_role: 'customer',
          message_text: messageText,
        })
        .select('*')
        .single();
      if (msgError) throw msgError;

      const nextUnread = Number((sessionRow as SupabaseChatSessionRow).unread_admin || 0) + 1;
      const { data: updatedSession, error: updError } = await sbAdmin
        .from('chat_sessions')
        .update({
          last_message: messageText,
          unread_admin: nextUnread,
          status: 'open',
          updated_at: nowIso,
        })
        .eq('id', sessionId)
        .select('*')
        .single();
      if (updError) throw updError;

      res.status(201).json({
        message: serializeSupabaseChatMessage(msgRow as SupabaseChatMessageRow),
        session: serializeSupabaseChatSession(updatedSession as SupabaseChatSessionRow),
      });
      return;
    }

    const [sessionRow] = await db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId));
    if (!sessionRow) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }

    const [msgRow] = await db
      .insert(chatMessages)
      .values({
        sessionId,
        senderRole: 'customer',
        senderType: 'customer',
        messageText,
      })
      .returning();

    const [updatedSession] = await db
      .update(chatSessions)
      .set({
        lastMessage: messageText,
        unreadAdmin: (sessionRow.unreadAdmin || 0) + 1,
        status: 'open',
        updatedAt: new Date(),
      })
      .where(eq(chatSessions.id, sessionId))
      .returning();

    res.status(201).json({
      message: serializeDrizzleChatMessage(msgRow!),
      session: serializeDrizzleChatSession(updatedSession!),
    });
  } catch (error) {
    console.error('Send customer chat message failed:', error);
    res.status(500).json({ error: 'Unable to send message right now.' });
  }
});

// Upload a private image (e.g. bank transfer receipt or custom cake photo) in live chat
app.post('/api/chat/sessions/:id/upload', chatUploadRateLimiter, async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params['id']);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid chat session ID.' });
    return;
  }
  const sessionId = idParsed.data;
  const chatToken = verifyCustomerChatRequestToken(req, res, sessionId);
  if (!chatToken) return;
  const parsed = chatAttachmentUploadSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({
      error: 'Please upload a valid JPG, PNG, or WebP image (max 2MB).',
    });
    return;
  }

  const rawBase64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    res.status(400).json({ error: 'Image must be smaller than 2MB.' });
    return;
  }
  if (!matchesImageMagicBytes(buffer, parsed.data.mimeType)) {
    res.status(400).json({ error: 'The selected file is not a valid JPG, PNG, or WebP image.' });
    return;
  }

  const caption = (parsed.data.caption || '').trim();
  if (containsSuspiciousLink(caption)) {
    res.status(400).json({ error: CHAT_LINK_BLOCKED_MESSAGE });
    return;
  }
  const displayText = caption || 'Payment receipt / photo uploaded';
  const summaryText = caption ? `Photo: ${caption}` : 'Sent a photo for review';
  const nowIso = new Date().toISOString();

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: sessionRow, error: sessError } = await sbAdmin
        .from('chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();
      if (sessError) {
        if (isMissingChatTableError(sessError)) {
          res.status(409).json({
            error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
          });
          return;
        }
        throw sessError;
      }
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }

      const ext =
        parsed.data.mimeType === 'image/png'
          ? 'png'
          : parsed.data.mimeType === 'image/webp'
            ? 'webp'
            : 'jpg';
      const storagePath = `${sessionId}/${Date.now()}-${crypto.randomBytes(6).toString('hex')}.${ext}`;

      const { error: uploadErr } = await sbAdmin.storage
        .from(CHAT_ATTACHMENTS_BUCKET)
        .upload(storagePath, buffer, {
          contentType: parsed.data.mimeType,
          cacheControl: '3600',
          upsert: false,
        });
      if (uploadErr) {
        if (isMissingBucketError(uploadErr)) {
          res.status(409).json({
            error:
              'Private receipt storage is not set up yet. Run the chat attachments SQL script in Supabase.',
          });
          return;
        }
        throw uploadErr;
      }

      const msgInsert: Record<string, unknown> = {
        session_id: sessionId,
        sender_role: 'customer',
        sender_type: 'customer',
        message_text: displayText,
        attachment_path: storagePath,
      };
      const { data: msgRow, error: msgError } = await sbAdmin
        .from('chat_messages')
        .insert(msgInsert)
        .select('*')
        .single();
      if (msgError) {
        // Clean up orphaned object if the DB column is missing or insert failed
        await sbAdmin.storage.from(CHAT_ATTACHMENTS_BUCKET).remove([storagePath]).catch(() => {});
        if (isMissingAttachmentColumnError(msgError)) {
          res.status(409).json({
            error:
              'Chat attachment column is missing. Run the chat attachments SQL script in Supabase.',
          });
          return;
        }
        throw msgError;
      }

      // Automatically turn on human takeover so an admin verifies the receipt
      const nextUnread = Number((sessionRow as SupabaseChatSessionRow).unread_admin || 0) + 1;
      const sessPatch: Record<string, unknown> = {
        last_message: summaryText,
        unread_admin: nextUnread,
        is_human_takeover: true,
        status: 'open',
        updated_at: nowIso,
      };
      let { data: updatedSession, error: updError } = await sbAdmin
        .from('chat_sessions')
        .update(sessPatch)
        .eq('id', sessionId)
        .select('*')
        .single();
      if (updError && isMissingAiChatColumnError(updError)) {
        delete sessPatch['is_human_takeover'];
        const retry = await sbAdmin
          .from('chat_sessions')
          .update(sessPatch)
          .eq('id', sessionId)
          .select('*')
          .single();
        updatedSession = retry.data;
        updError = retry.error;
      }
      if (updError) throw updError;

      const [hydratedMsg] = await hydrateChatMessagesWithAttachmentUrls(
        sbAdmin,
        sessionId,
        [serializeSupabaseChatMessage(msgRow as SupabaseChatMessageRow)],
        'customer',
      );

      res.status(201).json({
        message: hydratedMsg,
        session: {
          ...serializeSupabaseChatSession(updatedSession as SupabaseChatSessionRow),
          isHumanTakeover: true,
        },
      });
      return;
    }

    // Local DB fallback (non-Supabase dev mode only): kept private behind session-scoped routes
    const [sessionRow] = await db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId));
    if (!sessionRow) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }

    const [storedMedia] = await db
      .insert(mediaUploads)
      .values({
        mimeType: parsed.data.mimeType,
        dataBase64: rawBase64,
        uploadedByUid: `chat:${sessionId}`,
      })
      .returning({ id: mediaUploads.id });

    const localPath = `local:${storedMedia!.id}`;
    const [msgRow] = await db
      .insert(chatMessages)
      .values({
        sessionId,
        senderRole: 'customer',
        senderType: 'customer',
        messageText: displayText,
        attachmentPath: localPath,
      })
      .returning();

    const [updatedSession] = await db
      .update(chatSessions)
      .set({
        lastMessage: summaryText,
        unreadAdmin: (sessionRow.unreadAdmin || 0) + 1,
        isHumanTakeover: true,
        status: 'open',
        updatedAt: new Date(),
      })
      .where(eq(chatSessions.id, sessionId))
      .returning();

    const [hydratedMsg] = await hydrateChatMessagesWithAttachmentUrls(
      null,
      sessionId,
      [serializeDrizzleChatMessage(msgRow!)],
      'customer',
      chatToken,
    );

    res.status(201).json({
      message: hydratedMsg,
      session: serializeDrizzleChatSession(updatedSession!),
    });
  } catch (error) {
    console.error('Upload chat attachment failed:', error);
    res.status(500).json({ error: 'Unable to upload image right now. Please try again.' });
  }
});

// Serve local dev-mode private chat attachments strictly scoped to owning session ID
app.get('/api/chat/sessions/:id/attachments/:mediaId', async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params['id']);
  const mediaId = Number(req.params['mediaId']);
  if (!idParsed.success || !Number.isInteger(mediaId) || mediaId <= 0) {
    res.status(400).send('Invalid attachment request');
    return;
  }
  if (!verifyCustomerChatRequestToken(req, res, idParsed.data)) return;
  try {
    const [media] = await db
      .select()
      .from(mediaUploads)
      .where(eq(mediaUploads.id, mediaId))
      .limit(1);
    if (
      !media ||
      media.uploadedByUid !== `chat:${idParsed.data}` ||
      !ALLOWED_IMAGE_MIMES.has(media.mimeType)
    ) {
      res.status(404).send('Attachment not found');
      return;
    }
    const buf = Buffer.from(media.dataBase64, 'base64');
    res.setHeader('Content-Type', media.mimeType);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Cache-Control', 'private, max-age=300');
    res.send(buf);
  } catch {
    res.status(500).send('Unable to load attachment');
  }
});

app.get(
  '/api/admin/chat/sessions/:id/attachments/:mediaId',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const idParsed = uuidParamSchema.safeParse(req.params['id']);
    const mediaId = Number(req.params['mediaId']);
    if (!idParsed.success || !Number.isInteger(mediaId) || mediaId <= 0) {
      res.status(400).send('Invalid attachment request');
      return;
    }
    try {
      const [media] = await db
        .select()
        .from(mediaUploads)
        .where(eq(mediaUploads.id, mediaId))
        .limit(1);
      if (
        !media ||
        media.uploadedByUid !== `chat:${idParsed.data}` ||
        !ALLOWED_IMAGE_MIMES.has(media.mimeType)
      ) {
        res.status(404).send('Attachment not found');
        return;
      }
      const buf = Buffer.from(media.dataBase64, 'base64');
      res.setHeader('Content-Type', media.mimeType);
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('Cache-Control', 'private, max-age=300');
      res.send(buf);
    } catch {
      res.status(500).send('Unable to load attachment');
    }
  },
);

// Zero-cost human handoff endpoint triggered by the "Speak to Admin" quick button
app.post('/api/chat/sessions/:id/handoff', chatHandoffRateLimiter, async (req: Request, res: Response) => {
  const idParsed = uuidParamSchema.safeParse(req.params['id']);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid chat session ID.' });
    return;
  }
  const sessionId = idParsed.data;
  if (!verifyCustomerChatRequestToken(req, res, sessionId)) return;
  const nowIso = new Date().toISOString();
  const handoffNotice =
    'I have notified our support team in Auchi. A team member will join this chat shortly to assist you personally!';

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: sessionRow, error: sessError } = await sbAdmin
        .from('chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();
      if (sessError) {
        if (isMissingChatTableError(sessError)) {
          res.status(409).json({
            error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
          });
          return;
        }
        throw sessError;
      }
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }

      const insertPayload: Record<string, unknown> = {
        session_id: sessionId,
        sender_role: 'admin',
        sender_type: 'ai',
        message_text: handoffNotice,
      };
      let { data: msgRow, error: msgError } = await sbAdmin
        .from('chat_messages')
        .insert(insertPayload)
        .select('*')
        .single();
      if (msgError && isMissingAiChatColumnError(msgError)) {
        delete insertPayload['sender_type'];
        const retry = await sbAdmin
          .from('chat_messages')
          .insert(insertPayload)
          .select('*')
          .single();
        msgRow = retry.data;
        msgError = retry.error;
      }
      if (msgError) throw msgError;

      const nextUnread = Number((sessionRow as SupabaseChatSessionRow).unread_admin || 0) + 1;
      const updPayload: Record<string, unknown> = {
        is_human_takeover: true,
        status: 'open',
        last_message: 'Customer requested a human admin',
        unread_admin: nextUnread,
        updated_at: nowIso,
      };
      let { data: updatedSession, error: updError } = await sbAdmin
        .from('chat_sessions')
        .update(updPayload)
        .eq('id', sessionId)
        .select('*')
        .single();
      if (updError && isMissingAiChatColumnError(updError)) {
        delete updPayload['is_human_takeover'];
        const retry = await sbAdmin
          .from('chat_sessions')
          .update(updPayload)
          .eq('id', sessionId)
          .select('*')
          .single();
        updatedSession = retry.data;
        updError = retry.error;
      }
      if (updError) throw updError;

      res.status(201).json({
        message: serializeSupabaseChatMessage(msgRow as SupabaseChatMessageRow),
        session: {
          ...serializeSupabaseChatSession(updatedSession as SupabaseChatSessionRow),
          isHumanTakeover: true,
        },
      });
      return;
    }

    const [sessionRow] = await db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId));
    if (!sessionRow) {
      res.status(404).json({ error: 'Chat session not found.' });
      return;
    }

    const [msgRow] = await db
      .insert(chatMessages)
      .values({
        sessionId,
        senderRole: 'admin',
        senderType: 'ai',
        messageText: handoffNotice,
      })
      .returning();

    const [updatedSession] = await db
      .update(chatSessions)
      .set({
        isHumanTakeover: true,
        status: 'open',
        lastMessage: 'Customer requested a human admin',
        unreadAdmin: (sessionRow.unreadAdmin || 0) + 1,
        updatedAt: new Date(),
      })
      .where(eq(chatSessions.id, sessionId))
      .returning();

    res.status(201).json({
      message: serializeDrizzleChatMessage(msgRow!),
      session: serializeDrizzleChatSession(updatedSession!),
    });
  } catch (error) {
    console.error('Chat handoff failed:', error);
    res.status(500).json({ error: 'Unable to notify support team right now.' });
  }
});

// Server-side AI auto-reply powered by Gemini 3.5 Flash Lite + live product catalog
app.post('/api/chat/auto-reply', chatAiRateLimiter, async (req: Request, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const parsed = autoReplySchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid auto-reply request.' });
    return;
  }

  const { sessionId } = parsed.data;
  if (!verifyCustomerChatRequestToken(req, res, sessionId)) return;
  if (activeAutoReplySessions.has(sessionId)) {
    res.json({ skipped: true, reason: 'already_processing' });
    return;
  }

  const ai = getGeminiClient();
  if (!ai) {
    res.status(503).json({
      error: 'AI assistant is not configured yet. Our support team will reply shortly.',
    });
    return;
  }

  activeAutoReplySessions.add(sessionId);
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    const sbRead = sbAdmin || getSupabaseAnonClient();
    let sessionObj: ReturnType<typeof serializeSupabaseChatSession> | null = null;
    let historyMessages: Array<{ senderType: 'customer' | 'ai' | 'admin'; messageText: string }> = [];

    if (sbAdmin) {
      const { data: sessionRow, error: sessError } = await sbAdmin
        .from('chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();
      if (sessError) {
        if (isMissingChatTableError(sessError)) {
          res.status(409).json({
            error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
          });
          return;
        }
        throw sessError;
      }
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }
      sessionObj = serializeSupabaseChatSession(sessionRow as SupabaseChatSessionRow);

      if (sessionObj.isHumanTakeover) {
        res.json({ skipped: true, reason: 'human_takeover', session: sessionObj });
        return;
      }

      const { data: msgRows } = await sbAdmin
        .from('chat_messages')
        .select('*')
        .eq('session_id', sessionId)
        .order('created_at', { ascending: false })
        .limit(10);
      historyMessages = ((msgRows || []) as SupabaseChatMessageRow[])
        .reverse()
        .map((m) => {
          const serialized = serializeSupabaseChatMessage(m);
          return {
            senderType: serialized.senderType,
            messageText: serialized.messageText,
          };
        });
    } else {
      const [sessionRow] = await db
        .select()
        .from(chatSessions)
        .where(eq(chatSessions.id, sessionId));
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }
      sessionObj = serializeDrizzleChatSession(sessionRow);

      if (sessionObj.isHumanTakeover) {
        res.json({ skipped: true, reason: 'human_takeover', session: sessionObj });
        return;
      }

      const msgRows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.sessionId, sessionId))
        .orderBy(desc(chatMessages.createdAt))
        .limit(10);
      historyMessages = msgRows.reverse().map((m) => {
        const serialized = serializeDrizzleChatMessage(m);
        return {
          senderType: serialized.senderType,
          messageText: serialized.messageText,
        };
      });
    }

    // Fetch live active products so the AI answers with accurate prices & perishable rules
    let catalogLines: string[] = [];
    if (sbRead) {
      let prodRes: {
        data: Array<{
          name: string;
          category?: string | null;
          price_ngn: number;
          is_perishable?: boolean | null;
          delivery_zone?: string | null;
        }> | null;
        error: { code?: string; message?: string } | null;
      } = await sbRead
        .from('products')
        .select('name,category,price_ngn,is_perishable,delivery_zone')
        .eq('in_stock', true)
        .limit(60);

      if (prodRes.error && isMissingDeliveryZoneColumnError(prodRes.error)) {
        prodRes = await sbRead
          .from('products')
          .select('name,category,price_ngn')
          .eq('in_stock', true)
          .limit(60);
      }

      if (!prodRes.error && prodRes.data) {
        catalogLines = prodRes.data.map((p) => {
          const price = `₦${Number(p.price_ngn || 0).toLocaleString('en-NG')}`;
          const zoneLabel =
            p.delivery_zone === 'auchi_only'
              ? 'Auchi only (perishable)'
              : p.is_perishable || p.delivery_zone === 'edo_state'
                ? 'Edo State only (perishable)'
                : 'Nationwide & international shipping';
          return `- ${p.name} (${p.category || 'Store Item'}): ${price} — ${zoneLabel}`;
        });
      }
    }

    if (catalogLines.length === 0 && !sbAdmin) {
      await ensureProductsSeeded();
      const dbProds = await db
        .select()
        .from(products)
        .where(eq(products.inStock, true))
        .limit(60);
      catalogLines = dbProds.map((p) => {
        const price = `₦${Number(p.priceNgn || 0).toLocaleString('en-NG')}`;
        const zoneLabel =
          p.deliveryZone === 'auchi_only'
            ? 'Auchi only (perishable)'
            : p.isPerishable || p.deliveryZone === 'edo_state'
              ? 'Edo State only (perishable)'
              : 'Nationwide & international shipping';
        return `- ${p.name} (${p.category}): ${price} — ${zoneLabel}`;
      });
    }

    const latestCustomerMessage =
      (parsed.data.messageText || '').trim() ||
      [...historyMessages].reverse().find((m) => m.senderType === 'customer')?.messageText ||
      '';

    if (!latestCustomerMessage) {
      res.json({ skipped: true, reason: 'no_message', session: sessionObj });
      return;
    }

    const transcript = historyMessages
      .map((m) => {
        const roleLabel =
          m.senderType === 'customer'
            ? `Customer (${sessionObj!.customerName})`
            : m.senderType === 'admin'
              ? 'Support Team'
              : 'Hosanna Assistant';
        return `${roleLabel}: ${m.messageText}`;
      })
      .join('\n');

    const systemInstruction = [
      'You are Hosanna Assistant, a warm, polite customer support assistant for Hosanna Bakery & Gifted Collections, based at KM 132, Benin/Abuja Okene Expressway, Auchi, Edo State, Nigeria.',
      'Rules you must strictly follow:',
      '1. Clearly explain when relevant that fresh perishable bakery items (cakes, bread, pastries, small chops) are delivered strictly within Edo State (Auchi pickup, Auchi same-day dispatch, or Edo State addresses) to guarantee freshness, while gift hampers and non-perishable collections ship nationwide and internationally.',
      '2. Keep every answer concise: 2 to 4 short, friendly sentences.',
      '3. Rely strictly on the live in-stock product catalog below for product names, Naira prices, and delivery eligibility. Never invent prices or products.',
      '4. Set needs_human_takeover to true if the customer asks for a bespoke/custom cake design quote, a bulk or corporate discount, has a payment/transfer/refund issue, or explicitly asks to speak with a person/human/admin. In that case, politely let them know an admin will join the chat shortly.',
      '5. Otherwise set needs_human_takeover to false.',
      '6. To track an order, guide customers to the Track Order page using their HSN tracking ID.',
      '',
      'Live In-Stock Catalog:',
      catalogLines.length > 0 ? catalogLines.join('\n') : '(Catalog temporarily unavailable — invite the customer to browse the Shop page.)',
    ].join('\n');

    const promptInput = transcript
      ? `Recent conversation:\n${transcript}\n\nRespond to the customer's latest message: "${latestCustomerMessage}"`
      : `Customer (${sessionObj.customerName}) says: "${latestCustomerMessage}"`;

    const interaction = await ai.interactions.create({
      model: 'gemini-3.5-flash-lite',
      system_instruction: systemInstruction,
      input: promptInput,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: {
          type: 'object',
          properties: {
            reply: {
              type: 'string',
              description: 'Warm, concise 2-4 sentence reply to the customer.',
            },
            needs_human_takeover: {
              type: 'boolean',
              description:
                'True if customer needs a custom cake quote, bulk corporate discount, payment issue help, or asked for a human.',
            },
          },
          required: ['reply', 'needs_human_takeover'],
        },
      },
    });

    const rawText = (interaction.output_text || '').trim();
    if (!rawText) {
      res.status(502).json({ error: 'Assistant returned an empty reply.' });
      return;
    }

    let replyText = '';
    let needsHumanTakeover = false;
    try {
      const cleaned = rawText.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const json = JSON.parse(cleaned) as {
        reply?: unknown;
        needs_human_takeover?: unknown;
      };
      replyText = typeof json.reply === 'string' ? json.reply.trim() : '';
      needsHumanTakeover = Boolean(json.needs_human_takeover);
    } catch {
      replyText = rawText.slice(0, 1500);
    }

    if (!replyText) {
      res.status(502).json({ error: 'Assistant returned an empty reply.' });
      return;
    }

    const nowIso = new Date().toISOString();

    if (sbAdmin) {
      // Re-check takeover flag right before saving so we never talk over an admin who jumped in
      const { data: latestSess } = await sbAdmin
        .from('chat_sessions')
        .select('*')
        .eq('id', sessionId)
        .maybeSingle();
      if (latestSess && Boolean((latestSess as SupabaseChatSessionRow).is_human_takeover)) {
        res.json({
          skipped: true,
          reason: 'human_takeover',
          session: serializeSupabaseChatSession(latestSess as SupabaseChatSessionRow),
        });
        return;
      }

      const msgInsert: Record<string, unknown> = {
        session_id: sessionId,
        sender_role: 'admin',
        sender_type: 'ai',
        message_text: replyText,
      };
      let { data: msgRow, error: msgError } = await sbAdmin
        .from('chat_messages')
        .insert(msgInsert)
        .select('*')
        .single();
      if (msgError && isMissingAiChatColumnError(msgError)) {
        delete msgInsert['sender_type'];
        const retry = await sbAdmin
          .from('chat_messages')
          .insert(msgInsert)
          .select('*')
          .single();
        msgRow = retry.data;
        msgError = retry.error;
      }
      if (msgError) throw msgError;

      const sessUpdate: Record<string, unknown> = {
        last_message: replyText,
        updated_at: nowIso,
      };
      if (needsHumanTakeover) {
        sessUpdate['is_human_takeover'] = true;
        sessUpdate['unread_admin'] =
          Number(((latestSess || sessionObj) as SupabaseChatSessionRow).unread_admin || 0) + 1;
      }

      let { data: updatedSession, error: updError } = await sbAdmin
        .from('chat_sessions')
        .update(sessUpdate)
        .eq('id', sessionId)
        .select('*')
        .single();
      if (updError && isMissingAiChatColumnError(updError)) {
        delete sessUpdate['is_human_takeover'];
        const retry = await sbAdmin
          .from('chat_sessions')
          .update(sessUpdate)
          .eq('id', sessionId)
          .select('*')
          .single();
        updatedSession = retry.data;
        updError = retry.error;
      }
      if (updError) throw updError;

      const serializedMsg = serializeSupabaseChatMessage(msgRow as SupabaseChatMessageRow);
      res.status(201).json({
        skipped: false,
        needsHumanTakeover,
        message: { ...serializedMsg, senderType: 'ai' as const },
        session: {
          ...serializeSupabaseChatSession(updatedSession as SupabaseChatSessionRow),
          isHumanTakeover: needsHumanTakeover
            ? true
            : Boolean((updatedSession as SupabaseChatSessionRow).is_human_takeover),
        },
      });
      return;
    }

    const [latestLocal] = await db
      .select()
      .from(chatSessions)
      .where(eq(chatSessions.id, sessionId));
    if (latestLocal?.isHumanTakeover) {
      res.json({
        skipped: true,
        reason: 'human_takeover',
        session: serializeDrizzleChatSession(latestLocal),
      });
      return;
    }

    const [msgRow] = await db
      .insert(chatMessages)
      .values({
        sessionId,
        senderRole: 'admin',
        senderType: 'ai',
        messageText: replyText,
      })
      .returning();

    const [updatedSession] = await db
      .update(chatSessions)
      .set({
        lastMessage: replyText,
        updatedAt: new Date(),
        ...(needsHumanTakeover
          ? {
              isHumanTakeover: true,
              unreadAdmin: (latestLocal?.unreadAdmin || 0) + 1,
            }
          : {}),
      })
      .where(eq(chatSessions.id, sessionId))
      .returning();

    res.status(201).json({
      skipped: false,
      needsHumanTakeover,
      message: serializeDrizzleChatMessage(msgRow!),
      session: serializeDrizzleChatSession(updatedSession!),
    });
  } catch (error) {
    console.error('AI chat auto-reply failed:', error);
    const errText = error instanceof Error ? error.message : String(error);
    if (errText.includes('429') || errText.toLowerCase().includes('resource_exhausted')) {
      res.status(429).json({
        error: 'Assistant is busy right now. Our support team will reply shortly.',
      });
      return;
    }
    res.status(502).json({
      error: 'Unable to generate an instant reply right now. Our support team has your message.',
    });
  } finally {
    activeAutoReplySessions.delete(sessionId);
  }
});

// ---------- Protected Admin Endpoints (Supabase Auth) ----------

app.get('/api/admin/me', requireAdmin, (req: AuthRequest, res: Response) => {
  res.json({
    role: 'admin',
    id: req.adminUser?.id || '',
    email: req.adminUser?.email || '',
  });
});

app.get('/api/admin/overview', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      let ordRes: {
        data: Array<{
          payment_status: string;
          total_ngn: number;
          tracking_status: string;
          archived?: boolean | null;
        }> | null;
        error: { code?: string; message?: string } | null;
      } = await sbAdmin
        .from('orders')
        .select('payment_status,total_ngn,tracking_status,archived');

      // Fallback cleanly if the live Supabase orders table has not yet added the archived column
      if (
        ordRes.error &&
        (ordRes.error.code === '42703' ||
          ordRes.error.code === 'PGRST204' ||
          String(ordRes.error.message || '').includes('archived'))
      ) {
        ordRes = await sbAdmin
          .from('orders')
          .select('payment_status,total_ngn,tracking_status');
      }

      const [inqRes, prodRes] = await Promise.all([
        sbAdmin.from('cake_inquiries').select('status'),
        sbAdmin.from('products').select('in_stock'),
      ]);
      if (ordRes.error) throw ordRes.error;
      if (inqRes.error) throw inqRes.error;
      if (prodRes.error) throw prodRes.error;

      const rawOrders = ordRes.data || [];
      const activeOrders = rawOrders.filter((o) => !o.archived);
      const archivedOrdersCount = rawOrders.length - activeOrders.length;
      const allInquiries = inqRes.data || [];
      const allProducts = prodRes.data || [];

      const paidOrders = activeOrders.filter((o) => o.payment_status === 'Paid');
      const totalRevenueNgn = paidOrders.reduce((acc, o) => acc + (o.total_ngn || 0), 0);
      const pendingDeliveries = activeOrders.filter(
        (o) => o.tracking_status !== 'Delivered',
      ).length;
      const newCakeInquiriesCount = allInquiries.filter((i) => i.status === 'New').length;
      const inStockProducts = allProducts.filter((p) => p.in_stock).length;
      const outOfStockProducts = allProducts.filter((p) => !p.in_stock).length;

      res.json({
        overview: {
          totalRevenueNgn,
          paidOrdersCount: paidOrders.length,
          totalOrders: activeOrders.length,
          archivedOrdersCount,
          pendingDeliveries,
          cakeInquiriesCount: allInquiries.length,
          newCakeInquiriesCount,
          inStockProducts,
          outOfStockProducts,
        },
      });
      return;
    }

    await ensureProductsSeeded();
    const [allOrders, allInquiries, allProducts] = await Promise.all([
      db.select().from(orders),
      db.select().from(cakeInquiries),
      db.select().from(products),
    ]);

    const activeOrders = allOrders.filter((o) => !o.archived);
    const archivedOrdersCount = allOrders.length - activeOrders.length;
    const paidOrders = activeOrders.filter((o) => o.paymentStatus === 'Paid');
    const totalRevenueNgn = paidOrders.reduce((acc, o) => acc + o.totalNgn, 0);
    const pendingDeliveries = activeOrders.filter(
      (o) => o.trackingStatus !== 'Delivered',
    ).length;
    const newCakeInquiriesCount = allInquiries.filter((i) => i.status === 'New').length;
    const inStockProducts = allProducts.filter((p) => p.inStock).length;
    const outOfStockProducts = allProducts.filter((p) => !p.inStock).length;

    res.json({
      overview: {
        totalRevenueNgn,
        paidOrdersCount: paidOrders.length,
        totalOrders: activeOrders.length,
        archivedOrdersCount,
        pendingDeliveries,
        cakeInquiriesCount: allInquiries.length,
        newCakeInquiriesCount,
        inStockProducts,
        outOfStockProducts,
      },
    });
  } catch (error) {
    console.error('Admin overview failed:', error);
    res.status(500).json({ error: 'Unable to load sales overview.' });
  }
});

app.get('/api/admin/orders', requireAdmin, async (req: AuthRequest, res: Response) => {
  const archivedParam = String(req.query['archived'] || 'all').toLowerCase();
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data, error } = await sbAdmin
        .from('orders')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      let serialized = ((data || []) as SupabaseOrderRow[]).map(serializeSupabaseOrder);
      if (archivedParam === 'true') {
        serialized = serialized.filter((o) => o.archived);
      } else if (archivedParam === 'false') {
        serialized = serialized.filter((o) => !o.archived);
      }
      res.json({ orders: serialized });
      return;
    }
    const rows = await db.select().from(orders).orderBy(desc(orders.createdAt));
    let serialized = rows.map(serializeOrder);
    if (archivedParam === 'true') {
      serialized = serialized.filter((o) => o.archived);
    } else if (archivedParam === 'false') {
      serialized = serialized.filter((o) => !o.archived);
    }
    res.json({ orders: serialized });
  } catch (error) {
    console.error('Admin orders fetch failed:', error);
    res.status(500).json({ error: 'Unable to load orders.' });
  }
});

const updateOrderSchema = z.object({
  trackingStatus: z.enum(VALID_TRACKING_STATUSES).optional(),
  paymentStatus: z.enum(VALID_PAYMENT_STATUSES).optional(),
  archived: z.boolean().optional(),
});

app.patch('/api/admin/orders/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const orderId = Number(req.params['id']);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  const parsed = updateOrderSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid status value.' });
    return;
  }
  if (
    parsed.data.trackingStatus === undefined &&
    parsed.data.paymentStatus === undefined &&
    parsed.data.archived === undefined
  ) {
    res.status(400).json({ error: 'No order updates provided.' });
    return;
  }
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const patch: Record<string, unknown> = {};
      if (parsed.data.trackingStatus !== undefined) {
        patch['tracking_status'] = parsed.data.trackingStatus;
      }
      if (parsed.data.paymentStatus !== undefined) {
        patch['payment_status'] = parsed.data.paymentStatus;
      }
      if (parsed.data.archived !== undefined) {
        patch['archived'] = parsed.data.archived;
        patch['archived_at'] = parsed.data.archived ? new Date().toISOString() : null;
      }
      const { data: updated, error } = await sbAdmin
        .from('orders')
        .update(patch)
        .eq('id', orderId)
        .select('*')
        .maybeSingle();
      if (error) {
        const errCode = (error as { code?: string }).code;
        const errMsg = String(error.message || '');
        if (
          parsed.data.archived !== undefined &&
          (errCode === '42703' || errCode === 'PGRST204' || errMsg.includes('archived'))
        ) {
          res.status(409).json({
            error:
              'Add the archived column to your Supabase orders table first (run the ALTER TABLE SQL provided) to enable archiving.',
          });
          return;
        }
        throw error;
      }
      if (!updated) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      res.json({ order: serializeSupabaseOrder(updated as SupabaseOrderRow) });
      return;
    }

    const dbPatch: Partial<typeof orders.$inferInsert> = {};
    if (parsed.data.trackingStatus !== undefined) {
      dbPatch.trackingStatus = parsed.data.trackingStatus;
    }
    if (parsed.data.paymentStatus !== undefined) {
      dbPatch.paymentStatus = parsed.data.paymentStatus;
    }
    if (parsed.data.archived !== undefined) {
      dbPatch.archived = parsed.data.archived;
      dbPatch.archivedAt = parsed.data.archived ? new Date() : null;
    }

    const [updated] = await db
      .update(orders)
      .set(dbPatch)
      .where(eq(orders.id, orderId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ order: serializeOrder(updated) });
  } catch (error) {
    console.error('Admin order update failed:', error);
    res.status(500).json({ error: 'Unable to update order.' });
  }
});

app.delete('/api/admin/orders/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const orderId = Number(req.params['id']);
  if (!Number.isInteger(orderId) || orderId <= 0) {
    res.status(400).json({ error: 'Invalid order ID.' });
    return;
  }
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: deleted, error } = await sbAdmin
        .from('orders')
        .delete()
        .eq('id', orderId)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!deleted) {
        res.status(404).json({ error: 'Order not found.' });
        return;
      }
      res.json({ ok: true, id: deleted.id });
      return;
    }

    const [deleted] = await db
      .delete(orders)
      .where(eq(orders.id, orderId))
      .returning({ id: orders.id });
    if (!deleted) {
      res.status(404).json({ error: 'Order not found.' });
      return;
    }
    res.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error('Admin order delete failed:', error);
    res.status(500).json({ error: 'Unable to delete order.' });
  }
});

app.delete('/api/admin/orders', requireAdmin, async (req: AuthRequest, res: Response) => {
  const scope = String(req.query['scope'] || '').toLowerCase();
  if (scope !== 'all' && scope !== 'archived' && scope !== 'active') {
    res.status(400).json({ error: 'Specify scope=all, scope=archived, or scope=active.' });
    return;
  }
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      let query = sbAdmin.from('orders').delete();
      if (scope === 'all') {
        query = query.gt('id', 0);
      } else if (scope === 'archived') {
        query = query.eq('archived', true);
      } else {
        query = query.eq('archived', false);
      }
      const { data: deleted, error } = await query.select('id');
      if (error) {
        const errCode = (error as { code?: string }).code;
        const errMsg = String(error.message || '');
        if (
          scope !== 'all' &&
          (errCode === '42703' || errCode === 'PGRST204' || errMsg.includes('archived'))
        ) {
          res.status(409).json({
            error:
              'Add the archived column to your Supabase orders table first, or use Clear All Orders.',
          });
          return;
        }
        throw error;
      }
      res.json({ ok: true, scope, deletedCount: (deleted || []).length });
      return;
    }

    const deleted =
      scope === 'all'
        ? await db.delete(orders).returning({ id: orders.id })
        : scope === 'archived'
          ? await db.delete(orders).where(eq(orders.archived, true)).returning({ id: orders.id })
          : await db.delete(orders).where(eq(orders.archived, false)).returning({ id: orders.id });

    res.json({ ok: true, scope, deletedCount: deleted.length });
  } catch (error) {
    console.error('Admin bulk order delete failed:', error);
    res.status(500).json({ error: 'Unable to clear orders.' });
  }
});

app.get('/api/admin/cake-inquiries', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data, error } = await sbAdmin
        .from('cake_inquiries')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      res.json({
        inquiries: ((data || []) as SupabaseCakeInquiryRow[]).map(
          serializeSupabaseCakeInquiry,
        ),
      });
      return;
    }
    const rows = await db
      .select()
      .from(cakeInquiries)
      .orderBy(desc(cakeInquiries.createdAt));
    res.json({
      inquiries: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      })),
    });
  } catch (error) {
    console.error('Admin inquiries fetch failed:', error);
    res.status(500).json({ error: 'Unable to load cake requests.' });
  }
});

const updateInquirySchema = z.object({
  status: z.enum(VALID_INQUIRY_STATUSES),
});

app.patch(
  '/api/admin/cake-inquiries/:id',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const inquiryId = Number(req.params['id']);
    if (!Number.isInteger(inquiryId) || inquiryId <= 0) {
      res.status(400).json({ error: 'Invalid inquiry ID.' });
      return;
    }
    const parsed = updateInquirySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid inquiry status.' });
      return;
    }
    try {
      const sbAdmin = await resolveSupabaseAdminClient();
      if (sbAdmin) {
        const { data: updated, error } = await sbAdmin
          .from('cake_inquiries')
          .update({ status: parsed.data.status })
          .eq('id', inquiryId)
          .select('*')
          .maybeSingle();
        if (error) throw error;
        if (!updated) {
          res.status(404).json({ error: 'Inquiry not found.' });
          return;
        }
        res.json({
          inquiry: serializeSupabaseCakeInquiry(updated as SupabaseCakeInquiryRow),
        });
        return;
      }
      const [updated] = await db
        .update(cakeInquiries)
        .set({ status: parsed.data.status })
        .where(eq(cakeInquiries.id, inquiryId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Inquiry not found.' });
        return;
      }
      res.json({
        inquiry: {
          ...updated,
          createdAt: updated.createdAt ? updated.createdAt.toISOString() : null,
        },
      });
    } catch (error) {
      console.error('Admin inquiry update failed:', error);
      res.status(500).json({ error: 'Unable to update cake request.' });
    }
  },
);

app.get('/api/admin/messages', requireAdmin, async (_req: AuthRequest, res: Response) => {
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data, error } = await sbAdmin
        .from('contact_messages')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      res.json({
        messages: ((data || []) as SupabaseContactMessageRow[]).map(
          serializeSupabaseContactMessage,
        ),
      });
      return;
    }
    const rows = await db
      .select()
      .from(contactMessages)
      .orderBy(desc(contactMessages.createdAt));
    res.json({
      messages: rows.map((row) => ({
        ...row,
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
      })),
    });
  } catch (error) {
    console.error('Admin messages fetch failed:', error);
    res.status(500).json({ error: 'Unable to load contact messages.' });
  }
});

// ---------- Admin Live Support Chat Endpoints ----------

app.get('/api/admin/chat/sessions', requireAdmin, async (_req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data, error } = await sbAdmin
        .from('chat_sessions')
        .select('*')
        .order('updated_at', { ascending: false });
      if (error) {
        if (isMissingChatTableError(error)) {
          res.status(409).json({
            error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
          });
          return;
        }
        throw error;
      }
      res.json({
        sessions: ((data || []) as SupabaseChatSessionRow[]).map(serializeSupabaseChatSession),
      });
      return;
    }

    const rows = await db
      .select()
      .from(chatSessions)
      .orderBy(desc(chatSessions.updatedAt));
    res.json({
      sessions: rows.map(serializeDrizzleChatSession),
    });
  } catch (error) {
    console.error('Admin chat sessions fetch failed:', error);
    res.status(500).json({ error: 'Unable to load live support chats.' });
  }
});

app.get(
  '/api/admin/chat/sessions/:id/messages',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    const idParsed = uuidParamSchema.safeParse(req.params['id']);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid chat session ID.' });
      return;
    }
    const sessionId = idParsed.data;

    try {
      const sbAdmin = await resolveSupabaseAdminClient();
      if (sbAdmin) {
        const { data: sessionRow, error: sessError } = await sbAdmin
          .from('chat_sessions')
          .select('*')
          .eq('id', sessionId)
          .maybeSingle();
        if (sessError) {
          if (isMissingChatTableError(sessError)) {
            res.status(409).json({
              error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
            });
            return;
          }
          throw sessError;
        }
        if (!sessionRow) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }

        const { data: msgRows, error: msgError } = await sbAdmin
          .from('chat_messages')
          .select('*')
          .eq('session_id', sessionId)
          .order('created_at', { ascending: true });
        if (msgError) throw msgError;

        let finalSession = sessionRow as SupabaseChatSessionRow;
        if (Number(finalSession.unread_admin || 0) > 0) {
          const { data: cleared } = await sbAdmin
            .from('chat_sessions')
            .update({ unread_admin: 0 })
            .eq('id', sessionId)
            .select('*')
            .maybeSingle();
          if (cleared) finalSession = cleared as SupabaseChatSessionRow;
        }

        const hydratedMessages = await hydrateChatMessagesWithAttachmentUrls(
          sbAdmin,
          sessionId,
          ((msgRows || []) as SupabaseChatMessageRow[]).map(serializeSupabaseChatMessage),
          'admin',
        );

        res.json({
          session: serializeSupabaseChatSession(finalSession),
          messages: hydratedMessages,
        });
        return;
      }

      const [sessionRow] = await db
        .select()
        .from(chatSessions)
        .where(eq(chatSessions.id, sessionId));
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }
      const msgRows = await db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.sessionId, sessionId))
        .orderBy(asc(chatMessages.createdAt));

      let finalSession = sessionRow;
      if ((finalSession.unreadAdmin || 0) > 0) {
        const [cleared] = await db
          .update(chatSessions)
          .set({ unreadAdmin: 0 })
          .where(eq(chatSessions.id, sessionId))
          .returning();
        if (cleared) finalSession = cleared;
      }

      const hydratedMessages = await hydrateChatMessagesWithAttachmentUrls(
        null,
        sessionId,
        msgRows.map(serializeDrizzleChatMessage),
        'admin',
      );

      res.json({
        session: serializeDrizzleChatSession(finalSession),
        messages: hydratedMessages,
      });
    } catch (error) {
      console.error('Admin chat messages fetch failed:', error);
      res.status(500).json({ error: 'Unable to load conversation messages.' });
    }
  },
);

app.post(
  '/api/admin/chat/sessions/:id/reply',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const idParsed = uuidParamSchema.safeParse(req.params['id']);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid chat session ID.' });
      return;
    }
    const parsed = chatMessageBodySchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reply.' });
      return;
    }
    const sessionId = idParsed.data;
    const { messageText } = parsed.data;
    const nowIso = new Date().toISOString();

    try {
      const sbAdmin = await resolveSupabaseAdminClient();
      if (sbAdmin) {
        const { data: sessionRow, error: sessError } = await sbAdmin
          .from('chat_sessions')
          .select('id')
          .eq('id', sessionId)
          .maybeSingle();
        if (sessError) {
          if (isMissingChatTableError(sessError)) {
            res.status(409).json({
              error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
            });
            return;
          }
          throw sessError;
        }
        if (!sessionRow) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }

        const msgInsert: Record<string, unknown> = {
          session_id: sessionId,
          sender_role: 'admin',
          sender_type: 'admin',
          message_text: messageText,
        };
        let { data: msgRow, error: msgError } = await sbAdmin
          .from('chat_messages')
          .insert(msgInsert)
          .select('*')
          .single();
        if (msgError && isMissingAiChatColumnError(msgError)) {
          delete msgInsert['sender_type'];
          const retry = await sbAdmin
            .from('chat_messages')
            .insert(msgInsert)
            .select('*')
            .single();
          msgRow = retry.data;
          msgError = retry.error;
        }
        if (msgError) throw msgError;

        // Manual admin reply automatically activates human takeover so AI stays quiet
        const sessPatch: Record<string, unknown> = {
          last_message: messageText,
          unread_admin: 0,
          is_human_takeover: true,
          updated_at: nowIso,
        };
        let { data: updatedSession, error: updError } = await sbAdmin
          .from('chat_sessions')
          .update(sessPatch)
          .eq('id', sessionId)
          .select('*')
          .single();
        if (updError && isMissingAiChatColumnError(updError)) {
          delete sessPatch['is_human_takeover'];
          const retry = await sbAdmin
            .from('chat_sessions')
            .update(sessPatch)
            .eq('id', sessionId)
            .select('*')
            .single();
          updatedSession = retry.data;
          updError = retry.error;
        }
        if (updError) throw updError;

        res.status(201).json({
          message: serializeSupabaseChatMessage(msgRow as SupabaseChatMessageRow),
          session: {
            ...serializeSupabaseChatSession(updatedSession as SupabaseChatSessionRow),
            isHumanTakeover: true,
          },
        });
        return;
      }

      const [sessionRow] = await db
        .select({ id: chatSessions.id })
        .from(chatSessions)
        .where(eq(chatSessions.id, sessionId));
      if (!sessionRow) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }

      const [msgRow] = await db
        .insert(chatMessages)
        .values({
          sessionId,
          senderRole: 'admin',
          senderType: 'admin',
          messageText,
        })
        .returning();

      const [updatedSession] = await db
        .update(chatSessions)
        .set({
          lastMessage: messageText,
          unreadAdmin: 0,
          isHumanTakeover: true,
          updatedAt: new Date(),
        })
        .where(eq(chatSessions.id, sessionId))
        .returning();

      res.status(201).json({
        message: serializeDrizzleChatMessage(msgRow!),
        session: serializeDrizzleChatSession(updatedSession!),
      });
    } catch (error) {
      console.error('Admin chat reply failed:', error);
      res.status(500).json({ error: 'Unable to send reply right now.' });
    }
  },
);

app.patch(
  '/api/admin/chat/sessions/:id',
  requireAdmin,
  async (req: AuthRequest, res: Response) => {
    const idParsed = uuidParamSchema.safeParse(req.params['id']);
    if (!idParsed.success) {
      res.status(400).json({ error: 'Invalid chat session ID.' });
      return;
    }
    const parsed = updateChatSessionSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: 'Invalid chat update payload.' });
      return;
    }
    const sessionId = idParsed.data;
    const { status, clearUnread, isHumanTakeover } = parsed.data;
    if (status === undefined && clearUnread === undefined && isHumanTakeover === undefined) {
      res.status(400).json({ error: 'No chat updates provided.' });
      return;
    }

    try {
      const sbAdmin = await resolveSupabaseAdminClient();
      if (sbAdmin) {
        const patch: Record<string, unknown> = {};
        if (status !== undefined) patch['status'] = status;
        if (clearUnread) patch['unread_admin'] = 0;
        if (isHumanTakeover !== undefined) patch['is_human_takeover'] = isHumanTakeover;

        const { data: updated, error } = await sbAdmin
          .from('chat_sessions')
          .update(patch)
          .eq('id', sessionId)
          .select('*')
          .maybeSingle();
        if (error) {
          if (isMissingChatTableError(error)) {
            res.status(409).json({
              error: 'Live chat tables are not set up yet. Run the chat SQL setup in Supabase.',
            });
            return;
          }
          if (isMissingAiChatColumnError(error)) {
            res.status(409).json({
              error:
                'Run the AI live chat SQL migration in Supabase to enable Take Over / Resume AI.',
            });
            return;
          }
          throw error;
        }
        if (!updated) {
          res.status(404).json({ error: 'Chat session not found.' });
          return;
        }
        res.json({ session: serializeSupabaseChatSession(updated as SupabaseChatSessionRow) });
        return;
      }

      const dbPatch: Partial<typeof chatSessions.$inferInsert> = {};
      if (status !== undefined) dbPatch.status = status;
      if (clearUnread) dbPatch.unreadAdmin = 0;
      if (isHumanTakeover !== undefined) dbPatch.isHumanTakeover = isHumanTakeover;
      const [updated] = await db
        .update(chatSessions)
        .set(dbPatch)
        .where(eq(chatSessions.id, sessionId))
        .returning();
      if (!updated) {
        res.status(404).json({ error: 'Chat session not found.' });
        return;
      }
      res.json({
        session: serializeDrizzleChatSession(updated),
      });
    } catch (error) {
      console.error('Admin chat session update failed:', error);
      res.status(500).json({ error: 'Unable to update chat session.' });
    }
  },
);

// ---------- Admin Customer Feedback Endpoints ----------

app.get('/api/admin/feedback', requireAdmin, async (_req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data, error } = await sbAdmin
        .from('customer_feedback')
        .select('id, created_at, customer_name, contact_info, category, rating, comment')
        .order('created_at', { ascending: false });
      if (error) {
        if (isMissingFeedbackTableError(error)) {
          res.status(409).json({
            error: 'Customer feedback table is not set up yet. Run the feedback SQL in Supabase.',
          });
          return;
        }
        throw error;
      }
      res.json({
        feedback: ((data || []) as SupabaseCustomerFeedbackRow[]).map(serializeAdminFeedback),
      });
      return;
    }

    const rows = await db
      .select()
      .from(customerFeedback)
      .orderBy(desc(customerFeedback.createdAt));

    res.json({
      feedback: rows.map((row) => ({
        id: row.id,
        createdAt: row.createdAt ? row.createdAt.toISOString() : null,
        customerName: row.customerName,
        contactInfo: row.contactInfo || '',
        category: row.category,
        rating: row.rating,
        comment: row.comment,
      })),
    });
  } catch (error) {
    console.error('Admin feedback fetch failed:', error);
    res.status(500).json({ error: 'Unable to load customer feedback.' });
  }
});

app.delete('/api/admin/feedback/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  const idParsed = uuidParamSchema.safeParse(req.params['id']);
  if (!idParsed.success) {
    res.status(400).json({ error: 'Invalid feedback entry ID.' });
    return;
  }
  const feedbackId = idParsed.data;

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data, error } = await sbAdmin
        .from('customer_feedback')
        .delete()
        .eq('id', feedbackId)
        .select('id')
        .maybeSingle();
      if (error) {
        if (isMissingFeedbackTableError(error)) {
          res.status(409).json({
            error: 'Customer feedback table is not set up yet. Run the feedback SQL in Supabase.',
          });
          return;
        }
        throw error;
      }
      if (!data) {
        res.status(404).json({ error: 'Feedback entry not found.' });
        return;
      }
      res.json({ ok: true, deletedId: feedbackId });
      return;
    }

    const [deleted] = await db
      .delete(customerFeedback)
      .where(eq(customerFeedback.id, feedbackId))
      .returning({ id: customerFeedback.id });

    if (!deleted) {
      res.status(404).json({ error: 'Feedback entry not found.' });
      return;
    }
    res.json({ ok: true, deletedId: feedbackId });
  } catch (error) {
    console.error('Admin feedback delete failed:', error);
    res.status(500).json({ error: 'Unable to delete feedback entry.' });
  }
});

app.get('/api/admin/products', requireAdmin, async (_req: AuthRequest, res: Response) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data, error } = await sbAdmin
        .from('products')
        .select('*')
        .order('id', { ascending: false });
      if (error) throw error;
      res.json({ products: ((data || []) as SupabaseProductRow[]).map(serializeSupabaseProduct) });
      return;
    }
    await ensureProductsSeeded();
    const rows = await db.select().from(products).orderBy(desc(products.id));
    res.json({ products: rows.map(serializeProduct) });
  } catch (error) {
    console.error('Admin products fetch failed:', error);
    res.status(500).json({ error: 'Unable to load inventory.' });
  }
});

function isSafeImagePath(url: string): boolean {
  const trimmed = url.trim();
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

const productWriteSchema = z.object({
  name: z.string().trim().min(2, 'Product name must be at least 2 characters.').max(140),
  category: z.enum(VALID_CATEGORIES),
  description: z.string().trim().min(2, 'Description must be at least 2 characters.').max(1500),
  priceNgn: z.number().int('Price must be a whole Naira amount.').min(1, 'Selling price must be at least ₦1.').max(50_000_000),
  comparePriceNgn: z
    .number()
    .int('Compare price must be a whole Naira amount.')
    .min(1, 'Compare price must be at least ₦1 or left empty.')
    .max(50_000_000)
    .nullable()
    .optional(),
  imageUrl: z.string().trim().min(1, 'Product photo URL is required.').max(1000).refine(isSafeImagePath, {
    message: 'Image URL must be a valid https/http URL or uploaded asset path.',
  }),
  badge: z.string().trim().max(32).nullable().optional(),
  inStock: z.boolean().default(true),
  featured: z.boolean().default(false),
  isFlashSale: z.boolean().default(false),
  stockCount: z.number().int().min(0).max(10000).default(20),
  deliveryEstimate: z
    .string()
    .trim()
    .max(120)
    .default('Same-day Auchi dispatch | 1–3 days interstate'),
  isPerishable: z.boolean().default(false),
  deliveryZone: z.enum(['auchi_only', 'edo_state', 'worldwide']).default('worldwide'),
});

app.post('/api/admin/products', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = productWriteSchema.safeParse(req.body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Please check all product details before saving.';
    res.status(400).json({ error: firstMsg });
    return;
  }
  try {
    const d = parsed.data;
    const slug = slugify(d.name);
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const baseInsert: Record<string, unknown> = {
        slug,
        name: d.name,
        category: d.category,
        description: d.description,
        price_ngn: d.priceNgn,
        compare_price_ngn: d.comparePriceNgn ?? null,
        image_url: d.imageUrl,
        gallery_urls: JSON.stringify([d.imageUrl]),
        badge: d.badge || null,
        in_stock: d.inStock,
        featured: d.featured,
        is_flash_sale: d.isFlashSale,
        stock_count: d.stockCount,
        delivery_estimate: d.deliveryEstimate,
      };

      let { data: created, error } = await sbAdmin
        .from('products')
        .insert({
          ...baseInsert,
          is_perishable: d.isPerishable,
          delivery_zone: d.deliveryZone,
        })
        .select('*')
        .single();

      if (error && isMissingDeliveryZoneColumnError(error)) {
        const retry = await sbAdmin
          .from('products')
          .insert(baseInsert)
          .select('*')
          .single();
        created = retry.data;
        error = retry.error;
      }

      if (error || !created) throw error || new Error('Product create failed.');
      res.status(201).json({ product: serializeSupabaseProduct(created as SupabaseProductRow) });
      return;
    }

    const [created] = await db
      .insert(products)
      .values({
        slug,
        name: d.name,
        category: d.category,
        description: d.description,
        priceNgn: d.priceNgn,
        comparePriceNgn: d.comparePriceNgn ?? null,
        imageUrl: d.imageUrl,
        galleryUrls: JSON.stringify([d.imageUrl]),
        badge: d.badge || null,
        inStock: d.inStock,
        featured: d.featured,
        isFlashSale: d.isFlashSale,
        stockCount: d.stockCount,
        deliveryEstimate: d.deliveryEstimate,
        isPerishable: d.isPerishable,
        deliveryZone: d.deliveryZone,
      })
      .returning();

    res.status(201).json({ product: serializeProduct(created!) });
  } catch (error) {
    console.error('Admin product create failed:', error);
    res.status(500).json({ error: 'Unable to create product.' });
  }
});

app.patch('/api/admin/products/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const productId = Number(req.params['id']);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  const parsed = productWriteSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    const firstMsg = parsed.error.issues[0]?.message || 'Please check the updated product fields.';
    res.status(400).json({ error: firstMsg });
    return;
  }
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const d = parsed.data;
      const patch: Record<string, unknown> = {};
      if (d.name !== undefined) patch['name'] = d.name;
      if (d.category !== undefined) patch['category'] = d.category;
      if (d.description !== undefined) patch['description'] = d.description;
      if (d.priceNgn !== undefined) patch['price_ngn'] = d.priceNgn;
      if (d.comparePriceNgn !== undefined) patch['compare_price_ngn'] = d.comparePriceNgn;
      if (d.imageUrl !== undefined) {
        patch['image_url'] = d.imageUrl;
        patch['gallery_urls'] = JSON.stringify([d.imageUrl]);
      }
      if (d.badge !== undefined) patch['badge'] = d.badge || null;
      if (d.inStock !== undefined) patch['in_stock'] = d.inStock;
      if (d.featured !== undefined) patch['featured'] = d.featured;
      if (d.isFlashSale !== undefined) patch['is_flash_sale'] = d.isFlashSale;
      if (d.stockCount !== undefined) patch['stock_count'] = d.stockCount;
      if (d.deliveryEstimate !== undefined) patch['delivery_estimate'] = d.deliveryEstimate;
      if (d.isPerishable !== undefined) patch['is_perishable'] = d.isPerishable;
      if (d.deliveryZone !== undefined) patch['delivery_zone'] = d.deliveryZone;

      let { data: updated, error } = await sbAdmin
        .from('products')
        .update(patch)
        .eq('id', productId)
        .select('*')
        .maybeSingle();

      if (error && isMissingDeliveryZoneColumnError(error)) {
        delete patch['is_perishable'];
        delete patch['delivery_zone'];
        if (Object.keys(patch).length > 0) {
          const retry = await sbAdmin
            .from('products')
            .update(patch)
            .eq('id', productId)
            .select('*')
            .maybeSingle();
          updated = retry.data;
          error = retry.error;
        } else {
          res.status(409).json({
            error:
              'Run the delivery-zone SQL migration in Supabase before updating perishable or delivery-zone fields.',
          });
          return;
        }
      }

      if (error) throw error;
      if (!updated) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      res.json({ product: serializeSupabaseProduct(updated as SupabaseProductRow) });
      return;
    }

    const updatePayload: Record<string, unknown> = { ...parsed.data };
    if (parsed.data.imageUrl) {
      updatePayload['galleryUrls'] = JSON.stringify([parsed.data.imageUrl]);
    }
    const [updated] = await db
      .update(products)
      .set(updatePayload)
      .where(eq(products.id, productId))
      .returning();
    if (!updated) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ product: serializeProduct(updated) });
  } catch (error) {
    console.error('Admin product update failed:', error);
    res.status(500).json({ error: 'Unable to update product.' });
  }
});

app.delete('/api/admin/products/:id', requireAdmin, async (req: AuthRequest, res: Response) => {
  const productId = Number(req.params['id']);
  if (!Number.isInteger(productId) || productId <= 0) {
    res.status(400).json({ error: 'Invalid product ID.' });
    return;
  }
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const { data: deleted, error } = await sbAdmin
        .from('products')
        .delete()
        .eq('id', productId)
        .select('id')
        .maybeSingle();
      if (error) throw error;
      if (!deleted) {
        res.status(404).json({ error: 'Product not found.' });
        return;
      }
      res.json({ ok: true, id: deleted.id });
      return;
    }

    const [deleted] = await db
      .delete(products)
      .where(eq(products.id, productId))
      .returning();
    if (!deleted) {
      res.status(404).json({ error: 'Product not found.' });
      return;
    }
    res.json({ ok: true, id: deleted.id });
  } catch (error) {
    console.error('Admin product delete failed:', error);
    res.status(500).json({ error: 'Unable to delete product.' });
  }
});

const uploadImageSchema = z.object({
  fileName: z.string().trim().max(160).optional(),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  dataBase64: z.string().min(32).max(4_000_000),
});

app.post('/api/admin/upload-image', requireAdmin, async (req: AuthRequest, res: Response) => {
  const parsed = uploadImageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Please upload a valid JPG, PNG, or WebP image (max 2MB).' });
    return;
  }

  const rawBase64 = parsed.data.dataBase64.replace(/^data:[^;]+;base64,/, '');
  const buffer = Buffer.from(rawBase64, 'base64');
  if (buffer.length === 0 || buffer.length > MAX_UPLOAD_BYTES) {
    res.status(400).json({ error: 'Image must be smaller than 2MB.' });
    return;
  }

  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (sbAdmin) {
      const ext =
        parsed.data.mimeType === 'image/png'
          ? 'png'
          : parsed.data.mimeType === 'image/webp'
            ? 'webp'
            : 'jpg';
      const safeBase = (parsed.data.fileName || '')
        .replace(/\.[^.]+$/, '')
        .replace(/[^a-zA-Z0-9_-]+/g, '-')
        .replace(/^-+|-+$/g, '')
        .slice(0, 40) || 'product';
      const filename = `${safeBase}-${Date.now()}-${crypto.randomBytes(4).toString('hex')}.${ext}`;
      const { error: storageErr } = await sbAdmin.storage
        .from('product-images')
        .upload(filename, buffer, {
          contentType: parsed.data.mimeType,
          cacheControl: '31536000',
          upsert: false,
        });
      if (!storageErr) {
        const { data: publicData } = sbAdmin.storage
          .from('product-images')
          .getPublicUrl(filename);
        if (publicData?.publicUrl) {
          res.status(201).json({ url: publicData.publicUrl });
          return;
        }
      } else {
        console.warn(
          'Supabase Storage upload failed, falling back to media_uploads table:',
          formatSupabaseError(storageErr),
        );
      }
      const { data: inserted, error: dbErr } = await sbAdmin
        .from('media_uploads')
        .insert({
          mime_type: parsed.data.mimeType,
          data_base64: rawBase64,
          uploaded_by_uid: 'admin',
        })
        .select('id')
        .single();
      if (dbErr || !inserted) throw dbErr || new Error('Upload failed.');
      res.status(201).json({ url: `/api/media/${inserted.id}` });
      return;
    }

    const [inserted] = await db
      .insert(mediaUploads)
      .values({
        mimeType: parsed.data.mimeType,
        dataBase64: rawBase64,
        uploadedByUid: 'admin',
      })
      .returning({ id: mediaUploads.id });

    res.status(201).json({ url: `/api/media/${inserted!.id}` });
  } catch (error) {
    console.error('Image upload failed:', error);
    res.status(500).json({ error: 'Unable to upload image right now.' });
  }
});

// ---------- Vite / Static Serving ----------

async function startServer() {
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'API route not found.' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Hosanna Bakery & Gifted Collections running on http://0.0.0.0:${PORT}`);
  });
}

async function syncLegacyMediaToSupabaseStorage(): Promise<void> {
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (!sbAdmin) return;
    const { data: legacyRows, error } = await sbAdmin
      .from('products')
      .select('id,image_url,gallery_urls')
      .like('image_url', '/api/media/%');
    if (error || !Array.isArray(legacyRows) || legacyRows.length === 0) return;

    for (const row of legacyRows) {
      const match = /^\/api\/media\/(\d+)$/.exec(String(row.image_url || ''));
      if (!match) continue;
      const mediaId = Number(match[1]);
      if (!Number.isInteger(mediaId) || mediaId <= 0) continue;

      const mediaRows = await db
        .select()
        .from(mediaUploads)
        .where(eq(mediaUploads.id, mediaId))
        .limit(1);
      const localMedia = mediaRows[0];
      if (!localMedia || !ALLOWED_IMAGE_MIMES.has(localMedia.mimeType)) continue;

      const ext =
        localMedia.mimeType === 'image/png'
          ? 'png'
          : localMedia.mimeType === 'image/webp'
            ? 'webp'
            : 'jpg';
      const filename = `migrated-media-${mediaId}.${ext}`;
      const buffer = Buffer.from(localMedia.dataBase64, 'base64');

      const { error: uploadErr } = await sbAdmin.storage
        .from('product-images')
        .upload(filename, buffer, {
          contentType: localMedia.mimeType,
          upsert: true,
        });
      if (uploadErr) {
        console.warn(
          `Could not migrate media/${mediaId} to Supabase Storage:`,
          formatSupabaseError(uploadErr),
        );
        continue;
      }

      const { data: pubData } = sbAdmin.storage
        .from('product-images')
        .getPublicUrl(filename);
      if (!pubData?.publicUrl) continue;

      await sbAdmin
        .from('products')
        .update({
          image_url: pubData.publicUrl,
          gallery_urls: JSON.stringify([pubData.publicUrl]),
        })
        .eq('id', row.id);
    }
  } catch (err) {
    console.warn('Legacy media sync skipped:', formatSupabaseError(err));
  }
}

async function syncExpandedPastryCatalogToSupabase(): Promise<void> {
  try {
    const sbAdmin = await resolveSupabaseAdminClient();
    if (!sbAdmin) return;

    const NEW_SLUGS = [
      'golden-butter-croissants-box-4',
      'glazed-cinnamon-rolls-box-4',
      'nigerian-flaky-sausage-rolls-box-6',
      'red-velvet-cupcakes-box-6',
      'double-chocolate-muffins-box-4',
      'classic-vanilla-glazed-donuts-box-6',
      'crunchy-nigerian-chin-chin-jar',
      'classic-small-chops-party-platter',
      'executive-event-small-chops-box',
    ];

    const { data: existingRows, error: fetchErr } = await sbAdmin
      .from('products')
      .select('slug')
      .in('slug', NEW_SLUGS);
    if (fetchErr) return;

    const existingSet = new Set((existingRows || []).map((r: { slug: string }) => r.slug));
    const missingItems = STARTER_PRODUCTS.filter(
      (p) => NEW_SLUGS.includes(p.slug) && !existingSet.has(p.slug),
    );
    if (missingItems.length === 0) return;

    const FILE_TO_STORAGE: Record<string, string> = {
      '/src/assets/images/pastry_croissants_1798093095603.jpg': 'pastry-croissants.jpg',
      '/src/assets/images/pastry_cinnamon_rolls_1798093096315.jpg': 'pastry-cinnamon-rolls.jpg',
      '/src/assets/images/pastry_sausage_rolls_1798093095772.jpg': 'pastry-sausage-rolls.jpg',
      '/src/assets/images/pastry_red_velvet_cupcakes_1798093097300.jpg': 'pastry-red-velvet-cupcakes.jpg',
      '/src/assets/images/pastry_chocolate_muffins_1798093098623.jpg': 'pastry-chocolate-muffins.jpg',
      '/src/assets/images/pastry_glazed_donuts_1798093096985.jpg': 'pastry-glazed-donuts.jpg',
      '/src/assets/images/category_small_chops_platters_1798093761549.jpg': 'category-small-chops-platters.jpg',
    };

    const uploadedUrls: Record<string, string> = {};
    for (const [localPath, storageName] of Object.entries(FILE_TO_STORAGE)) {
      const fullPath = path.resolve(process.cwd(), localPath.replace(/^\//, ''));
      if (!fs.existsSync(fullPath)) continue;
      const buffer = fs.readFileSync(fullPath);
      const { error: upErr } = await sbAdmin.storage
        .from('product-images')
        .upload(storageName, buffer, { contentType: 'image/jpeg', upsert: true });
      if (!upErr) {
        const { data: pub } = sbAdmin.storage.from('product-images').getPublicUrl(storageName);
        uploadedUrls[localPath] = pub.publicUrl;
      }
    }

    for (const item of missingItems) {
      const imageUrl = uploadedUrls[item.imageUrl] || item.imageUrl;
      let gallery: string[] = [];
      try {
        gallery = (JSON.parse(item.galleryUrls) as string[]).map((u) => uploadedUrls[u] || u);
      } catch {
        gallery = [imageUrl];
      }
      await sbAdmin.from('products').insert({
        slug: item.slug,
        name: item.name,
        category: item.category,
        description: item.description,
        price_ngn: item.priceNgn,
        compare_price_ngn: item.comparePriceNgn,
        image_url: imageUrl,
        gallery_urls: JSON.stringify(gallery),
        badge: item.badge,
        in_stock: item.inStock,
        featured: item.featured,
        is_flash_sale: item.isFlashSale,
        stock_count: item.stockCount,
        delivery_estimate: item.deliveryEstimate,
      });
    }
    console.log(`Synced ${missingItems.length} new pastry products to Supabase.`);
  } catch (err) {
    console.warn('Expanded pastry sync skipped:', formatSupabaseError(err));
  }
}

export default app;

if (!process.env['VERCEL']) {
  startServer()
    .then(() => {
      void syncLegacyMediaToSupabaseStorage();
      void syncExpandedPastryCatalogToSupabase();
    })
    .catch((error) => {
      console.error('Server failed to start:', error);
      process.exit(1);
    });
}
