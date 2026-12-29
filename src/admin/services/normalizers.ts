import type {
  AdminBill,
  AdminOrder,
  AdminOrderItem,
  AdminPayment,
  AuditAction,
  AuditLogEntry,
  CafeSettings,
  Combo,
  ComboItemRef,
  CustomerReview,
  DashboardData,
  Expense,
  ExpenseCategory,
  MenuCategory,
  MenuItem,
  OrderMode,
  OrderStatus,
  OrderType,
  PaymentMethod,
  PromoDiscountType,
  Promotion,
  Refund,
  ReviewStatus,
} from '@/admin/types/admin';

type RawRecord = Record<string, unknown>;

function str(val: unknown, fallback = ''): string {
  return typeof val === 'string' ? val : fallback;
}

function nullableStr(val: unknown): string | null {
  return typeof val === 'string' ? val : null;
}

function num(val: unknown, fallback = 0): number {
  return typeof val === 'number' && Number.isFinite(val) ? val : fallback;
}

function bool(val: unknown, fallback = false): boolean {
  return typeof val === 'boolean' ? val : fallback;
}

function deriveOrderNumber(id: string): string {
  if (!id) return 'ORD-UNKNOWN';
  return `ORD-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`;
}

export function normalizeOrderItem(raw: RawRecord): AdminOrderItem {
  return {
    id: str(raw.id),
    menuItemId: nullableStr(raw.menu_item_id ?? raw.menuItemId),
    comboId: nullableStr(raw.combo_id ?? raw.comboId),
    nameSnapshot: str(raw.name_snapshot ?? raw.nameSnapshot),
    quantity: num(raw.quantity),
    unitPricePaise: num(raw.unit_price_paise ?? raw.unitPricePaise),
    lineTotalPaise: num(raw.line_total_paise ?? raw.lineTotalPaise),
    isCombo: bool(raw.is_combo ?? raw.isCombo),
    createdAt: str(raw.created_at ?? raw.createdAt),
  };
}

export function normalizeBill(raw: RawRecord): AdminBill {
  const rawItems = Array.isArray(raw.bill_items)
    ? (raw.bill_items as RawRecord[])
    : Array.isArray(raw.items)
      ? (raw.items as RawRecord[])
      : [];

  return {
    id: str(raw.id),
    billNumber: str(raw.bill_number ?? raw.billNumber),
    orderId: nullableStr(raw.order_id ?? raw.orderId),
    customerName: typeof (raw.customer_name ?? raw.customerName) === 'string'
      ? str(raw.customer_name ?? raw.customerName)
      : undefined,
    orderType: (raw.order_type ?? raw.orderType) as OrderType | undefined,
    status: (raw.status as AdminBill['status']) ?? 'open',
    paymentMethod: ((raw.payment_method ?? raw.paymentMethod) as PaymentMethod | null) ?? null,
    paidAt: nullableStr(raw.paid_at ?? raw.paidAt),
    subtotalPaise: num(raw.subtotal_paise ?? raw.subtotalPaise),
    discountPaise: num(raw.discount_paise ?? raw.discountPaise),
    taxPaise: num(raw.tax_paise ?? raw.taxPaise),
    totalPaise: num(raw.total_paise ?? raw.totalPaise),
    items: rawItems.map((bi) => {
      const qty = num(bi.quantity, 1);
      const unit = num(bi.unit_price_paise ?? bi.unitPricePaise);
      const lineTotal = bi.line_total_paise ?? bi.lineTotalPaise;
      return {
        name: str(bi.name_snapshot ?? bi.name),
        quantity: qty,
        unitPricePaise: unit,
        lineTotalPaise: typeof lineTotal === 'number' ? lineTotal : unit * qty,
      };
    }),
    createdAt: str(raw.created_at ?? raw.createdAt),
  };
}

export function normalizePayment(raw: RawRecord): AdminPayment {
  return {
    id: str(raw.id),
    method: (raw.method as PaymentMethod) ?? 'cash',
    amountPaise: num(raw.amount_paise ?? raw.amountPaise),
    reference: nullableStr(raw.reference),
    status: (raw.status as AdminPayment['status']) ?? 'pending',
    processedAt: str(raw.processed_at ?? raw.processedAt),
    confirmedBy: nullableStr(raw.confirmed_by ?? raw.confirmedBy),
    createdAt: str(raw.created_at ?? raw.createdAt),
  };
}

