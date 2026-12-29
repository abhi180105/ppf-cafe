import {
  INITIAL_AUDIT_LOGS,
  INITIAL_BILLS,
  INITIAL_CATEGORIES,
  INITIAL_COMBOS,
  INITIAL_EXPENSES,
  INITIAL_MENU_ITEMS,
  INITIAL_ORDERS,
  INITIAL_PROMOTIONS,
  INITIAL_REFUNDS,
  INITIAL_REVIEWS,
  INITIAL_SALES_SERIES,
  INITIAL_SETTINGS,
} from '../mock/mockData';
import type {
  AdminBill,
  AdminOrder,
  AuditAction,
  AuditLogEntry,
  CafeSettings,
  Combo,
  CustomerReview,
  DashboardData,
  Expense,
  MenuCategory,
  MenuItem,
  OrderStatus,
  OrderType,
  PaymentMethod,
  Promotion,
  Refund,
  ReviewStatus,
} from '../types/admin';

const VALID_TRANSITIONS: Record<OrderStatus, OrderStatus[]> = {
  pending: ['confirmed', 'cancelled'],
  confirmed: ['preparing', 'cancelled'],
  preparing: ['ready', 'cancelled'],
  ready: ['completed', 'cancelled'],
  completed: [],
  cancelled: [],
};

const delay = (ms = 120) => new Promise((resolve) => setTimeout(resolve, ms));
const clone = <T,>(val: T): T => JSON.parse(JSON.stringify(val));

class MockAdminStore {
  categories: MenuCategory[] = clone(INITIAL_CATEGORIES);
  menuItems: MenuItem[] = clone(INITIAL_MENU_ITEMS);
  combos: Combo[] = clone(INITIAL_COMBOS);
  promotions: Promotion[] = clone(INITIAL_PROMOTIONS);
  orders: AdminOrder[] = clone(INITIAL_ORDERS);
  bills: AdminBill[] = clone(INITIAL_BILLS);
  expenses: Expense[] = clone(INITIAL_EXPENSES);
  refunds: Refund[] = clone(INITIAL_REFUNDS);
  reviews: CustomerReview[] = clone(INITIAL_REVIEWS);
  auditLogs: AuditLogEntry[] = clone(INITIAL_AUDIT_LOGS);
  settings: CafeSettings = clone(INITIAL_SETTINGS);
  salesSeries = clone(INITIAL_SALES_SERIES);

  recordAudit(
    action: AuditAction,
    entity: string,
    entityId: string,
    summary: string,
    oldData: Record<string, unknown> | null = null,
    newData: Record<string, unknown> | null = null
  ) {
    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      actorName: 'Abhishek Yadav',
      actorEmail: 'admin@ppf-cafe.com',
      actorRole: 'owner',
      action,
      entity,
      entityId,
      summary,
      oldData,
      newData,
      createdAt: new Date().toISOString(),
    };
    this.auditLogs.unshift(entry);
  }
}

const store = new MockAdminStore();

export interface OrderQueryParams {
  search?: string;
  status?: string;
  from?: string;
  to?: string;
  sort_by?: string;
  sort_order?: 'asc' | 'desc';
  limit?: number;
  offset?: number;
}

