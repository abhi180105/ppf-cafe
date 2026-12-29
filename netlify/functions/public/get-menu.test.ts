import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';

const createChain = (resolvedData: unknown) => {
  const eqCalls: Array<[string, unknown]> = [];
  const chain: Record<string, unknown> = {
    eqCalls,
    select: vi.fn(() => chain),
    order: vi.fn(() => chain),
    range: vi.fn(() => chain),
    eq: vi.fn((col: string, val: unknown) => {
      eqCalls.push([col, val]);
      return chain;
    }),
    lte: vi.fn(() => chain),
    gte: vi.fn(() => chain),
    single: vi.fn(async () => ({ data: resolvedData, error: null })),
    then: (resolve: (value: unknown) => void) =>
      Promise.resolve({ data: resolvedData, error: null, count: Array.isArray(resolvedData) ? resolvedData.length : 0 }).then(resolve),
  };
  return chain;
};

let chains: Record<string, ReturnType<typeof createChain>> = {};

vi.mock('../_shared/supabase', () => ({
  getSupabaseAdmin: vi.fn(() => ({
    from: vi.fn((table: string) => chains[table]),
  })),
}));

describe('public get-menu handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    chains = {
      menu_categories: createChain([
        { id: 'cat-1', name: 'PASTA', description: '', display_order: 1 },
      ]),
      menu_items: createChain([
        {
          id: 'item-1',
          category_id: 'cat-1',
          name: 'White Sauce Pasta',
          item_type: 'veg',
          dine_price_paise: 8000,
          delivery_price_paise: 9000,
          availability: true,
          deliverable: true,
          image: '/items/whitesaucepasta.jpg',
          description: '',
          is_active: true,
          menu_categories: { id: 'cat-1', name: 'PASTA', display_order: 1, is_active: true },
        },
      ]),
      combos: createChain([]),
      promotions: createChain([]),
      cafe_settings: createChain({
        is_open: true,
        open_time: '10:00',
        close_time: '23:00',
        timezone: 'Asia/Kolkata',
        latitude: 28.54,
        longitude: 77.33,
        delivery_radius_km: 2,
        whatsapp_number: '917409945954',
      }),
    };
  });

  it('filters active records only and strips internal fields', async () => {
    const { handler } = await import('./get-menu');
    const res = await handler({ httpMethod: 'GET', queryStringParameters: { active_only: 'true' } } as unknown as HandlerEvent, {} as never);
    expect(res?.statusCode).toBe(200);

    const body = JSON.parse(res!.body);
    expect(body.success).toBe(true);
    expect(body.data.categories).toHaveLength(1);
    expect(body.data.menu).toHaveLength(1);
    expect(body.data.menu[0].source_id).toBeUndefined();
    expect(body.data.menu[0].is_active).toBeUndefined();

    expect(chains.menu_categories.eqCalls).toContainEqual(['is_active', true]);
    expect(chains.menu_items.eqCalls).toContainEqual(['is_active', true]);
    expect(chains.menu_items.eqCalls).toContainEqual(['menu_categories.is_active', true]);
    expect(chains.combos.eqCalls).toContainEqual(['is_active', true]);
  });

  it('rejects non-GET requests with 405', async () => {
    const { handler } = await import('./get-menu');
    const res = await handler({ httpMethod: 'POST' } as unknown as HandlerEvent, {} as never);
    expect(res?.statusCode).toBe(405);
  });
});