export function normalizeOrder(raw: RawRecord): AdminOrder {
  const id = str(raw.id);
  const explicitOrderNumber = raw.order_number ?? raw.orderNumber;
  const orderNumber = typeof explicitOrderNumber === 'string' && explicitOrderNumber.length > 0
    ? explicitOrderNumber
    : deriveOrderNumber(id);

  const rawItems = Array.isArray(raw.items) ? (raw.items as RawRecord[]) : [];
  const rawBill = raw.bill && typeof raw.bill === 'object' ? (raw.bill as RawRecord) : null;
  const rawPayments = Array.isArray(raw.payments) ? (raw.payments as RawRecord[]) : [];

  return {
    id,
    orderNumber,
    customerName: str(raw.customer_name ?? raw.customerName),
    phone: str(raw.phone),
    address: nullableStr(raw.address),
    orderType: ((raw.order_type ?? raw.orderType) as OrderType) ?? 'dine_in',
    orderMode: ((raw.order_mode ?? raw.orderMode) as OrderMode) ?? 'ASAP',
    scheduledFor: nullableStr(raw.scheduled_for ?? raw.scheduledFor),
    subtotalPaise: num(raw.subtotal_paise ?? raw.subtotalPaise),
    discountPaise: num(raw.discount_paise ?? raw.discountPaise),
    totalPaise: num(raw.total_paise ?? raw.totalPaise),
    status: (raw.status as OrderStatus) ?? 'pending',
    paymentMethodRequested: ((raw.payment_method_requested ?? raw.paymentMethodRequested) as 'cash' | 'upi' | null) ?? null,
    paymentStatus: ((raw.payment_status ?? raw.paymentStatus) as AdminOrder['paymentStatus']) ?? 'unpaid',
    specialInstructions: nullableStr(raw.special_instructions ?? raw.specialInstructions),
    createdAt: str(raw.created_at ?? raw.createdAt),
    updatedAt: str(raw.updated_at ?? raw.updatedAt),
    confirmedAt: nullableStr(raw.confirmed_at ?? raw.confirmedAt),
    preparingAt: nullableStr(raw.preparing_at ?? raw.preparingAt),
    readyAt: nullableStr(raw.ready_at ?? raw.readyAt),
    completedAt: nullableStr(raw.completed_at ?? raw.completedAt),
    cancelledAt: nullableStr(raw.cancelled_at ?? raw.cancelledAt),
    items: rawItems.map(normalizeOrderItem),
    bill: rawBill ? normalizeBill(rawBill) : null,
    payments: rawPayments.map(normalizePayment),
  };
}

export function normalizeDashboardData(raw: RawRecord): DashboardData {
  const rawRecent = Array.isArray(raw.recentOrders) ? (raw.recentOrders as RawRecord[]) : [];

  return {
    todayOrders: num(raw.todayOrders),
    todayRevenue: num(raw.todayRevenue),
    avgOrderValue: num(raw.avgOrderValue),
    pendingOrders: num(raw.pendingOrders),
    completedOrders: num(raw.completedOrders),
    activeStaff: num(raw.activeStaff),
    menuItems: num(raw.menuItems),
    salesSeries: Array.isArray(raw.salesSeries) ? raw.salesSeries : [],
    popularItems: Array.isArray(raw.popularItems) ? raw.popularItems : [],
    recentOrders: rawRecent.map((o) => {
      const id = str(o.id);
      const numVal = o.orderNumber ?? o.order_number;
      return {
        id,
        orderNumber: typeof numVal === 'string' && numVal ? numVal : deriveOrderNumber(id),
        customerName: str(o.customerName ?? o.customer_name),
        orderType: ((o.orderType ?? o.order_type) as OrderType) ?? 'dine_in',
        total: num(o.total ?? o.total_paise ?? o.totalPaise),
        status: (o.status as OrderStatus) ?? 'pending',
        createdAt: str(o.createdAt ?? o.created_at),
      };
    }),
  };
}

export function normalizeMenuCategory(raw: RawRecord): MenuCategory {
  return {
    id: str(raw.id),
    name: str(raw.name),
    description: str(raw.description),
    sortOrder: num(raw.display_order ?? raw.sortOrder),
    isActive: bool(raw.is_active ?? raw.isActive, true),
  };
}

