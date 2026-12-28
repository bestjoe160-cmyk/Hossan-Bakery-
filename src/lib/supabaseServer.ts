import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function cleanEnvValue(raw?: string): string {
  if (!raw) return '';
  let val = raw.trim();
  if (
    (val.startsWith('"') && val.endsWith('"')) ||
    (val.startsWith("'") && val.endsWith("'"))
  ) {
    val = val.slice(1, -1).trim();
  }
  return val;
}

function isPlaceholderValue(val: string): boolean {
  if (!val) return true;
  const upper = val.toUpperCase();
  return (
    upper.startsWith('MY_') ||
    upper.startsWith('YOUR_') ||
    upper.startsWith('<') ||
    upper === 'PLACEHOLDER'
  );
}

export function normalizeSupabaseUrl(raw?: string): string {
  const cleaned = cleanEnvValue(raw);
  if (!cleaned || isPlaceholderValue(cleaned)) return '';
  return cleaned
    .replace(/\/rest\/v1\/?$/i, '')
    .replace(/\/+$/, '');
}

function extractProjectRefFromUrl(url: string): string | null {
  try {
    const parsed = new URL(url);
    const match = parsed.hostname.match(/^([a-z0-9-]+)\.supabase\.co$/i);
    return match ? match[1]!.toLowerCase() : null;
  } catch {
    return null;
  }
}

function decodeJwtMetadata(token: string): { role?: string; ref?: string } | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  try {
    const padded = parts[1]!.replace(/-/g, '+').replace(/_/g, '/');
    const padLen = (4 - (padded.length % 4)) % 4;
    const json = Buffer.from(padded + '='.repeat(padLen), 'base64').toString('utf8');
    const parsed = JSON.parse(json) as { role?: unknown; ref?: unknown };
    return {
      role: typeof parsed.role === 'string' ? parsed.role : undefined,
      ref: typeof parsed.ref === 'string' ? parsed.ref.toLowerCase() : undefined,
    };
  } catch {
    return null;
  }
}

