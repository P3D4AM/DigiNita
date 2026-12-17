export interface Category {
  id: string;
  title: string;
  slug: string;
  icon?: string | null;
  image?: string | null;
  parentId?: string | null;
  productCount?: number;
}

export interface ProductColor {
  name: string;
  hex: string;
}

export interface ProductSpec {
  key: string;
  value: string;
}

export interface Product {
  id: string;
  title: string;
  titleEn?: string | null;
  brand: string;
  description: string;
  price: number;
  discount: number;
  finalPrice: number;
  rating: number;
  reviewCount: number;
  stock: number;
  sold: number;
  viewed: number;
  images: string[];
  colors: ProductColor[];
  specs: ProductSpec[];
  isAmazing: boolean;
  freeShipping: boolean;
  categoryId: string;
  category?: Category;
  /* ===== فروشندگان و زمان ارسال ===== */
  sellerId?: string | null;
  sellerName?: string | null;
  sellerIsMarketplace?: boolean;
  sellerActive?: boolean;
  preparationDays?: number;
  /* ===== محتوای غنی و سئو ===== */
  keyFeatures?: string[];
  warranty?: string | null;
  returnPolicy?: string | null;
  metaTitle?: string | null;
  metaDescription?: string | null;
  videoUrl?: string | null;
}

export interface CommentItem {
  id: string;
  rating: number;
  title: string;
  body: string;
  positives: string[];
  negatives: string[];
  recommends: boolean;
  likes: number;
  createdAt: string;
  images?: string[];
  verifiedPurchase?: boolean;
  user: { name: string };
}

export interface QuestionItem {
  id: string;
  body: string;
  answer: string | null;
  answeredAt: string | null;
  likes: number;
  createdAt: string;
  user: { name: string };
}

export interface AppliedCoupon {
  code: string;
  title: string;
  type: string;
  value: number;
  discount: number;
}

export interface CartItem {
  productId: string;
  title: string;
  image: string;
  brand: string;
  price: number;
  discount: number;
  freeShipping?: boolean;
  color?: ProductColor | null;
  qty: number;
  stock: number;
  /* ===== فروشندگان ===== */
  sellerId?: string | null;
  sellerName?: string | null;
  preparationDays?: number;
}

export interface OrderRecord {
  id: string;
  items: CartItem[];
  total: number;
  discountTotal: number;
  couponCode?: string | null;
  couponDiscount?: number;
  payable: number;
  status: string;
  paymentMethod?: string;
  gateway?: string | null;
  paymentRef?: string | null;
  address: AddressInfo;
  /* ===== حمل و نقل پیشرفته ===== */
  shippingMethod?: string;
  shippingCost?: number;
  deliveryDate?: string | null;
  deliverySlot?: string | null;
  createdAt: string;
}

export interface AddressInfo {
  title: string;
  receiver: string;
  phone: string;
  province: string;
  city: string;
  address: string;
  postal?: string;
}

export interface UserInfo {
  id: string;
  name: string;
  phone: string;
  email?: string | null;
  role?: string;
  blocked?: boolean;
  walletBalance?: number;
  loyaltyPoints?: number;
  xp?: number;
  spins?: number;
  /** فروشگاه متعلق به کاربر (پنل فروشندگی) */
  seller?: { id: string; name: string; logo: string; active: boolean; slug: string } | null;
}

/* ===== کیف پول ===== */
export interface WalletTx {
  id: string;
  amount: number;
  type: string;
  description: string;
  orderId?: string | null;
  createdAt: string;
}

/* ===== باشگاه مشتریان ===== */
export interface LoyaltyTx {
  id: string;
  points: number;
  type: string;
  description: string;
  orderId?: string | null;
  createdAt: string;
}

export interface LoyaltyTierInfo {
  id: string;
  name: string;
  min: number;
  color: string;
  icon?: string;
  multiplier: number;
  benefits: string[];
}

export interface LoyaltyData {
  points: number;
  pointsValue: number;
  tier: LoyaltyTierInfo & { multiplier: number; benefits: string[] };
  nextTier: { name: string; min: number; remaining: number; color: string; multiplier: number; icon?: string } | null;
  tiers: (LoyaltyTierInfo & { multiplier: number; benefits: string[] })[];
  rules: { spendPerPoint: number; pointValue: number; maxRedeemPercent: number; minRedeemPoints: number };
  earnCatalog?: EarnCatalogItem[];
  level?: GamifyLevel;
  referral?: { code: string; count: number };
  transactions: LoyaltyTx[];
}

/* ===== نظرسنجی ===== */
export interface PollOption {
  id: string;
  text: string;
  votes: number;
  pct: number;
}

export interface PollItem {
  id: string;
  productId?: string | null;
  productTitle?: string | null;
  question: string;
  options: PollOption[];
  totalVotes: number;
  active?: boolean;
}

/* ===== گیمیفیکیشن ===== */
export interface GamifyLevel {
  level: number;
  title: string;
  currentXp: number;
  currentLevelXp: number;
  nextLevelXp: number | null;
  toNext: number | null;
  progressPct: number;
}

export interface GamifyMission {
  id: string;
  key: string;
  title: string;
  description: string;
  type: "daily" | "weekly";
  event: string;
  goal: number;
  icon: string;
  xpReward: number;
  pointsReward: number;
  spinReward: number;
  progress: number;
  claimed: boolean;
}

export interface GamifyBadge {
  id: string;
  key: string;
  title: string;
  description: string;
  icon: string;
  color: string;
  category: string;
  xpReward: number;
  pointsReward: number;
  unlocked: boolean;
  unlockedAt: string | null;
}

