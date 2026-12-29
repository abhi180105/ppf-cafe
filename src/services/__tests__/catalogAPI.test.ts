import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import {
  paiseToRupees,
  normalizePublicCategory,
  normalizePublicMenuItem,
  normalizePublicCombo,
  normalizePublicPromotion,
  normalizePublicCatalog,
  fetchPublicCatalog,
} from '@/services/catalogAPI';

describe('Storefront catalog feature flag', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('defaults USE_SUPABASE_CATALOG to false when unset', async () => {
    vi.stubEnv('VITE_STOREFRONT_SUPABASE_CATALOG', '');
    vi.resetModules();
    const mod = await import('@/services/catalogAPI');
    expect(mod.USE_SUPABASE_CATALOG).toBe(false);
  });

  it('enables USE_SUPABASE_CATALOG when VITE_STOREFRONT_SUPABASE_CATALOG is "true"', async () => {
    vi.stubEnv('VITE_STOREFRONT_SUPABASE_CATALOG', 'true');
    vi.resetModules();
    const mod = await import('@/services/catalogAPI');
    expect(mod.USE_SUPABASE_CATALOG).toBe(true);
  });
});

describe('Storefront catalog normalizers', () => {
  it('converts paise to rupees exactly once', () => {
    expect(paiseToRupees(8000)).toBe(80);
    expect(paiseToRupees(12550)).toBe(125.5);
    expect(paiseToRupees(0)).toBe(0);
    expect(paiseToRupees(null)).toBe(0);
  });

  it('normalizes category and handles missing optional description', () => {
    expect(normalizePublicCategory({ id: 'cat-1', name: 'PASTA', display_order: 1 })).toEqual({
      id: 'cat-1',
      name: 'PASTA',
      description: '',
      displayOrder: 1,
    });
    expect(normalizePublicCategory(null)).toBeNull();
  });

  it('normalizes menu item with paise conversion and default image/description', () => {
    const item = normalizePublicMenuItem({
      id: 'item-1',
      category_id: 'cat-1',
      category: 'PASTA',
      name: 'White Sauce Pasta',
      type: 'veg',
      dine_price_paise: 8000,
      delivery_price_paise: 9000,
      availability: false,
      deliverable: true,
      image: null,
      description: null,
    });

    expect(item).toEqual({
      id: 'item-1',
      categoryId: 'cat-1',
      category: 'PASTA',
      name: 'White Sauce Pasta',
      type: 'veg',
      dinePrice: 80,
      deliveryPrice: 90,
      availability: false,
      deliverable: true,
      image: '/items/burger.jpg',
      description: '',
    });
  });

  it('normalizes combo with paise conversion and combo items', () => {
    const combo = normalizePublicCombo({
      id: 'combo-1',
      name: 'Pasta Combo',
      description: null,
      regular_price_paise: 15000,
      combo_price_paise: 12000,
      savings_paise: 3000,
      image: '',
      items: [
        { menu_item_id: 'item-1', quantity: 1, name: 'White Sauce Pasta', dine_price_paise: 8000, delivery_price_paise: 9000 },
      ],
    });

    expect(combo?.regularPrice).toBe(150);
    expect(combo?.comboPrice).toBe(120);
    expect(combo?.savings).toBe(30);
    expect(combo?.image).toBe('/items/burger.jpg');
    expect(combo?.items[0].dinePrice).toBe(80);
  });

  it('normalizes percent (basis points) and fixed (paise) promotions', () => {
    const pct = normalizePublicPromotion({
      id: 'p1',
      code: 'SAVE10',
      title: '10% Off',
      discount_type: 'percent',
      discount_value: 1000,
      min_order_paise: 20000,
    });
    expect(pct?.discountValue).toBe(10);
    expect(pct?.minOrder).toBe(200);

    const fixed = normalizePublicPromotion({
      id: 'p2',
      code: 'FLAT50',
      title: '₹50 Off',
      discount_type: 'fixed',
      discount_value: 5000,
      min_order_paise: 25000,
    });
    expect(fixed?.discountValue).toBe(50);
    expect(fixed?.minOrder).toBe(250);
  });

  it('handles empty catalog responses cleanly', () => {
    const empty = normalizePublicCatalog({
      success: true,
      data: { categories: [], menu: [], combos: [], promotions: [], settings: null },
    });
    expect(empty).toEqual({
      categories: [],
      menu: [],
      combos: [],
      promos: [],
      settings: null,
    });
  });
});

describe('fetchPublicCatalog request handling', () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('deduplicates concurrent calls to avoid duplicate network requests', async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({
        success: true,
        data: {
          categories: [{ id: 'c1', name: 'BURGER', display_order: 1 }],
          menu: [{ id: 'm1', category: 'BURGER', name: 'Classic Burger', type: 'veg', dine_price_paise: 10000, delivery_price_paise: 12000 }],
          combos: [],
          promotions: [],
          settings: { is_open: true, open_time: '10:00', close_time: '23:00' },
        },
      }),
    });

    const [a, b] = await Promise.all([fetchPublicCatalog(), fetchPublicCatalog()]);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(a.menu[0].dinePrice).toBe(100);
    expect(b.categories[0].name).toBe('BURGER');
  });

  it('throws readable error on API failure', async () => {
    fetchMock.mockResolvedValue({
      ok: false,
      status: 503,
      statusText: 'Service Unavailable',
    });

    await expect(fetchPublicCatalog({ force: true })).rejects.toThrow('HTTP 503: Service Unavailable');
  });
});