export function normalizeMenuItem(raw: RawRecord): MenuItem {
  const joinedCat = raw.menu_categories && typeof raw.menu_categories === 'object'
    ? (raw.menu_categories as RawRecord)
    : null;
  const rawType = str(raw.item_type ?? raw.itemType, 'veg');
  const itemType: MenuItem['itemType'] =
    rawType === 'egg' || rawType === 'drinks' ? rawType : 'veg';

  return {
    id: str(raw.id),
    categoryId: str(raw.category_id ?? raw.categoryId ?? joinedCat?.id),
    categoryName: str(raw.categoryName ?? joinedCat?.name),
    name: str(raw.name),
    description: str(raw.description),
    itemType,
    dinePricePaise: num(raw.dine_price_paise ?? raw.dinePricePaise),
    deliveryPricePaise: num(raw.delivery_price_paise ?? raw.deliveryPricePaise),
    image: str(raw.image, '/items/burger.jpg'),
    isAvailable: bool(raw.availability ?? raw.isAvailable, true),
    isDeliverable: bool(raw.deliverable ?? raw.isDeliverable, true),
    updatedAt: str(raw.updated_at ?? raw.updatedAt),
  };
}

export function normalizeCombo(raw: RawRecord): Combo {
  const rawComboItems = Array.isArray(raw.combo_items)
    ? (raw.combo_items as RawRecord[])
    : Array.isArray(raw.items)
      ? (raw.items as RawRecord[])
      : [];

  const items: ComboItemRef[] = rawComboItems.map((ci) => {
    const nested = ci.menu_items && typeof ci.menu_items === 'object'
      ? (ci.menu_items as RawRecord)
      : null;
    return {
      menuItemId: str(ci.menu_item_id ?? ci.menuItemId),
      name: str(ci.name ?? nested?.name),
      quantity: num(ci.quantity, 1),
      unitPricePaise: num(ci.unitPricePaise ?? nested?.dine_price_paise),
    };
  });

  return {
    id: str(raw.id),
    name: str(raw.name),
    description: str(raw.description),
    image: str(raw.image, '/items/burger.jpg'),
    items,
    regularPricePaise: num(raw.regular_price_paise ?? raw.regularPricePaise),
    comboPricePaise: num(raw.combo_price_paise ?? raw.comboPricePaise),
    isAvailable: bool(raw.is_active ?? raw.isAvailable, true),
    updatedAt: str(raw.updated_at ?? raw.updatedAt),
  };
}

export function normalizePromotion(raw: RawRecord): Promotion {
  const discountType = ((raw.discount_type ?? raw.discountType) as PromoDiscountType) ?? 'percent';
  const rawValue = num(raw.discount_value ?? raw.discountValue);
  // DB stores percent in basis points (10% = 1000); UI displays percentage (10)
  const discountValue = discountType === 'percent' && rawValue > 100
    ? Math.round(rawValue / 100)
    : rawValue;

  const maxUsesRaw = raw.max_uses ?? raw.maxUses;

  return {
    id: str(raw.id),
    code: str(raw.code),
    title: str(raw.title),
    description: str(raw.description),
    discountType,
    discountValue,
    minOrderPaise: num(raw.min_order_paise ?? raw.minOrderPaise),
    validFrom: str(raw.valid_from ?? raw.validFrom).slice(0, 10),
    validTo: str(raw.valid_to ?? raw.validTo).slice(0, 10),
    maxUses: typeof maxUsesRaw === 'number' ? maxUsesRaw : null,
    usedCount: num(raw.used_count ?? raw.usedCount),
    isActive: bool(raw.is_active ?? raw.isActive, true),
  };
}

const DB_TO_UI_EXPENSE_CATEGORY: Record<string, ExpenseCategory> = {
  ingredients: 'Ingredients',
  rent: 'Staff & Misc',
  utilities: 'Utilities',
  staff: 'Staff & Misc',
  marketing: 'Staff & Misc',
  maintenance: 'Maintenance',
  other: 'Packaging',
};

export function mapUiExpenseCategoryToDb(cat: string): string {
  switch (cat) {
    case 'Ingredients':
    case 'Dairy & Beverages':
      return 'ingredients';
    case 'Utilities':
      return 'utilities';
    case 'Maintenance':
      return 'maintenance';
    case 'Staff & Misc':
      return 'staff';
    default:
      return 'other';
  }
}

export function normalizeExpense(raw: RawRecord): Expense {
  const rawCat = str(raw.category, 'other');
  const uiCategory = DB_TO_UI_EXPENSE_CATEGORY[rawCat] || (rawCat as ExpenseCategory);
  return {
    id: str(raw.id),
    title: str(raw.title) || str(raw.description, 'Expense'),
    category: uiCategory,
    amountPaise: num(raw.amount_paise ?? raw.amountPaise),
    expenseDate: str(raw.expense_date ?? raw.expenseDate).slice(0, 10),
    description: str(raw.description),
    recordedBy: str(raw.created_by ?? raw.recordedBy, 'Owner'),
    createdAt: str(raw.created_at ?? raw.createdAt),
  };
}