export interface GamifyProfile {
  xp: number;
  level: GamifyLevel;
  points: number;
  spins: number;
  streak: { current: number; best: number; checkedInToday: boolean; day: number };
  checkinRewards: { points: number; xp: number; spins?: number }[];
  missions: GamifyMission[];
  badges: GamifyBadge[];
  spinCount: number;
  prizes: { title: string; color: string }[];
  referral: { code: string; count: number };
  leaderboard: {
    top: { rank: number; id: string; name: string; xp: number; level: number; title: string; isMe: boolean }[];
    myRank: number;
    total: number;
  };
}

export interface RewardDelta {
  xpGained: number;
  pointsGained: number;
  spinsGained: number;
  levelUp: { from: number; to: number; title: string } | null;
  badgesUnlocked: { key: string; title: string; icon: string; color: string; pointsReward: number; xpReward: number }[];
  missionsCompleted: { key: string; title: string; icon: string; xpReward: number; pointsReward: number; spinReward: number }[];
}

export interface EarnCatalogItem {
  icon: string;
  title: string;
  points: string;
  xp: string;
}

export type ViewRoute =
  | { type: "home" }
  | { type: "category"; categoryId: string; title?: string }
  | { type: "search"; q: string }
  | { type: "product"; productId: string }
  | { type: "cart" }
  | { type: "checkout" }
  | { type: "order-success"; orderId: string }
  | { type: "orders" }
  | { type: "returns" }
  | { type: "wishlist" }
  | { type: "compare" }
  | { type: "wallet" }
  | { type: "loyalty" }
  | { type: "gamification" }
  | { type: "sellers" }
  | { type: "seller"; slug: string }
  | { type: "chat" }
  | { type: "seller-panel" }
  | { type: "admin" };

/* ===== فروشندگان: فروشندگان ===== */
export interface SellerInfo {
  id: string;
  name: string;
  slug: string;
  logo: string;
  color: string;
  description: string;
  rating: number;
  shipOnTime: number;
  responseHours: number;
  isMarketplace: boolean;
  commission?: number;
  active: boolean;
  productCount?: number;
  createdAt?: string;
  /* ===== کنترل پیشرفته ===== */
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  bankAccount?: string | null;
  note?: string | null;
  suspendedNote?: string | null;
  suspendedAt?: string | null;
  ownerName?: string | null;
  ownerPhone?: string | null;
  totalSales?: number;
  ordersCount?: number;
}

export interface SellerRequestRecord {
  id: string;
  userId: string;
  userName?: string;
  storeName: string;
  phone: string;
  email?: string | null;
  categories: string;
  description: string;
  status: string;
  adminNote?: string | null;
  createdAt: string;
}

/* ===== مرجوعی ===== */
export interface ReturnItemRecord {
  productId: string;
  title: string;
  image: string;
  qty: number;
  price: number;
}

export interface ReturnRequestRecord {
  id: string;
  orderId: string;
  orderShortId?: string;
  items: ReturnItemRecord[];
  reason: string;
  description: string;
  refundMethod: string;
  status: string;
  refundAmount: number;
  adminNote?: string | null;
  createdAt: string;
  updatedAt?: string;
}

/* ===== اعلان‌های زنده ===== */
export interface NotificationItem {
  id: string;
  type: string;
  title: string;
  body: string;
  icon: string;
  link?: string | null;
  read: boolean;
  createdAt: string;
}

/* ===== مرسوله ===== */
export interface ShipmentEvent {
  status: string;
  label: string;
  at: string;
  note?: string;
}

export interface ShipmentRecord {
  id: string;
  orderId: string;
  carrierId: string;
  trackingCode: string;
  status: string;
  events: ShipmentEvent[];
  cost: number;
  estimatedFrom?: string | null;
  estimatedTo?: string | null;
  createdAt: string;
}

/* ===== منوهای داینامیک ===== */
export interface MenuItem {
  id: string;
  label: string;
  url: string;
  icon?: string | null;
  image?: string | null; // تصویر کوچک آیتم منو — با اولویت بالای لود رندر می‌شود
  location: string;
  sortOrder: number;
  active: boolean;
}

export interface SiteMenus {
  header: MenuItem[];
  "footer-corp": MenuItem[];
  "footer-help": MenuItem[];
  "footer-guide": MenuItem[];
  mobile: MenuItem[];
}

/* ===== کتابخانه تصاویر ===== */
export interface MediaAssetItem {
  id: string;
  url: string;
  title: string;
  alt?: string | null;
  folder: string;
  size: number;
  createdAt: string;
}

/* ===== تسویه حساب فروشندگان ===== */
export interface SettlementBreakdown {
  orderId: string;
  date: string;
  itemsCount: number;
  gross: number;
  commission: number;
  net: number;
}

export interface SettlementRecord {
  id: string;
  sellerId: string;
  sellerName?: string | null;
  sellerLogo?: string | null;
  invoiceNo: string;
  periodFrom: string;
  periodTo: string;
  orderCount: number;
  grossSales: number;
  commissionAmount: number;
  refundAmount: number;
  netPayout: number;
  status: string;
  breakdown: SettlementBreakdown[];
  note?: string | null;
  paidAt?: string | null;
  createdAt: string;
}

/* ===== چت خریدار ↔ فروشنده ===== */
export interface ChatMsg {
  id: string;
  senderId: string;
  senderType: "buyer" | "seller";
  body: string;
  createdAt: string;
}

export interface ChatThread {
  id: string;
  buyerId: string;
  buyerName: string;
  sellerId: string;
  sellerName: string;
  sellerLogo: string;
  productId?: string | null;
  productTitle?: string | null;
  lastMessage: string;
  lastMessageAt: string;
  unread: number; // بر اساس نقش بیننده محاسبه می‌شود
  messages?: ChatMsg[];
}