export function isValidSupabaseProjectUrl(url: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const host = parsed.hostname.toLowerCase();
    if (host === 'supabase.co' || host === 'www.supabase.co' || host === 'supabase.com') {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export function formatSupabaseError(error: unknown): string {
  if (!error) return 'unknown error';
  if (typeof error === 'string') {
    if (error.includes('<!DOCTYPE') || error.includes('<html')) {
      return 'Received non-JSON HTML response — check VITE_SUPABASE_URL';
    }
    return error.slice(0, 240);
  }
  if (error instanceof Error) return error.message.slice(0, 240);
  if (typeof error === 'object') {
    const rec = error as { code?: unknown; message?: unknown; status?: unknown };
    const code = rec.code ? `[${String(rec.code)}] ` : '';
    const status = rec.status ? `(HTTP ${String(rec.status)}) ` : '';
    let message =
      typeof rec.message === 'string' && rec.message.trim()
        ? rec.message.trim()
        : 'request failed';
    if (message.includes('<!DOCTYPE') || message.includes('<html') || message.length > 300) {
      message = 'Received non-JSON HTML response — verify VITE_SUPABASE_URL includes your project subdomain';
    }
    return `${status}${code}${message}`.replace(/\s+/g, ' ').trim();
  }
  return 'request failed';
}

export function isSupabaseAuthError(error: unknown): boolean {
  const text = formatSupabaseError(error).toLowerCase();
  return (
    text.includes('invalid api key') ||
    text.includes('jwt') ||
    text.includes('unauthorized') ||
    text.includes('forbidden') ||
    text.includes('http 401') ||
    text.includes('http 403') ||
    text.includes('pgrst301') ||
    text.includes('pgrst302')
  );
}

let cachedAnonClient: SupabaseClient | null | undefined;
let cachedAdminClient: SupabaseClient | null | undefined;
let adminProbePromise: Promise<SupabaseClient | null> | null = null;
let adminDisabledReason: string | null = null;

let invalidUrlWarned = false;

export function getSupabaseUrl(): string {
  const normalized = normalizeSupabaseUrl(
    process.env['SUPABASE_URL'] || process.env['VITE_SUPABASE_URL'],
  );
  if (!normalized) return '';
  if (!isValidSupabaseProjectUrl(normalized)) {
    if (!invalidUrlWarned) {
      invalidUrlWarned = true;
      console.warn(
        `Invalid VITE_SUPABASE_URL (${normalized}): missing your project subdomain (expected https://<project-ref>.supabase.co). Using built-in database until updated in Settings -> Secrets.`,
      );
    }
    return '';
  }
  return normalized;
}

export function getSupabaseAnonKey(): string {
  const key = cleanEnvValue(
    process.env['SUPABASE_ANON_KEY'] || process.env['VITE_SUPABASE_ANON_KEY'],
  );
  return isPlaceholderValue(key) ? '' : key;
}

export function getSupabaseServiceRoleKey(): string {
  const key = cleanEnvValue(process.env['SUPABASE_SERVICE_ROLE_KEY']);
  return isPlaceholderValue(key) ? '' : key;
}

export function getSupabaseAnonClient(): SupabaseClient | null {
  if (cachedAnonClient !== undefined) return cachedAnonClient;
  const url = getSupabaseUrl();
  const key = getSupabaseAnonKey();
  if (!url || !key) {
    cachedAnonClient = null;
    return null;
  }
  cachedAnonClient = createClient(url, key, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedAnonClient;
}

function buildRawAdminClient(): SupabaseClient | null {
  if (cachedAdminClient !== undefined) return cachedAdminClient;
  const url = getSupabaseUrl();
  const serviceKey = getSupabaseServiceRoleKey();
  if (!url || !serviceKey) {
    cachedAdminClient = null;
    adminDisabledReason = 'not_configured';
    return null;
  }

  // Validate key shape safely without ever logging the key value
  const isSecretPrefix = serviceKey.startsWith('sb_secret_');
  const jwtMeta = decodeJwtMetadata(serviceKey);
  if (!isSecretPrefix) {
    if (!jwtMeta) {
      adminDisabledReason = 'malformed_key';
      console.warn(
        'SUPABASE_SERVICE_ROLE_KEY does not look like a valid Supabase service_role or sb_secret_ key; falling back to anon read mode + local DB for writes.',
      );
      cachedAdminClient = null;
      return null;
    }
    if (jwtMeta.role && jwtMeta.role !== 'service_role') {
      adminDisabledReason = `wrong_role:${jwtMeta.role}`;
      console.warn(
        `SUPABASE_SERVICE_ROLE_KEY has role "${jwtMeta.role}" instead of "service_role"; falling back to anon read mode + local DB for writes.`,
      );
      cachedAdminClient = null;
      return null;
    }
    const urlRef = extractProjectRefFromUrl(url);
    if (urlRef && jwtMeta.ref && urlRef !== jwtMeta.ref) {
      adminDisabledReason = 'project_mismatch';
      console.warn(
        'SUPABASE_SERVICE_ROLE_KEY belongs to a different Supabase project than VITE_SUPABASE_URL; falling back to anon read mode + local DB for writes.',
      );
      cachedAdminClient = null;
      return null;
    }
  }

  cachedAdminClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  return cachedAdminClient;
}

export function markSupabaseAdminRejected(error: unknown): void {
  adminDisabledReason = formatSupabaseError(error);
  cachedAdminClient = null;
  console.warn(
    `Supabase service_role key rejected (${adminDisabledReason}); falling back to anon read mode + local DB for writes.`,
  );
}

export async function resolveSupabaseAdminClient(): Promise<SupabaseClient | null> {
  if (adminDisabledReason) return null;
  const raw = buildRawAdminClient();
  if (!raw) return null;
  if (!adminProbePromise) {
    adminProbePromise = (async () => {
      try {
        // Probe a protected table count so even a subtle RLS/key issue is caught early
        const { error } = await raw
          .from('products')
          .select('id', { count: 'exact', head: true });
        if (error) {
          markSupabaseAdminRejected(error);
          return null;
        }
        return raw;
      } catch (err) {
        markSupabaseAdminRejected(err);
        return null;
      }
    })();
  }
  return adminProbePromise;
}

export function getSupabaseAdminClient(): SupabaseClient | null {
  if (adminDisabledReason) return null;
  return buildRawAdminClient();
}

export function getSupabaseMode(): 'service_role' | 'anon' | 'disabled' {
  if (getSupabaseAdminClient()) return 'service_role';
  if (getSupabaseAnonClient()) return 'anon';
  return 'disabled';
}

export function getSupabaseAdminStatus(): {
  active: boolean;
  reason: string | null;
} {
  return {
    active: Boolean(getSupabaseAdminClient()),
    reason: adminDisabledReason,
  };
}

export interface SupabaseProductRow {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  price_ngn: number;
  compare_price_ngn: number | null;
  image_url: string;
  gallery_urls: string;
  badge: string | null;
  in_stock: boolean;
  featured: boolean;
  is_flash_sale: boolean;
  stock_count: number;
  delivery_estimate: string;
  is_perishable?: boolean | null;
  delivery_zone?: string | null;
  created_at: string | null;
}

export interface SupabaseOrderRow {
  id: number;
  tracking_id: string;
  customer_name: string;
  customer_email: string;
  customer_phone: string;
  delivery_method: string;
  delivery_address: string;
  gift_note: string;
  items_json: string;
  subtotal_ngn: number;
  delivery_fee_ngn: number;
  total_ngn: number;
  payment_method: string;
  payment_status: string;
  payment_reference: string;
  tracking_status: string;
  archived?: boolean | null;
  archived_at?: string | null;
  created_at: string | null;
}

export interface SupabaseCakeInquiryRow {
  id: number;
  reference_code: string;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  size: string;
  flavor: string;
  tiers: number;
  inscription: string;
  event_date: string;
  fulfillment_date: string;
  fulfillment_type: string;
  notes: string;
  status: string;
  created_at: string | null;
}

export interface SupabaseContactMessageRow {
  id: number;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  created_at: string | null;
}

export interface SupabaseChatSessionRow {
  id: string;
  customer_name: string;
  customer_phone: string;
  status: 'open' | 'resolved' | string;
  is_human_takeover?: boolean | null;
  last_message: string;
  unread_admin: number;
  updated_at: string | null;
  created_at: string | null;
}

export interface SupabaseChatMessageRow {
  id: string;
  session_id: string;
  sender_role: 'customer' | 'admin' | 'ai' | string;
  sender_type?: 'customer' | 'ai' | 'admin' | string | null;
  message_text: string;
  attachment_path?: string | null;
  created_at: string | null;
}

export interface SupabaseCustomerFeedbackRow {
  id: string;
  created_at: string | null;
  customer_name: string;
  contact_info?: string | null;
  category: string;
  rating: number;
  comment: string;
}

export function serializeSupabaseProduct(row: SupabaseProductRow) {
  let galleryUrls: string[] = [];
  try {
    const parsed = JSON.parse(row.gallery_urls || '[]');
    if (Array.isArray(parsed)) {
      galleryUrls = parsed.filter((u): u is string => typeof u === 'string');
    }
  } catch {
    galleryUrls = [];
  }
  if (row.image_url && !galleryUrls.includes(row.image_url)) {
    galleryUrls.unshift(row.image_url);
  }
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    category: row.category,
    description: row.description,
    priceNgn: row.price_ngn,
    comparePriceNgn: row.compare_price_ngn,
    imageUrl: row.image_url,
    galleryUrls,
    badge: row.badge,
    inStock: row.in_stock,
    featured: row.featured,
    isFlashSale: row.is_flash_sale,
    stockCount: row.stock_count,
    deliveryEstimate: row.delivery_estimate,
    isPerishable: Boolean(row.is_perishable),
    deliveryZone:
      row.delivery_zone === 'auchi_only' || row.delivery_zone === 'edo_state'
        ? row.delivery_zone
        : ('worldwide' as const),
    createdAt: row.created_at || null,
  };
}

export function serializeSupabaseOrder(row: SupabaseOrderRow) {
  let items: unknown[] = [];
  try {
    const parsed = JSON.parse(row.items_json || '[]');
    if (Array.isArray(parsed)) items = parsed;
  } catch {
    items = [];
  }
  return {
    id: row.id,
    trackingId: row.tracking_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerPhone: row.customer_phone,
    deliveryMethod: row.delivery_method,
    deliveryAddress: row.delivery_address,
    giftNote: row.gift_note,
    items,
    subtotalNgn: row.subtotal_ngn,
    deliveryFeeNgn: row.delivery_fee_ngn,
    totalNgn: row.total_ngn,
    paymentMethod: row.payment_method,
    paymentStatus: row.payment_status,
    paymentReference: row.payment_reference,
    trackingStatus: row.tracking_status,
    archived: Boolean(row.archived),
    archivedAt: row.archived_at || null,
    createdAt: row.created_at || null,
  };
}

export function serializeSupabaseCakeInquiry(row: SupabaseCakeInquiryRow) {
  return {
    id: row.id,
    referenceCode: row.reference_code,
    customerName: row.customer_name,
    customerPhone: row.customer_phone,
    customerEmail: row.customer_email,
    size: row.size,
    flavor: row.flavor,
    tiers: row.tiers,
    inscription: row.inscription,
    eventDate: row.event_date,
    fulfillmentDate: row.fulfillment_date,
    fulfillmentType: row.fulfillment_type,
    notes: row.notes,
    status: row.status,
    createdAt: row.created_at || null,
  };
}

export function serializeSupabaseContactMessage(row: SupabaseContactMessageRow) {
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    phone: row.phone,
    subject: row.subject,
    message: row.message,
    createdAt: row.created_at || null,
  };
}

export function serializeSupabaseChatSession(row: SupabaseChatSessionRow) {
  return {
    id: row.id,
    customerName: row.customer_name,
    customerPhone: row.customer_phone || '',
    status: row.status === 'resolved' ? ('resolved' as const) : ('open' as const),
    isHumanTakeover: Boolean(row.is_human_takeover),
    lastMessage: row.last_message || '',
    unreadAdmin: Number(row.unread_admin || 0),
    updatedAt: row.updated_at || null,
    createdAt: row.created_at || null,
  };
}

export function serializeSupabaseChatMessage(row: SupabaseChatMessageRow) {
  const senderType =
    row.sender_type === 'ai' || row.sender_type === 'admin' || row.sender_type === 'customer'
      ? row.sender_type
      : row.sender_role === 'ai'
        ? ('ai' as const)
        : row.sender_role === 'admin'
          ? ('admin' as const)
          : ('customer' as const);
  return {
    id: row.id,
    sessionId: row.session_id,
    senderRole: senderType === 'customer' ? ('customer' as const) : ('admin' as const),
    senderType,
    messageText: row.message_text || '',
    attachmentPath: row.attachment_path || null,
    attachmentUrl: null as string | null,
    createdAt: row.created_at || null,
  };
}

export function serializePublicFeedback(row: Omit<SupabaseCustomerFeedbackRow, 'contact_info'>) {
  return {
    id: row.id,
    createdAt: row.created_at || null,
    customerName: row.customer_name || 'Verified Customer',
    category: row.category || 'Bakery & Pastries',
    rating: Math.max(1, Math.min(5, Math.round(Number(row.rating) || 5))),
    comment: row.comment || '',
  };
}

export function serializeAdminFeedback(row: SupabaseCustomerFeedbackRow) {
  return {
    ...serializePublicFeedback(row),
    contactInfo: row.contact_info || '',
  };
}
