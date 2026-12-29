export type OrderStatus = 'pending' | 'confirmed' | 'preparing' | 'ready' | 'completed' | 'cancelled';
export type OrderType = 'dine_in' | 'takeaway' | 'delivery';
export type OrderMode = 'ASAP' | 'Scheduled';
export type PaymentMethod = 'cash' | 'upi' | 'card' | 'split';

export interface AdminOrderItem {
  id: string;
  menuItemId: string | null;
  comboId: string | null;
  nameSnapshot: string;
  quantity: number;
  unitPricePaise: number;
  lineTotalPaise: number;
  isCombo: boolean;
  createdAt: string;
}

export interface AdminBill {
  id: string;
  billNumber: string;
  orderId?: string | null;
  customerName?: string;
  orderType?: OrderType;
  status: 'open' | 'paid' | 'void' | 'refunded';
  paymentMethod: PaymentMethod | null;
  paidAt: string | null;
  subtotalPaise: number;
  discountPaise: number;
  taxPaise: number;
  totalPaise: number;
  createdAt: string;
  items?: Array<{ name: string; quantity: number; unitPricePaise: number; lineTotalPaise: number }>;
}

export interface AdminPayment {
  id: string;
  method: PaymentMethod;
  amountPaise: number;
  reference: string | null;
  status: 'pending' | 'completed' | 'failed' | 'refunded';
  processedAt: string;
  confirmedBy?: string | null;
  createdAt: string;
}

export type OrderPaymentStatus = 'unpaid' | 'pending_confirmation' | 'paid' | 'refunded';

export interface AdminOrder {
  id: string;
  orderNumber: string;
  customerName: string;
  phone: string;
  address: string | null;
  orderType: OrderType;
  orderMode: OrderMode;
  scheduledFor: string | null;
  subtotalPaise: number;
  discountPaise: number;
  totalPaise: number;
  status: OrderStatus;
  paymentMethodRequested?: 'cash' | 'upi' | null;
  paymentStatus?: OrderPaymentStatus;
  specialInstructions: string | null;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  preparingAt?: string | null;
  readyAt?: string | null;
  completedAt: string | null;
  cancelledAt?: string | null;
  items: AdminOrderItem[];
  bill: AdminBill | null;
  payments: AdminPayment[];
}

export interface SalesChartPoint {
  label: string;
  date: string;
  revenuePaise: number;
  orders: number;
}

export interface PopularMenuItem {
  id: string;
  name: string;
  category: string;
  image: string;
  ordersCount: number;
  revenuePaise: number;
}

export interface DashboardData {
  todayOrders: number;
  todayRevenue: number;
  avgOrderValue: number;
  pendingOrders: number;
  completedOrders: number;
  activeStaff: number;
  menuItems: number;
  salesSeries: SalesChartPoint[];
  popularItems: PopularMenuItem[];
  recentOrders: Array<{
    id: string;
    orderNumber: string;
    customerName: string;
    orderType: OrderType;
    total: number;
    status: OrderStatus;
    createdAt: string;
  }>;
}

export interface MenuCategory {
  id: string;
  name: string;
  description: string;
  sortOrder: number;
  isActive: boolean;
}

export interface MenuItem {
  id: string;
  categoryId: string;
  categoryName: string;
  name: string;
  description: string;
  itemType: 'veg' | 'egg' | 'drinks';
  dinePricePaise: number;
  deliveryPricePaise: number;
  image: string;
  isAvailable: boolean;
  isDeliverable: boolean;
  updatedAt: string;
}

export interface ComboItemRef {
  menuItemId: string;
  name: string;
  quantity: number;
  unitPricePaise: number;
}

export interface Combo {
  id: string;
  name: string;
  description: string;
  image: string;
  items: ComboItemRef[];
  regularPricePaise: number;
  comboPricePaise: number;
  isAvailable: boolean;
  updatedAt: string;
}

export type PromoDiscountType = 'percent' | 'fixed' | 'free_delivery';

export interface Promotion {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: PromoDiscountType;
  discountValue: number; // percentage (1-100) or paise for fixed
  minOrderPaise: number;
  validFrom: string;
  validTo: string;
  maxUses: number | null;
  usedCount: number;
  isActive: boolean;
}

export type ExpenseCategory = 'Ingredients' | 'Dairy & Beverages' | 'Packaging' | 'Utilities' | 'Staff & Misc' | 'Maintenance';

export interface Expense {
  id: string;
  title: string;
  category: ExpenseCategory;
  amountPaise: number;
  description: string;
  expenseDate: string;
  recordedBy: string;
  createdAt: string;
}

export type RefundStatus = 'pending' | 'approved' | 'processed' | 'rejected';

export interface Refund {
  id: string;
  refundNumber: string;
  orderId: string;
  orderNumber: string;
  billNumber: string;
  customerName: string;
  customerPhone: string;
  amountPaise: number;
  method: PaymentMethod;
  reason: string;
  notes: string;
  status: RefundStatus;
  requestedBy: string;
  createdAt: string;
  processedAt: string | null;
}

export type ReviewStatus = 'published' | 'flagged' | 'hidden';

export interface CustomerReview {
  id: string;
  customerName: string;
  rating: number;
  comment: string;
  orderNumber: string | null;
  source: 'website' | 'dine_in' | 'whatsapp';
  status: ReviewStatus;
  createdAt: string;
  reply: string | null;
}

export type AuditAction = 'INSERT' | 'UPDATE' | 'DELETE' | 'STATUS_CHANGE' | 'BILL_CREATED' | 'SETTINGS_UPDATE';

export interface AuditLogEntry {
  id: string;
  actorName: string;
  actorEmail: string;
  actorRole: 'owner';
  action: AuditAction;
  entity: string;
  entityId: string;
  summary: string;
  oldData: Record<string, unknown> | null;
  newData: Record<string, unknown> | null;
  createdAt: string;
}

export interface CafeSettings {
  profile: {
    cafeName: string;
    tagline: string;
    phone: string;
    email: string;
    address: string;
    gstin: string;
  };
  hours: {
    isOpen: boolean;
    openTime: string;
    closeTime: string;
    timezone: string;
    deliveryRadiusKm: number;
    acceptScheduledOrders: boolean;
  };
  billing: {
    currencySymbol: string;
    billPrefix: string;
    taxPercent: number;
    packagingFeePaise: number;
    autoRoundTotal: boolean;
  };
  payments: {
    acceptCash: boolean;
    acceptUpi: boolean;
    acceptCard: boolean;
    upiId: string;
    upiDisplayName: string;
  };
  receipt: {
    headerText: string;
    footerText: string;
    showGstBreakdown: boolean;
    showCustomerAddress: boolean;
    paperWidthMm: 58 | 80;
  };
}

