// src/services/catalogAPI.js
// Dedicated adapter for reading published catalog data from Netlify Functions + Supabase.

export const USE_SUPABASE_CATALOG =
  import.meta.env.VITE_STOREFRONT_SUPABASE_CATALOG === 'true';

export const USE_SUPABASE_ORDERS =
  import.meta.env.VITE_STOREFRONT_SUPABASE_ORDERS === 'true';

const PUBLIC_MENU_ENDPOINT = '/.netlify/functions/public/get-menu';
const PUBLIC_PLACE_ORDER_ENDPOINT = '/.netlify/functions/public/place-order';
const PUBLIC_TRACK_ORDER_ENDPOINT = '/.netlify/functions/public/track-order';
const RECENT_ORDERS_KEY = 'ppf_recent_orders';

let inFlightCatalogRequest = null;

export function paiseToRupees(paise) {
  const num = Number(paise);
  if (!Number.isFinite(num) || num < 0) return 0;
  return Math.round(num) / 100;
}

export function normalizePublicCategory(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return null;
  return {
    id: String(raw.id || name),
    name,
    description: typeof raw.description === 'string' ? raw.description : '',
    displayOrder: Number.isFinite(Number(raw.display_order ?? raw.displayOrder))
      ? Number(raw.display_order ?? raw.displayOrder)
      : 0,
  };
}

export function normalizePublicMenuItem(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return null;

  const dinePrice =
    raw.dine_price_paise !== undefined
      ? paiseToRupees(raw.dine_price_paise)
      : Number(raw.dinePrice || 0);
  const deliveryPrice =
    raw.delivery_price_paise !== undefined
      ? paiseToRupees(raw.delivery_price_paise)
      : Number(raw.deliveryPrice || 0);

  if (dinePrice <= 0 && deliveryPrice <= 0) return null;

  return {
    id: String(raw.id || ''),
    categoryId: raw.category_id ? String(raw.category_id) : undefined,
    category: typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim() : 'Uncategorized',
    name,
    type: typeof raw.type === 'string' ? raw.type : 'veg',
    dinePrice,
    deliveryPrice,
    availability: raw.availability !== undefined ? Boolean(raw.availability) : true,
    deliverable: raw.deliverable !== undefined ? Boolean(raw.deliverable) : true,
    image: typeof raw.image === 'string' && raw.image.trim() ? raw.image.trim() : '/items/burger.jpg',
    description: typeof raw.description === 'string' ? raw.description : '',
  };
}

export function normalizePublicCombo(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const name = typeof raw.name === 'string' ? raw.name.trim() : '';
  if (!name) return null;

  const regularPrice =
    raw.regular_price_paise !== undefined
      ? paiseToRupees(raw.regular_price_paise)
      : Number(raw.regularPrice || 0);
  const comboPrice =
    raw.combo_price_paise !== undefined
      ? paiseToRupees(raw.combo_price_paise)
      : Number(raw.comboPrice || 0);
  const savings =
    raw.savings_paise !== undefined
      ? paiseToRupees(raw.savings_paise)
      : Math.max(0, regularPrice - comboPrice);

  const rawItems = Array.isArray(raw.items) ? raw.items : [];

  return {
    id: String(raw.id || ''),
    name,
    description: typeof raw.description === 'string' ? raw.description : '',
    regularPrice,
    comboPrice,
    savings,
    image: typeof raw.image === 'string' && raw.image.trim() ? raw.image.trim() : '/items/burger.jpg',
    items: rawItems.map((item) => ({
      menuItemId: String(item.menu_item_id || item.menuItemId || ''),
      quantity: Number(item.quantity || 1),
      name: typeof item.name === 'string' ? item.name : '',
      dinePrice: paiseToRupees(item.dine_price_paise ?? 0),
      deliveryPrice: paiseToRupees(item.delivery_price_paise ?? 0),
    })),
  };
}

export function normalizePublicPromotion(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const code = typeof raw.code === 'string' ? raw.code.trim() : '';
  if (!code) return null;

  const discountType = raw.discount_type || raw.discountType || 'percent';
  const rawDiscount = Number(raw.discount_value ?? raw.discountValue ?? 0);
  const discountValue =
    discountType === 'fixed'
      ? paiseToRupees(rawDiscount)
      : discountType === 'percent' && rawDiscount > 100
        ? Math.round(rawDiscount / 100)
        : rawDiscount;

  return {
    id: String(raw.id || code),
    code,
    title: typeof raw.title === 'string' ? raw.title : code,
    description: typeof raw.description === 'string' ? raw.description : '',
    discountType,
    discountValue,
    minOrder: paiseToRupees(raw.min_order_paise ?? raw.minOrderPaise ?? 0),
    validFrom: raw.valid_from || raw.validFrom || null,
    validTo: raw.valid_to || raw.validTo || null,
  };
}

export function normalizePublicSettings(raw) {
  if (!raw || typeof raw !== 'object') return null;
  return {
    isOpen: Boolean(raw.is_open ?? raw.isOpen ?? true),
    openTime: String(raw.open_time ?? raw.openTime ?? '10:00').slice(0, 5),
    closeTime: String(raw.close_time ?? raw.closeTime ?? '23:00').slice(0, 5),
    timezone: raw.timezone ?? 'Asia/Kolkata',
    latitude: raw.latitude ?? null,
    longitude: raw.longitude ?? null,
    deliveryRadiusKm: raw.delivery_radius_km ?? null,
    whatsappNumber: raw.whatsapp_number ?? null,
  };
}