export function normalizeRefund(raw: RawRecord): Refund {
  const bill = raw.bills && typeof raw.bills === 'object' ? (raw.bills as RawRecord) : null;
  const orderId = str(bill?.order_id ?? raw.order_id ?? raw.orderId);
  const id = str(raw.id);
  const paymentMethodRaw = str(bill?.payment_method ?? raw.payment_method, 'cash');
  return {
    id,
    refundNumber: str(raw.refundNumber) || `REF-${id.replace(/-/g, '').slice(0, 8).toUpperCase()}`,
    orderId,
    orderNumber: orderId ? deriveOrderNumber(orderId) : str(bill?.bill_number, 'POS'),
    billNumber: str(bill?.bill_number ?? raw.billNumber, '—'),
    customerName: str(bill?.customer_name ?? raw.customerName, 'Guest'),
    customerPhone: str(bill?.phone ?? raw.customerPhone),
    amountPaise: num(raw.amount_paise ?? raw.amountPaise),
    method: paymentMethodRaw === 'upi' ? 'upi' : 'cash',
    reason: str(raw.reason),
    notes: str(raw.notes),
    status: 'processed',
    requestedBy: str(raw.processed_by, 'Owner'),
    createdAt: str(raw.created_at ?? raw.createdAt),
    processedAt: nullableStr(raw.processed_at ?? raw.processedAt),
  };
}

export function normalizeReview(raw: RawRecord): CustomerReview {
  return {
    id: str(raw.id),
    customerName: str(raw.name ?? raw.customerName),
    rating: num(raw.rating, 5),
    comment: str(raw.comment),
    orderNumber: nullableStr(raw.order_number ?? raw.orderNumber),
    source: 'website',
    status: ((raw.status as ReviewStatus) ?? 'published'),
    reply: nullableStr(raw.reply),
    createdAt: str(raw.created_at ?? raw.createdAt),
  };
}

export function normalizeAuditLog(raw: RawRecord): AuditLogEntry {
  const actionRaw = str(raw.action, 'UPDATE') as AuditAction;
  const oldData = raw.old_data && typeof raw.old_data === 'object' ? (raw.old_data as Record<string, unknown>) : null;
  const newData = raw.new_data && typeof raw.new_data === 'object' ? (raw.new_data as Record<string, unknown>) : null;
  const oldStr = oldData ? JSON.stringify(oldData) : '';
  const newStr = newData ? JSON.stringify(newData) : '';
  const summary = newStr
    ? `${actionRaw} on ${str(raw.table_name)}: ${newStr.slice(0, 140)}`
    : `${actionRaw} on ${str(raw.table_name)}: ${oldStr.slice(0, 140)}`;

  return {
    id: str(raw.id),
    actorName: str(raw.user_id) ? 'Cafe Owner' : 'System',
    actorEmail: str(raw.user_id) ? 'Owner' : 'System',
    actorRole: 'owner',
    action: actionRaw,
    entity: str(raw.table_name ?? raw.entity),
    entityId: str(raw.record_id ?? raw.entityId),
    summary,
    oldData,
    newData,
    createdAt: str(raw.created_at ?? raw.createdAt),
  };
}

export function normalizeCafeSettings(raw: RawRecord): CafeSettings {
  return {
    profile: {
      cafeName: str(raw.cafe_name, 'Prime Patties & Foods'),
      tagline: 'Good Vibes, Great Bites!',
      phone: str(raw.phone),
      email: '',
      address: str(raw.address),
      gstin: str(raw.gstin),
    },
    hours: {
      isOpen: bool(raw.is_open, true),
      openTime: str(raw.open_time, '10:00').slice(0, 5),
      closeTime: str(raw.close_time, '23:00').slice(0, 5),
      timezone: str(raw.timezone, 'Asia/Kolkata'),
      deliveryRadiusKm: num(raw.delivery_radius_km, 2),
      acceptScheduledOrders: true,
    },
    billing: {
      currencySymbol: '₹',
      billPrefix: 'BILL',
      taxPercent: Number(raw.tax_percent ?? 5),
      packagingFeePaise: 0,
      autoRoundTotal: true,
    },
    payments: {
      acceptCash: true,
      acceptUpi: true,
      acceptCard: false,
      upiId: str(raw.upi_id),
      upiDisplayName: 'PPF Cafe',
    },
    receipt: {
      headerText: str(raw.receipt_header),
      footerText: str(raw.receipt_footer, 'Thank you for visiting PPF Cafe!'),
      showGstBreakdown: Boolean(str(raw.gstin)),
      showCustomerAddress: true,
      paperWidthMm: 80,
    },
  };
}

