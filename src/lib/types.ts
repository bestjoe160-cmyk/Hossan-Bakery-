export type DeliveryZone = 'auchi_only' | 'edo_state' | 'worldwide';

export interface Product {
  id: number;
  slug: string;
  name: string;
  category: string;
  description: string;
  priceNgn: number;
  comparePriceNgn: number | null;
  imageUrl: string;
  galleryUrls: string[];
  badge: string | null;
  inStock: boolean;
  featured: boolean;
  isFlashSale: boolean;
  stockCount: number;
  deliveryEstimate: string;
  isPerishable?: boolean;
  deliveryZone?: DeliveryZone;
  createdAt?: string | null;
}

export interface CartItem {
  productId: number;
  slug: string;
  name: string;
  category: string;
  priceNgn: number;
  imageUrl: string;
  quantity: number;
  maxStock?: number;
  isPerishable?: boolean;
  deliveryZone?: DeliveryZone;
}

export interface OrderItemSummary {
  productId: number;
  name: string;
  priceNgn: number;
  quantity: number;
  imageUrl: string;
}

export interface OrderRecord {
  id: number;
  trackingId: string;
  customerName: string;
  customerEmail: string;
  customerPhone: string;
  deliveryMethod: string;
  deliveryAddress: string;
  giftNote: string;
  items: OrderItemSummary[];
  subtotalNgn: number;
  deliveryFeeNgn: number;
  totalNgn: number;
  paymentMethod: string;
  paymentStatus: string;
  paymentReference: string;
  trackingStatus: string;
  archived?: boolean;
  archivedAt?: string | null;
  createdAt?: string | null;
}

export interface CakeInquiryRecord {
  id: number;
  referenceCode: string;
  customerName: string;
  customerPhone: string;
  customerEmail: string;
  size: string;
  flavor: string;
  tiers: number;
  inscription: string;
  eventDate: string;
  fulfillmentDate: string;
  fulfillmentType: string;
  notes: string;
  status: string;
  createdAt?: string | null;
}

export interface ContactMessageRecord {
  id: number;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  createdAt?: string | null;
}

export interface AdminOverview {
  totalRevenueNgn: number;
  paidOrdersCount: number;
  totalOrders: number;
  archivedOrdersCount?: number;
  pendingDeliveries: number;
  cakeInquiriesCount: number;
  newCakeInquiriesCount: number;
  inStockProducts: number;
  outOfStockProducts: number;
}

export interface StorePublicConfig {
  whatsappNumber: string;
  storePhone: string;
  paystackPublicKey?: string;
  paystackServerVerifyConfigured?: boolean;
}

export type ChatSenderRole = 'customer' | 'admin';
export type ChatSenderType = 'customer' | 'ai' | 'admin';

export interface ChatSessionRecord {
  id: string;
  customerName: string;
  customerPhone: string;
  status: 'open' | 'resolved';
  isHumanTakeover?: boolean;
  lastMessage: string;
  unreadAdmin: number;
  updatedAt: string | null;
  createdAt: string | null;
}

export interface ChatMessageRecord {
  id: string;
  sessionId: string;
  senderRole: ChatSenderRole;
  senderType?: ChatSenderType;
  messageText: string;
  attachmentPath?: string | null;
  attachmentUrl?: string | null;
  createdAt: string | null;
}

export type FeedbackCategory =
  | 'Bakery & Pastries'
  | 'Gifted Collections'
  | 'Delivery & Rider'
  | 'Website & Ordering';

export interface PublicFeedbackRecord {
  id: string;
  createdAt: string | null;
  customerName: string;
  category: FeedbackCategory | string;
  rating: number;
  comment: string;
}

export interface AdminFeedbackRecord extends PublicFeedbackRecord {
  contactInfo: string;
}