export function normalizePublicCatalog(payload) {
  const data = payload?.data && typeof payload.data === 'object' ? payload.data : payload;
  if (!data || typeof data !== 'object') {
    throw new Error('Invalid catalog payload');
  }

  const rawCategories = Array.isArray(data.categories) ? data.categories : [];
  const rawMenu = Array.isArray(data.menu) ? data.menu : [];
  const rawCombos = Array.isArray(data.combos) ? data.combos : [];
  const rawPromos = Array.isArray(data.promotions) ? data.promotions : [];

  return {
    categories: rawCategories.map(normalizePublicCategory).filter(Boolean),
    menu: rawMenu.map(normalizePublicMenuItem).filter(Boolean),
    combos: rawCombos.map(normalizePublicCombo).filter(Boolean),
    promos: rawPromos.map(normalizePublicPromotion).filter(Boolean),
    settings: normalizePublicSettings(data.settings),
  };
}

export async function fetchPublicCatalog({ force = false } = {}) {
  if (!force && inFlightCatalogRequest) {
    return inFlightCatalogRequest;
  }

  const request = (async () => {
    const res = await fetch(`${PUBLIC_MENU_ENDPOINT}?active_only=true`, {
      method: 'GET',
      headers: { Accept: 'application/json' },
    });

    if (!res.ok) {
      throw new Error(`HTTP ${res.status}: ${res.statusText}`);
    }

    const json = await res.json();
    if (json && json.success === false) {
      throw new Error(json.error?.message || 'Failed to fetch public catalog');
    }

    return normalizePublicCatalog(json);
  })();

  inFlightCatalogRequest = request;
  try {
    return await request;
  } finally {
    if (inFlightCatalogRequest === request) {
      inFlightCatalogRequest = null;
    }
  }
}

export function generateIdempotencyKey() {
  if (typeof globalThis !== 'undefined' && globalThis.crypto?.randomUUID) {
    return globalThis.crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
    const r = (Math.random() * 16) | 0;
    const v = c === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

export function loadRecentOrderTracks() {
  try {
    const raw = localStorage.getItem(RECENT_ORDERS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveRecentOrderTrack(entry) {
  try {
    const existing = loadRecentOrderTracks().filter((o) =>
      entry.trackingToken
        ? o.trackingToken !== entry.trackingToken
        : !(o.orderNumber === entry.orderNumber && o.createdAt === entry.createdAt)
    );
    const next = [entry, ...existing].slice(0, 20);
    localStorage.setItem(RECENT_ORDERS_KEY, JSON.stringify(next));
  } catch {
    // non-fatal
  }
}

export async function placeSupabaseOrder(orderPayload) {
  const res = await fetch(PUBLIC_PLACE_ORDER_ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify(orderPayload),
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.success === false) {
    throw new Error(json?.error?.message || `HTTP ${res.status}: Failed to place order`);
  }

  const data = json.data || {};
  return {
    success: true,
    orderId: data.order_number || data.order_id,
    orderUuid: data.order_id,
    trackingToken: data.tracking_token,
    subtotal: paiseToRupees(data.subtotal_paise),
    discount: paiseToRupees(data.discount_paise),
    total: paiseToRupees(data.total_paise),
    paymentMethodRequested: data.payment_method_requested || 'cash',
    paymentStatus: data.payment_status || 'unpaid',
  };
}

export async function trackSupabaseOrder(token) {
  const clean = String(token || '').trim();
  if (!clean) throw new Error('Tracking token is required');

  const res = await fetch(`${PUBLIC_TRACK_ORDER_ENDPOINT}?token=${encodeURIComponent(clean)}`, {
    method: 'GET',
    headers: { Accept: 'application/json' },
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.success === false) {
    throw new Error(json?.error?.message || 'Order not found');
  }

  const d = json.data || {};
  return {
    orderNumber: d.order_number,
    status: d.status,
    orderType: d.order_type,
    orderMode: d.order_mode,
    scheduledFor: d.scheduled_for,
    subtotal: paiseToRupees(d.subtotal_paise),
    discount: paiseToRupees(d.discount_paise),
    total: paiseToRupees(d.total_paise),
    paymentMethodRequested: d.payment_method_requested || 'cash',
    paymentStatus: d.payment_status || 'unpaid',
    paymentNote: d.payment_note || 'Payment is not confirmed until the cafe owner verifies Cash or UPI receipt.',
    createdAt: d.created_at,
    updatedAt: d.updated_at,
    confirmedAt: d.confirmed_at,
    completedAt: d.completed_at,
    items: Array.isArray(d.items)
      ? d.items.map((item) => ({
          name: item.name,
          quantity: item.quantity,
          unitPrice: paiseToRupees(item.unit_price_paise),
          lineTotal: paiseToRupees(item.line_total_paise),
          isCombo: Boolean(item.is_combo),
        }))
      : [],
  };
}

