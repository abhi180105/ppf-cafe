// Admin API Service
// Communicates with Netlify Functions for admin operations

import { supabase } from '@/services/supabase';
import {
  normalizeAuditLog,
  normalizeBill,
  normalizeCafeSettings,
  normalizeCombo,
  normalizeDashboardData,
  normalizeExpense,
  normalizeMenuCategory,
  normalizeMenuItem,
  normalizeOrder,
  normalizePromotion,
  normalizeRefund,
  normalizeReview,
} from './normalizers';

const API_BASE = '/.netlify/functions/admin';

async function adminFetch(endpoint: string, options: RequestInit = {}): Promise<Response> {
  const { data: { session } } = await supabase.auth.getSession();
  const accessToken = session?.access_token;

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...(options.headers as Record<string, string> || {}),
  };

  if (accessToken) {
    headers['Authorization'] = `Bearer ${accessToken}`;
  } else {
    throw new Error('AUTH_REQUIRED');
  }

  const response = await fetch(`${API_BASE}${endpoint}`, {
    ...options,
    headers,
  });

  if (response.status === 401) {
    await supabase.auth.signOut();
    if (typeof window !== 'undefined' && window.location.pathname !== '/admin/login') {
      window.location.href = '/admin/login';
    }
    throw new Error('Session expired');
  }

  if (response.status === 403) {
    throw new Error('FORBIDDEN');
  }

  return response;
}

export function extractApiErrorMessage(res: unknown, fallback: string): string {
  if (res && typeof res === 'object') {
    const record = res as { message?: unknown; error?: { message?: unknown } };
    if (typeof record.error?.message === 'string' && record.error.message.trim().length > 0) {
      return record.error.message;
    }
    if (typeof record.message === 'string' && record.message.trim().length > 0) {
      return record.message;
    }
  }
  return fallback;
}

export function isConflictApiResponse(res: unknown): boolean {
  if (!res || typeof res !== 'object') return false;
  const record = res as { error?: { code?: unknown; statusCode?: unknown } };
  return record.error?.code === 'CONFLICT' || record.error?.statusCode === 409;
}

