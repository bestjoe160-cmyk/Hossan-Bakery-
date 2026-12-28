import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uuid,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  role: text('role').notNull().default('staff'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const products = pgTable('products', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  category: text('category').notNull(),
  description: text('description').notNull(),
  priceNgn: integer('price_ngn').notNull(),
  comparePriceNgn: integer('compare_price_ngn'),
  imageUrl: text('image_url').notNull(),
  galleryUrls: text('gallery_urls').notNull().default('[]'),
  badge: text('badge'),
  inStock: boolean('in_stock').notNull().default(true),
  featured: boolean('featured').notNull().default(false),
  isFlashSale: boolean('is_flash_sale').notNull().default(false),
  stockCount: integer('stock_count').notNull().default(20),
  deliveryEstimate: text('delivery_estimate')
    .notNull()
    .default('Same-day Auchi dispatch | 1–3 days interstate'),
  isPerishable: boolean('is_perishable').notNull().default(false),
  deliveryZone: text('delivery_zone').notNull().default('worldwide'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const mediaUploads = pgTable('media_uploads', {
  id: serial('id').primaryKey(),
  mimeType: text('mime_type').notNull(),
  dataBase64: text('data_base64').notNull(),
  uploadedByUid: text('uploaded_by_uid').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const orders = pgTable('orders', {
  id: serial('id').primaryKey(),
  trackingId: text('tracking_id').notNull().unique(),
  customerName: text('customer_name').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  customerPhone: text('customer_phone').notNull(),
  deliveryMethod: text('delivery_method').notNull(),
  deliveryAddress: text('delivery_address').notNull().default(''),
  giftNote: text('gift_note').notNull().default(''),
  itemsJson: text('items_json').notNull(),
  subtotalNgn: integer('subtotal_ngn').notNull(),
  deliveryFeeNgn: integer('delivery_fee_ngn').notNull(),
  totalNgn: integer('total_ngn').notNull(),
  paymentMethod: text('payment_method').notNull(),
  paymentStatus: text('payment_status')
    .notNull()
    .default('Pending WhatsApp Confirmation'),
  paymentReference: text('payment_reference').notNull().default(''),
  trackingStatus: text('tracking_status').notNull().default('Pending'),
  archived: boolean('archived').notNull().default(false),
  archivedAt: timestamp('archived_at'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const cakeInquiries = pgTable('cake_inquiries', {
  id: serial('id').primaryKey(),
  referenceCode: text('reference_code').notNull().unique(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull(),
  customerEmail: text('customer_email').notNull().default(''),
  size: text('size').notNull(),
  flavor: text('flavor').notNull(),
  tiers: integer('tiers').notNull().default(1),
  inscription: text('inscription').notNull().default(''),
  eventDate: text('event_date').notNull(),
  fulfillmentDate: text('fulfillment_date').notNull(),
  fulfillmentType: text('fulfillment_type').notNull().default('pickup'),
  notes: text('notes').notNull().default(''),
  status: text('status').notNull().default('New'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const contactMessages = pgTable('contact_messages', {
  id: serial('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull(),
  phone: text('phone').notNull().default(''),
  subject: text('subject').notNull().default('General Inquiry'),
  message: text('message').notNull(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const newsletterSubscribers = pgTable('newsletter_subscribers', {
  id: serial('id').primaryKey(),
  email: text('email').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const adminCredentials = pgTable('admin_credentials', {
  id: serial('id').primaryKey(),
  keyName: text('key_name').notNull().unique(),
  passwordHash: text('password_hash').notNull(),
  updatedAt: timestamp('updated_at').defaultNow(),
});

export const chatSessions = pgTable('chat_sessions', {
  id: uuid('id').defaultRandom().primaryKey(),
  customerName: text('customer_name').notNull(),
  customerPhone: text('customer_phone').notNull().default(''),
  status: text('status').notNull().default('open'),
  isHumanTakeover: boolean('is_human_takeover').notNull().default(false),
  lastMessage: text('last_message').notNull().default(''),
  unreadAdmin: integer('unread_admin').notNull().default(0),
  updatedAt: timestamp('updated_at').defaultNow(),
  createdAt: timestamp('created_at').defaultNow(),
});

export const chatMessages = pgTable('chat_messages', {
  id: uuid('id').defaultRandom().primaryKey(),
  sessionId: uuid('session_id')
    .notNull()
    .references(() => chatSessions.id, { onDelete: 'cascade' }),
  senderRole: text('sender_role').notNull(),
  senderType: text('sender_type').notNull().default('customer'),
  messageText: text('message_text').notNull(),
  attachmentPath: text('attachment_path'),
  createdAt: timestamp('created_at').defaultNow(),
});

export const customerFeedback = pgTable('customer_feedback', {
  id: uuid('id').defaultRandom().primaryKey(),
  createdAt: timestamp('created_at').defaultNow(),
  customerName: text('customer_name').notNull(),
  contactInfo: text('contact_info').notNull().default(''),
  category: text('category').notNull(),
  rating: integer('rating').notNull(),
  comment: text('comment').notNull(),
});

export type ProductRow = typeof products.$inferSelect;
export type OrderRow = typeof orders.$inferSelect;
export type CakeInquiryRow = typeof cakeInquiries.$inferSelect;
export type ContactMessageRow = typeof contactMessages.$inferSelect;
export type ChatSessionRow = typeof chatSessions.$inferSelect;
export type ChatMessageRow = typeof chatMessages.$inferSelect;
export type CustomerFeedbackRow = typeof customerFeedback.$inferSelect;
