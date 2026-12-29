export const USE_SUPABASE_CATALOG: boolean;
export const USE_SUPABASE_ORDERS: boolean;

export interface PublicCategory {
  id: string;
  name: string;
  description: string;
  displayOrder: number;
}

export interface PublicMenuItem {
  id: string;
  categoryId?: string;
  category: string;
  name: string;
  type: string;
  dinePrice: number;
  deliveryPrice: number;
  availability: boolean;
  deliverable: boolean;
  image: string;
  description: string;
}

export interface PublicComboItem {
  menuItemId: string;
  quantity: number;
  name: string;
  dinePrice: number;
  deliveryPrice: number;
}

export interface PublicCombo {
  id: string;
  name: string;
  description: string;
  regularPrice: number;
  comboPrice: number;
  savings: number;
  image: string;
  items: PublicComboItem[];
}

export interface PublicPromotion {
  id: string;
  code: string;
  title: string;
  description: string;
  discountType: string;
  discountValue: number;
  minOrder: number;
  validFrom: string | null;
  validTo: string | null;
}

export interface PublicSettings {
  isOpen: boolean;
  openTime: string;
  closeTime: string;
  timezone: string;
  latitude: number | null;
  longitude: number | null;
  deliveryRadiusKm: number | null;
  whatsappNumber: string | null;
}

export interface PublicCatalog {
  categories: PublicCategory[];
  menu: PublicMenuItem[];
  combos: PublicCombo[];
  promos: PublicPromotion[];
  settings: PublicSettings | null;
}

export function paiseToRupees(paise: number | null | undefined): number;
export function normalizePublicCategory(raw: Record<string, unknown> | null | undefined): PublicCategory | null;
export function normalizePublicMenuItem(raw: Record<string, unknown> | null | undefined): PublicMenuItem | null;
export function normalizePublicCombo(raw: Record<string, unknown> | null | undefined): PublicCombo | null;
export function normalizePublicPromotion(raw: Record<string, unknown> | null | undefined): PublicPromotion | null;
export function normalizePublicSettings(raw: Record<string, unknown> | null | undefined): PublicSettings | null;
export function normalizePublicCatalog(payload: unknown): PublicCatalog;
export function fetchPublicCatalog(options?: { force?: boolean }): Promise<PublicCatalog>;
export function generateIdempotencyKey(): string;
export interface RecentOrderEntry {
  orderNumber: string;
  trackingToken?: string;
  total: number;
  createdAt: string;
  itemsSummary?: string;
  orderType?: string;
  paymentMethod?: string;
}

export function loadRecentOrderTracks(): RecentOrderEntry[];
export function saveRecentOrderTrack(entry: RecentOrderEntry): void;
export function placeSupabaseOrder(orderPayload: Record<string, unknown>): Promise<{
  success: boolean;
  orderId: string;
  orderUuid: string;
  trackingToken: string;
  subtotal: number;
  discount: number;
  total: number;
  paymentMethodRequested: string;
  paymentStatus: string;
}>;
export function trackSupabaseOrder(token: string): Promise<{
  orderNumber: string;
  status: string;
  orderType: string;
  orderMode: string;
  scheduledFor: string | null;
  subtotal: number;
  discount: number;
  total: number;
  paymentMethodRequested: string;
  paymentStatus: string;
  paymentNote: string;
  createdAt: string;
  updatedAt: string;
  confirmedAt: string | null;
  completedAt: string | null;
  items: Array<{ name: string; quantity: number; unitPrice: number; lineTotal: number; isCombo: boolean }>;
}>;