export const adminApi = {
  getDashboardStats: async () => {
    const json = await adminFetch('/dashboard').then(r => r.json());
    if (json?.success && json.data) {
      return { ...json, data: normalizeDashboardData(json.data) };
    }
    return json;
  },

  getOrders: async function(params?: Record<string, string | number | boolean | undefined>) {
    const query = new URLSearchParams();
    if (params) Object.entries(params).forEach(([k, v]) => v !== undefined && query.append(k, String(v)));
    const json = await adminFetch(`/orders?${query.toString()}`).then(r => r.json());
    if (json?.success && json.data && Array.isArray(json.data.orders)) {
      return {
        ...json,
        data: {
          ...json.data,
          orders: json.data.orders.map((o: Record<string, unknown>) => normalizeOrder(o)),
        },
      };
    }
    return json;
  },
  getOrder: async function(id: string) {
    const json = await adminFetch(`/orders/${id}`).then(r => r.json());
    if (json?.success && json.data?.order) {
      return {
        ...json,
        data: {
          ...json.data,
          order: normalizeOrder(json.data.order),
        },
      };
    }
    return json;
  },
  updateOrderStatus: async function(id: string, status: string) {
    const json = await adminFetch(`/orders/${id}/status`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }).then(r => r.json());
    if (json?.success && json.data?.order) {
      return {
        ...json,
        data: {
          ...json.data,
          order: normalizeOrder(json.data.order),
        },
      };
    }
    return json;
  },
  confirmOrderPayment: function(
    id: string,
    payload: { method: 'cash' | 'upi'; amount_paise: number; reference?: string }
  ) {
    return adminFetch(`/orders/${id}/confirm-payment`, {
      method: 'POST',
      body: JSON.stringify(payload),
    }).then(r => r.json());
  },

  getMenuCategories: async () => {
    const json = await adminFetch('/menu/categories').then(r => r.json());
    if (json?.success && Array.isArray(json.data?.categories)) {
      return {
        ...json,
        data: {
          ...json.data,
          categories: json.data.categories.map((c: Record<string, unknown>) => normalizeMenuCategory(c)),
        },
      };
    }
    return json;
  },
  createMenuCategory: async function(data: Record<string, unknown>) {
    const json = await adminFetch('/menu/categories', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.category) {
      return { ...json, data: { ...json.data, category: normalizeMenuCategory(json.data.category) } };
    }
    return json;
  },
  updateMenuCategory: async function(id: string, data: Record<string, unknown>) {
    const json = await adminFetch(`/menu/categories/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.category) {
      return { ...json, data: { ...json.data, category: normalizeMenuCategory(json.data.category) } };
    }
    return json;
  },
  deleteMenuCategory: function(id: string) {
    return adminFetch(`/menu/categories/${id}`, { method: 'DELETE' }).then(r => r.json());
  },

  getMenuItems: async function(params?: Record<string, string | number | boolean | undefined>) {
    const query = new URLSearchParams();
    if (params) Object.entries(params).forEach(([k, v]) => v !== undefined && query.append(k, String(v)));
    const qs = query.toString();
    const json = await adminFetch(`/menu/items${qs ? `?${qs}` : ''}`).then(r => r.json());
    if (json?.success && Array.isArray(json.data?.items)) {
      return {
        ...json,
        data: {
          ...json.data,
          items: json.data.items.map((i: Record<string, unknown>) => normalizeMenuItem(i)),
        },
      };
    }
    return json;
  },
  createMenuItem: async function(data: Record<string, unknown>) {
    const json = await adminFetch('/menu/items', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.item) {
      return { ...json, data: { ...json.data, item: normalizeMenuItem(json.data.item) } };
    }
    return json;
  },
  updateMenuItem: async function(id: string, data: Record<string, unknown>) {
    const json = await adminFetch(`/menu/items/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.item) {
      return { ...json, data: { ...json.data, item: normalizeMenuItem(json.data.item) } };
    }
    return json;
  },
  deleteMenuItem: function(id: string) {
    return adminFetch(`/menu/items/${id}`, { method: 'DELETE' }).then(r => r.json());
  },

  getCombos: async () => {
    const json = await adminFetch('/combos').then(r => r.json());
    if (json?.success && Array.isArray(json.data?.combos)) {
      return {
        ...json,
        data: {
          ...json.data,
          combos: json.data.combos.map((c: Record<string, unknown>) => normalizeCombo(c)),
        },
      };
    }
    return json;
  },
  createCombo: async function(data: Record<string, unknown>) {
    const json = await adminFetch('/combos', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.combo) {
      return { ...json, data: { ...json.data, combo: normalizeCombo(json.data.combo) } };
    }
    return json;
  },
  updateCombo: async function(id: string, data: Record<string, unknown>) {
    const json = await adminFetch(`/combos/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.combo) {
      return { ...json, data: { ...json.data, combo: normalizeCombo(json.data.combo) } };
    }
    return json;
  },
  deleteCombo: function(id: string) {
    return adminFetch(`/combos/${id}`, { method: 'DELETE' }).then(r => r.json());
  },

  getPromotions: async () => {
    const json = await adminFetch('/promotions').then(r => r.json());
    if (json?.success && Array.isArray(json.data?.promotions)) {
      return {
        ...json,
        data: {
          ...json.data,
          promotions: json.data.promotions.map((p: Record<string, unknown>) => normalizePromotion(p)),
        },
      };
    }
    return json;
  },
  createPromotion: async function(data: Record<string, unknown>) {
    const json = await adminFetch('/promotions', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.promotion) {
      return { ...json, data: { ...json.data, promotion: normalizePromotion(json.data.promotion) } };
    }
    return json;
  },
  updatePromotion: async function(id: string, data: Record<string, unknown>) {
    const json = await adminFetch(`/promotions/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.promotion) {
      return { ...json, data: { ...json.data, promotion: normalizePromotion(json.data.promotion) } };
    }
    return json;
  },
  deletePromotion: function(id: string) {
    return adminFetch(`/promotions/${id}`, { method: 'DELETE' }).then(r => r.json());
  },

  getBills: async function(params?: Record<string, string | number | boolean | undefined>) {
    const query = new URLSearchParams();
    if (params) Object.entries(params).forEach(([k, v]) => v !== undefined && query.append(k, String(v)));
    const qs = query.toString();
    const json = await adminFetch(`/bills${qs ? `?${qs}` : ''}`).then(r => r.json());
    if (json?.success && Array.isArray(json.data?.bills)) {
      return {
        ...json,
        data: {
          ...json.data,
          bills: json.data.bills.map((b: Record<string, unknown>) => normalizeBill(b)),
        },
      };
    }
    return json;
  },
  getBill: async function(id: string) {
    const json = await adminFetch(`/bills/${id}`).then(r => r.json());
    if (json?.success && json.data?.bill) {
      return { ...json, data: { ...json.data, bill: normalizeBill(json.data.bill) } };
    }
    return json;
  },
  createBill: async function(data: Record<string, unknown>) {
    const json = await adminFetch('/bills', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.bill) {
      return { ...json, data: { ...json.data, bill: normalizeBill(json.data.bill) } };
    }
    return json;
  },
  voidBill: async function(id: string, reason: string) {
    const json = await adminFetch(`/bills/${id}/void`, { method: 'POST', body: JSON.stringify({ reason }) }).then(r => r.json());
    if (json?.success && json.data?.bill) {
      return { ...json, data: { ...json.data, bill: normalizeBill(json.data.bill) } };
    }
    return json;
  },

  getPayments: function(params?: Record<string, string | number | boolean | undefined>) { const p = new URLSearchParams(); if (params) Object.entries(params).forEach(([k, v]) => v && p.append(k, String(v))); return adminFetch(`/payments?${p.toString()}`).then(r => r.json()); },
  createPayment: function(data: any) { return adminFetch('/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) }).then(r => r.json()); },

  createRefund: async function(data: Record<string, unknown>) {
    return adminFetch('/refunds', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json());
  },
  getRefunds: async function() {
    const json = await adminFetch('/refunds').then(r => r.json());
    if (json?.success && Array.isArray(json.data?.refunds)) {
      return {
        ...json,
        data: { ...json.data, refunds: json.data.refunds.map((r: Record<string, unknown>) => normalizeRefund(r)) },
      };
    }
    return json;
  },

  getExpenses: async function(params?: Record<string, string | number | boolean | undefined>) {
    const p = new URLSearchParams();
    if (params) Object.entries(params).forEach(([k, v]) => v !== undefined && p.append(k, String(v)));
    const qs = p.toString();
    const json = await adminFetch(`/expenses${qs ? `?${qs}` : ''}`).then(r => r.json());
    if (json?.success && Array.isArray(json.data?.expenses)) {
      return {
        ...json,
        data: { ...json.data, expenses: json.data.expenses.map((e: Record<string, unknown>) => normalizeExpense(e)) },
      };
    }
    return json;
  },
  createExpense: async function(data: Record<string, unknown>) {
    const json = await adminFetch('/expenses', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.expense) {
      return { ...json, data: { ...json.data, expense: normalizeExpense(json.data.expense) } };
    }
    return json;
  },
  updateExpense: async function(id: string, data: Record<string, unknown>) {
    const json = await adminFetch(`/expenses/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.expense) {
      return { ...json, data: { ...json.data, expense: normalizeExpense(json.data.expense) } };
    }
    return json;
  },
  deleteExpense: function(id: string) {
    return adminFetch(`/expenses/${id}`, { method: 'DELETE' }).then(r => r.json());
  },
  getExpenseCategories: () => adminFetch('/expenses/categories').then(r => r.json()),

  getReviews: async function(params?: Record<string, string | number | boolean | undefined>) {
    const p = new URLSearchParams();
    if (params) Object.entries(params).forEach(([k, v]) => v && p.append(k, String(v)));
    const qs = p.toString();
    const json = await adminFetch(`/reviews${qs ? `?${qs}` : ''}`).then(r => r.json());
    if (json?.success && Array.isArray(json.data?.reviews)) {
      return {
        ...json,
        data: { ...json.data, reviews: json.data.reviews.map((r: Record<string, unknown>) => normalizeReview(r)) },
      };
    }
    return json;
  },
  updateReview: async function(id: string, data: Record<string, unknown>) {
    const json = await adminFetch(`/reviews/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.review) {
      return { ...json, data: { ...json.data, review: normalizeReview(json.data.review) } };
    }
    return json;
  },

  getAuditLogs: async function(params?: Record<string, string | number | boolean | undefined>) {
    const p = new URLSearchParams();
    if (params) Object.entries(params).forEach(([k, v]) => v && p.append(k, String(v)));
    const qs = p.toString();
    const json = await adminFetch(`/audit-logs${qs ? `?${qs}` : ''}`).then(r => r.json());
    if (json?.success && Array.isArray(json.data?.logs)) {
      return {
        ...json,
        data: { ...json.data, logs: json.data.logs.map((l: Record<string, unknown>) => normalizeAuditLog(l)) },
      };
    }
    return json;
  },

  getCafeSettings: async () => {
    const json = await adminFetch('/settings/cafe').then(r => r.json());
    if (json?.success && json.data?.settings) {
      return { ...json, data: { ...json.data, settings: normalizeCafeSettings(json.data.settings) } };
    }
    return json;
  },
  updateCafeSettings: async function(data: Record<string, unknown>) {
    const json = await adminFetch('/settings/cafe', { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json());
    if (json?.success && json.data?.settings) {
      return { ...json, data: { ...json.data, settings: normalizeCafeSettings(json.data.settings) } };
    }
    return json;
  },

  getInventoryItems: () => adminFetch('/inventory').then(r => r.json()),
  createInventoryItem: (data: Record<string, unknown>) =>
    adminFetch('/inventory', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json()),
  updateInventoryItem: (id: string, data: Record<string, unknown>) =>
    adminFetch(`/inventory/${id}`, { method: 'PATCH', body: JSON.stringify(data) }).then(r => r.json()),
  getInventoryMovements: (inventoryItemId?: string) =>
    adminFetch(`/inventory/movements${inventoryItemId ? `?inventory_item_id=${inventoryItemId}` : ''}`).then(r => r.json()),
  recordInventoryMovement: (data: Record<string, unknown>) =>
    adminFetch('/inventory/movements', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json()),
  getInventoryRecipes: () => adminFetch('/inventory/recipes').then(r => r.json()),
  upsertInventoryRecipe: (data: Record<string, unknown>) =>
    adminFetch('/inventory/recipes', { method: 'POST', body: JSON.stringify(data) }).then(r => r.json()),
  deleteInventoryRecipe: (id: string) =>
    adminFetch(`/inventory/recipes/${id}`, { method: 'DELETE' }).then(r => r.json()),

  getOwnerReports: (params?: { from?: string; to?: string; timezone?: string }) => {
    const p = new URLSearchParams();
    if (params?.from) p.append('from', params.from);
    if (params?.to) p.append('to', params.to);
    if (params?.timezone) p.append('timezone', params.timezone);
    const qs = p.toString();
    return adminFetch(`/reports${qs ? `?${qs}` : ''}`).then(r => r.json());
  },
  exportReportCsv: async (type: 'sales' | 'orders' | 'expenses' | 'payments' | 'inventory', from?: string, to?: string) => {
    const p = new URLSearchParams({ type });
    if (from) p.append('from', from);
    if (to) p.append('to', to);
    const res = await adminFetch(`/reports/export?${p.toString()}`);
    if (!res.ok) throw new Error('Failed to export CSV');
    return res.text();
  },

  verifySession: () => adminFetch('/verify-session').then(r => r.json()),
  login: function(email: string, password: string) { return adminFetch('/login', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, password }) }).then(r => r.json()); },
  logout: function() { return adminFetch('/logout', { method: 'POST' }).then(r => r.json()); },
};
export const adminApiTest = adminApi;