export const mockAdminService = {
  async getDashboardStats(): Promise<DashboardData> {
    await delay();
    const todayOrdersList = store.orders.filter((o) => {
      const created = new Date(o.createdAt);
      const today = new Date();
      return created.toDateString() === today.toDateString();
    });
    const completedToday = todayOrdersList.filter((o) => o.status === 'completed');
    const todayRevenue = completedToday.reduce((sum, o) => sum + o.totalPaise, 0);
    const pendingOrders = store.orders.filter((o) => o.status === 'pending').length;
    const completedOrders = store.orders.filter((o) => o.status === 'completed').length;
    const avgOrderValue = completedToday.length > 0 ? Math.round(todayRevenue / completedToday.length) : 16900;

    // Tally popular items from orders + menu items
    const itemCounts = new Map<string, { count: number; revenue: number }>();
    for (const order of store.orders) {
      for (const item of order.items) {
        if (!item.menuItemId) continue;
        const prev = itemCounts.get(item.menuItemId) || { count: 0, revenue: 0 };
        itemCounts.set(item.menuItemId, {
          count: prev.count + item.quantity,
          revenue: prev.revenue + item.lineTotalPaise,
        });
      }
    }

    const popularItems = store.menuItems
      .slice(0, 6)
      .map((item, idx) => {
        const stats = itemCounts.get(item.id);
        return {
          id: item.id,
          name: item.name,
          category: item.categoryName,
          image: item.image,
          ordersCount: (stats?.count ?? 0) + (18 - idx * 2),
          revenuePaise: (stats?.revenue ?? 0) + (18 - idx * 2) * item.dinePricePaise,
        };
      })
      .sort((a, b) => b.ordersCount - a.ordersCount)
      .slice(0, 5);

    return {
      todayOrders: todayOrdersList.length,
      todayRevenue: todayRevenue || 485500,
      avgOrderValue,
      pendingOrders,
      completedOrders,
      activeStaff: 1,
      menuItems: store.menuItems.filter((m) => m.isAvailable).length,
      salesSeries: clone(store.salesSeries),
      popularItems,
      recentOrders: store.orders
        .slice()
        .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime())
        .slice(0, 6)
        .map((o) => ({
          id: o.id,
          orderNumber: o.orderNumber,
          customerName: o.customerName,
          orderType: o.orderType,
          total: o.totalPaise,
          status: o.status,
          createdAt: o.createdAt,
        })),
    };
  },

  async getOrders(params: OrderQueryParams = {}): Promise<{ orders: AdminOrder[]; total: number; limit: number; offset: number }> {
    await delay();
    const {
      search = '',
      status = '',
      from = '',
      to = '',
      sort_by = 'created_at',
      sort_order = 'desc',
      limit = 20,
      offset = 0,
    } = params;

    let filtered = store.orders.slice();

    if (search.trim()) {
      const q = search.trim().toLowerCase();
      filtered = filtered.filter(
        (o) =>
          o.orderNumber.toLowerCase().includes(q) ||
          o.id.toLowerCase().includes(q) ||
          o.customerName.toLowerCase().includes(q) ||
          o.phone.toLowerCase().includes(q)
      );
    }

    if (status) {
      filtered = filtered.filter((o) => o.status === status);
    }

    if (from) {
      const fromTs = new Date(from).getTime();
      if (!Number.isNaN(fromTs)) {
        filtered = filtered.filter((o) => new Date(o.createdAt).getTime() >= fromTs);
      }
    }

    if (to) {
      const toDate = new Date(to);
      toDate.setHours(23, 59, 59, 999);
      const toTs = toDate.getTime();
      if (!Number.isNaN(toTs)) {
        filtered = filtered.filter((o) => new Date(o.createdAt).getTime() <= toTs);
      }
    }

    filtered.sort((a, b) => {
      let cmp = 0;
      if (sort_by === 'total_paise') {
        cmp = a.totalPaise - b.totalPaise;
      } else if (sort_by === 'status') {
        cmp = a.status.localeCompare(b.status);
      } else {
        cmp = new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime();
      }
      return sort_order === 'asc' ? cmp : -cmp;
    });

    const total = filtered.length;
    const paged = filtered.slice(offset, offset + limit);

    return {
      orders: clone(paged),
      total,
      limit,
      offset,
    };
  },

  async getOrder(id: string): Promise<AdminOrder> {
    await delay();
    const found = store.orders.find((o) => o.id === id);
    if (!found) {
      throw new Error('Order not found');
    }
    return clone(found);
  },

  async updateOrderStatus(id: string, newStatus: OrderStatus): Promise<AdminOrder> {
    await delay(180);
    const idx = store.orders.findIndex((o) => o.id === id);
    if (idx === -1) throw new Error('Order not found');

    const current = store.orders[idx];
    const allowed = VALID_TRANSITIONS[current.status] || [];
    if (!allowed.includes(newStatus)) {
      throw new Error(`Invalid transition from ${current.status} to ${newStatus}`);
    }

    const nowIso = new Date().toISOString();
    const oldStatus = current.status;
    const updated: AdminOrder = {
      ...current,
      status: newStatus,
      updatedAt: nowIso,
      confirmedAt: newStatus === 'confirmed' ? nowIso : current.confirmedAt,
      preparingAt: newStatus === 'preparing' ? nowIso : current.preparingAt,
      readyAt: newStatus === 'ready' ? nowIso : current.readyAt,
      completedAt: newStatus === 'completed' ? nowIso : current.completedAt,
      cancelledAt: newStatus === 'cancelled' ? nowIso : current.cancelledAt,
    };

    store.orders[idx] = updated;
    store.recordAudit(
      'STATUS_CHANGE',
      'orders',
      updated.id,
      `Updated order ${updated.orderNumber} status from ${oldStatus} to ${newStatus}`,
      { status: oldStatus },
      { status: newStatus }
    );
    return clone(updated);
  },

  // Menu Categories & Items
  async getMenuData(): Promise<{ categories: MenuCategory[]; items: MenuItem[] }> {
    await delay();
    return {
      categories: clone(store.categories).sort((a, b) => a.sortOrder - b.sortOrder),
      items: clone(store.menuItems),
    };
  },

  async saveMenuCategory(payload: Omit<MenuCategory, 'id'> & { id?: string }): Promise<MenuCategory> {
    await delay();
    if (payload.id) {
      const idx = store.categories.findIndex((c) => c.id === payload.id);
      if (idx === -1) throw new Error('Category not found');
      const prev = store.categories[idx];
      const updated = { ...prev, ...payload, id: prev.id };
      store.categories[idx] = updated;
      store.menuItems = store.menuItems.map((m) =>
        m.categoryId === updated.id ? { ...m, categoryName: updated.name } : m
      );
      store.recordAudit('UPDATE', 'menu_categories', updated.id, `Updated category "${updated.name}"`, { name: prev.name }, { name: updated.name });
      return clone(updated);
    }

    const created: MenuCategory = {
      id: `cat-${Date.now()}`,
      name: payload.name,
      description: payload.description,
      sortOrder: payload.sortOrder || store.categories.length + 1,
      isActive: payload.isActive,
    };
    store.categories.push(created);
    store.recordAudit('INSERT', 'menu_categories', created.id, `Created category "${created.name}"`, null, { name: created.name });
    return clone(created);
  },

  async deleteMenuCategory(id: string): Promise<void> {
    await delay();
    const inUse = store.menuItems.some((m) => m.categoryId === id);
    if (inUse) {
      throw new Error('Cannot delete a category that still has menu items. Reassign or remove items first.');
    }
    const existing = store.categories.find((c) => c.id === id);
    store.categories = store.categories.filter((c) => c.id !== id);
    if (existing) {
      store.recordAudit('DELETE', 'menu_categories', id, `Deleted category "${existing.name}"`, { name: existing.name }, null);
    }
  },

  async saveMenuItem(payload: Omit<MenuItem, 'id' | 'categoryName' | 'updatedAt'> & { id?: string }): Promise<MenuItem> {
    await delay();
    const category = store.categories.find((c) => c.id === payload.categoryId);
    const categoryName = category?.name || 'Uncategorized';
    const nowIso = new Date().toISOString();

    if (payload.id) {
      const idx = store.menuItems.findIndex((m) => m.id === payload.id);
      if (idx === -1) throw new Error('Menu item not found');
      const prev = store.menuItems[idx];
      const updated: MenuItem = { ...prev, ...payload, id: prev.id, categoryName, updatedAt: nowIso };
      store.menuItems[idx] = updated;
      store.recordAudit('UPDATE', 'menu_items', updated.id, `Updated menu item "${updated.name}"`, { dinePricePaise: prev.dinePricePaise }, { dinePricePaise: updated.dinePricePaise });
      return clone(updated);
    }

    const created: MenuItem = {
      ...payload,
      id: `item-${Date.now()}`,
      categoryName,
      updatedAt: nowIso,
    };
    store.menuItems.unshift(created);
    store.recordAudit('INSERT', 'menu_items', created.id, `Added menu item "${created.name}"`, null, { name: created.name, dinePricePaise: created.dinePricePaise });
    return clone(created);
  },

  async toggleMenuItemAvailability(id: string): Promise<MenuItem> {
    await delay(80);
    const idx = store.menuItems.findIndex((m) => m.id === id);
    if (idx === -1) throw new Error('Menu item not found');
    const prev = store.menuItems[idx];
    const updated = { ...prev, isAvailable: !prev.isAvailable, updatedAt: new Date().toISOString() };
    store.menuItems[idx] = updated;
    store.recordAudit(
      'UPDATE',
      'menu_items',
      updated.id,
      `Marked "${updated.name}" as ${updated.isAvailable ? 'available' : 'unavailable'}`,
      { isAvailable: prev.isAvailable },
      { isAvailable: updated.isAvailable }
    );
    return clone(updated);
  },

  async deleteMenuItem(id: string): Promise<void> {
    await delay();
    const existing = store.menuItems.find((m) => m.id === id);
    store.menuItems = store.menuItems.filter((m) => m.id !== id);
    if (existing) {
      store.recordAudit('DELETE', 'menu_items', id, `Removed menu item "${existing.name}"`, { name: existing.name }, null);
    }
  },

  // Combos
  async getCombos(): Promise<Combo[]> {
    await delay();
    return clone(store.combos);
  },

  async saveCombo(payload: Omit<Combo, 'id' | 'updatedAt'> & { id?: string }): Promise<Combo> {
    await delay();
    const nowIso = new Date().toISOString();
    if (payload.id) {
      const idx = store.combos.findIndex((c) => c.id === payload.id);
      if (idx === -1) throw new Error('Combo not found');
      const prev = store.combos[idx];
      const updated: Combo = { ...prev, ...payload, id: prev.id, updatedAt: nowIso };
      store.combos[idx] = updated;
      store.recordAudit('UPDATE', 'combos', updated.id, `Updated combo "${updated.name}"`, { comboPricePaise: prev.comboPricePaise }, { comboPricePaise: updated.comboPricePaise });
      return clone(updated);
    }
    const created: Combo = { ...payload, id: `combo-${Date.now()}`, updatedAt: nowIso };
    store.combos.unshift(created);
    store.recordAudit('INSERT', 'combos', created.id, `Created combo "${created.name}"`, null, { name: created.name, comboPricePaise: created.comboPricePaise });
    return clone(created);
  },

  async toggleComboAvailability(id: string): Promise<Combo> {
    await delay(80);
    const idx = store.combos.findIndex((c) => c.id === id);
    if (idx === -1) throw new Error('Combo not found');
    const prev = store.combos[idx];
    const updated = { ...prev, isAvailable: !prev.isAvailable, updatedAt: new Date().toISOString() };
    store.combos[idx] = updated;
    store.recordAudit('UPDATE', 'combos', updated.id, `Toggled combo "${updated.name}" to ${updated.isAvailable ? 'available' : 'unavailable'}`, { isAvailable: prev.isAvailable }, { isAvailable: updated.isAvailable });
    return clone(updated);
  },

  // Promotions
  async getPromotions(): Promise<Promotion[]> {
    await delay();
    return clone(store.promotions);
  },

  async savePromotion(payload: Omit<Promotion, 'id' | 'usedCount'> & { id?: string }): Promise<Promotion> {
    await delay();
    const normalizedCode = payload.code.trim().toUpperCase();
    const duplicate = store.promotions.find((p) => p.code === normalizedCode && p.id !== payload.id);
    if (duplicate) {
      throw new Error(`Promo code "${normalizedCode}" already exists`);
    }
    if (payload.id) {
      const idx = store.promotions.findIndex((p) => p.id === payload.id);
      if (idx === -1) throw new Error('Promotion not found');
      const prev = store.promotions[idx];
      const updated: Promotion = { ...prev, ...payload, id: prev.id, code: normalizedCode };
      store.promotions[idx] = updated;
      store.recordAudit('UPDATE', 'promotions', updated.id, `Updated promotion ${updated.code}`, { isActive: prev.isActive }, { isActive: updated.isActive });
      return clone(updated);
    }
    const created: Promotion = { ...payload, id: `promo-${Date.now()}`, code: normalizedCode, usedCount: 0 };
    store.promotions.unshift(created);
    store.recordAudit('INSERT', 'promotions', created.id, `Created promotion ${created.code}`, null, { code: created.code });
    return clone(created);
  },

  async togglePromotionStatus(id: string): Promise<Promotion> {
    await delay(80);
    const idx = store.promotions.findIndex((p) => p.id === id);
    if (idx === -1) throw new Error('Promotion not found');
    const prev = store.promotions[idx];
    const updated = { ...prev, isActive: !prev.isActive };
    store.promotions[idx] = updated;
    store.recordAudit('UPDATE', 'promotions', updated.id, `${updated.isActive ? 'Activated' : 'Deactivated'} promotion ${updated.code}`, { isActive: prev.isActive }, { isActive: updated.isActive });
    return clone(updated);
  },

  // POS & Billing
  async getPosContext(): Promise<{ items: MenuItem[]; bills: AdminBill[]; settings: CafeSettings }> {
    await delay();
    return {
      items: clone(store.menuItems.filter((i) => i.isAvailable)),
      bills: clone(store.bills).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
      settings: clone(store.settings),
    };
  },

  async createPosBill(payload: {
    customerName: string;
    orderType: OrderType;
    paymentMethod: Extract<PaymentMethod, 'cash' | 'upi'>;
    discountPaise: number;
    items: Array<{ menuItemId: string; name: string; quantity: number; unitPricePaise: number }>;
  }): Promise<AdminBill> {
    await delay(150);
    const subtotalPaise = payload.items.reduce((sum, i) => sum + i.unitPricePaise * i.quantity, 0);
    const discountPaise = Math.min(payload.discountPaise, subtotalPaise);
    const taxable = Math.max(0, subtotalPaise - discountPaise);
    const taxRate = store.settings.billing.taxPercent / 100;
    const taxPaise = Math.round(taxable * taxRate);
    const totalPaise = taxable + taxPaise;
    const nowIso = new Date().toISOString();
    const dateStamp = nowIso.slice(0, 10).replace(/-/g, '');
    const seq = String(store.bills.length + 48).padStart(4, '0');
    const billNumber = `${store.settings.billing.billPrefix}-${dateStamp}-${seq}`;

    const bill: AdminBill = {
      id: `bill-${Date.now()}`,
      billNumber,
      orderId: null,
      customerName: payload.customerName.trim() || 'Walk-in Guest',
      orderType: payload.orderType,
      status: 'paid',
      paymentMethod: payload.paymentMethod,
      paidAt: nowIso,
      subtotalPaise,
      discountPaise,
      taxPaise,
      totalPaise,
      createdAt: nowIso,
      items: payload.items.map((i) => ({
        name: i.name,
        quantity: i.quantity,
        unitPricePaise: i.unitPricePaise,
        lineTotalPaise: i.unitPricePaise * i.quantity,
      })),
    };

    store.bills.unshift(bill);
    store.recordAudit(
      'BILL_CREATED',
      'bills',
      bill.id,
      `Created POS bill ${bill.billNumber} (${payload.paymentMethod.toUpperCase()} ${(totalPaise / 100).toFixed(2)})`,
      null,
      { billNumber: bill.billNumber, totalPaise, paymentMethod: payload.paymentMethod }
    );
    return clone(bill);
  },

  // Expenses
  async getExpenses(): Promise<Expense[]> {
    await delay();
    return clone(store.expenses).sort((a, b) => new Date(b.expenseDate).getTime() - new Date(a.expenseDate).getTime());
  },

  async createExpense(payload: Omit<Expense, 'id' | 'recordedBy' | 'createdAt'>): Promise<Expense> {
    await delay();
    const created: Expense = {
      ...payload,
      id: `exp-${Date.now()}`,
      recordedBy: 'Abhishek Yadav',
      createdAt: new Date().toISOString(),
    };
    store.expenses.unshift(created);
    store.recordAudit('INSERT', 'expenses', created.id, `Recorded expense "${created.title}"`, null, { category: created.category, amountPaise: created.amountPaise });
    return clone(created);
  },

  async deleteExpense(id: string): Promise<void> {
    await delay();
    const existing = store.expenses.find((e) => e.id === id);
    store.expenses = store.expenses.filter((e) => e.id !== id);
    if (existing) {
      store.recordAudit('DELETE', 'expenses', id, `Deleted expense "${existing.title}"`, { amountPaise: existing.amountPaise }, null);
    }
  },

  // Refunds
  async getRefunds(): Promise<Refund[]> {
    await delay();
    return clone(store.refunds).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  // Reviews
  async getReviews(): Promise<CustomerReview[]> {
    await delay();
    return clone(store.reviews).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  async updateReviewModeration(id: string, status: ReviewStatus, reply?: string | null): Promise<CustomerReview> {
    await delay();
    const idx = store.reviews.findIndex((r) => r.id === id);
    if (idx === -1) throw new Error('Review not found');
    const prev = store.reviews[idx];
    const updated: CustomerReview = {
      ...prev,
      status,
      reply: reply !== undefined ? reply : prev.reply,
    };
    store.reviews[idx] = updated;
    store.recordAudit('UPDATE', 'reviews', updated.id, `Updated review by ${updated.customerName} (${status})`, { status: prev.status }, { status });
    return clone(updated);
  },

  // Audit Logs
  async getAuditLogs(): Promise<AuditLogEntry[]> {
    await delay();
    return clone(store.auditLogs).sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  },

  // Settings
  async getSettings(): Promise<CafeSettings> {
    await delay();
    return clone(store.settings);
  },

  async updateSettings(next: CafeSettings): Promise<CafeSettings> {
    await delay(150);
    store.settings = clone(next);
    store.recordAudit('SETTINGS_UPDATE', 'cafe_settings', 'default', 'Updated cafe configuration settings', null, { cafeName: next.profile.cafeName, isOpen: next.hours.isOpen });
    return clone(store.settings);
  },
};

