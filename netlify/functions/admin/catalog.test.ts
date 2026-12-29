import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';
import {
    AdminCategoryCreateSchema,
    AdminComboCreateSchema,
    AdminMenuItemCreateSchema,
    AdminPromotionCreateSchema,
    validate,
} from '../_shared/validation';
import { extractIdFromSubPath, isValidUuid, requireOwnerAuth } from './_auth';

const getUserFromTokenMock = vi.fn();
const isStaffMock = vi.fn();

vi.mock('../_shared/supabase', () => ({
    getSupabaseAdmin: vi.fn(),
    getUserFromToken: (...args: unknown[]) => getUserFromTokenMock(...args),
    isStaff: (...args: unknown[]) => isStaffMock(...args),
}));

describe('Catalog Zod schemas', () => {
    it('validates category create payload', () => {
        const ok = validate(AdminCategoryCreateSchema, { name: 'Pasta', display_order: 1 });
        expect(ok.success).toBe(true);

        const bad = validate(AdminCategoryCreateSchema, { name: '   ' });
        expect(bad.success).toBe(false);
    });

    it('validates menu item create payload and rejects negative price', () => {
        const valid = validate(AdminMenuItemCreateSchema, {
            category_id: '11111111-1111-4111-8111-111111111101',
            name: 'White Sauce Pasta',
            item_type: 'veg',
            dine_price_paise: 8000,
            delivery_price_paise: 9000,
        });
        expect(valid.success).toBe(true);

        const badPrice = validate(AdminMenuItemCreateSchema, {
            category_id: '11111111-1111-4111-8111-111111111101',
            name: 'White Sauce Pasta',
            item_type: 'veg',
            dine_price_paise: 0,
            delivery_price_paise: 9000,
        });
        expect(badPrice.success).toBe(false);
    });

    it('requires at least one item in a combo', () => {
        const bad = validate(AdminComboCreateSchema, {
            name: 'Lunch Combo',
            regular_price_paise: 20000,
            combo_price_paise: 15000,
            items: [],
        });
        expect(bad.success).toBe(false);

        const good = validate(AdminComboCreateSchema, {
            name: 'Lunch Combo',
            regular_price_paise: 20000,
            combo_price_paise: 15000,
            items: [{ menu_item_id: '11111111-1111-4111-8111-111111111101', quantity: 1 }],
        });
        expect(good.success).toBe(true);
    });

    it('validates promotion date range and uppercases code', () => {
        const good = validate(AdminPromotionCreateSchema, {
            code: 'welcome10',
            title: 'Welcome 10%',
            discount_type: 'percent',
            discount_value: 1000,
            valid_from: '2026-12-01T00:00:00Z',
            valid_to: '2026-12-31T23:59:59Z',
        });
        expect(good.success).toBe(true);
        if (good.success) {
            expect(good.data.code).toBe('WELCOME10');
        }

        const badDates = validate(AdminPromotionCreateSchema, {
            code: 'bad',
            title: 'Bad Window',
            discount_type: 'fixed',
            discount_value: 500,
            valid_from: '2026-12-31T00:00:00Z',
            valid_to: '2026-12-01T00:00:00Z',
        });
        expect(badDates.success).toBe(false);
    });
});

describe('Admin catalog auth and routing helpers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('extracts resource IDs and validates UUIDs', () => {
        expect(extractIdFromSubPath('/.netlify/functions/admin/menu/items/11111111-1111-4111-8111-111111111101', '/menu/items')).toBe('11111111-1111-4111-8111-111111111101');
        expect(extractIdFromSubPath('/.netlify/functions/admin/menu/items', '/menu/items')).toBeUndefined();
        expect(isValidUuid('11111111-1111-4111-8111-111111111101')).toBe(true);
        expect(isValidUuid('not-a-uuid')).toBe(false);
    });

    it('returns 401 when missing authorization header', async () => {
        const res = await requireOwnerAuth({ headers: {} } as HandlerEvent, 'corr-1');
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.response.statusCode).toBe(401);
    });

    it('returns 403 when authenticated user is not owner', async () => {
        getUserFromTokenMock.mockResolvedValue({ user: { id: 'u-1' }, error: null });
        isStaffMock.mockResolvedValue(false);

        const res = await requireOwnerAuth({ headers: { authorization: 'Bearer tok' } } as unknown as HandlerEvent, 'corr-2');
        expect(res.ok).toBe(false);
        if (!res.ok) expect(res.response.statusCode).toBe(403);
    });

    it('allows verified owner', async () => {
        getUserFromTokenMock.mockResolvedValue({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValue(true);

        const res = await requireOwnerAuth({ headers: { authorization: 'Bearer owner-tok' } } as unknown as HandlerEvent, 'corr-3');
        expect(res.ok).toBe(true);
    });
});

