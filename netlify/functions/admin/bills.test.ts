import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';

const getUserFromTokenMock = vi.fn();
const isStaffMock = vi.fn();
const fromMock = vi.fn();

vi.mock('../_shared/supabase', () => ({
    getSupabaseAdmin: vi.fn(() => ({ from: fromMock })),
    getUserFromToken: (...args: unknown[]) => getUserFromTokenMock(...args),
    isStaff: (...args: unknown[]) => isStaffMock(...args),
}));

describe('admin bills handler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('rejects unauthenticated requests with 401', async () => {
        const { handler } = await import('./bills');
        const res = await handler({ httpMethod: 'GET', path: '/.netlify/functions/admin/bills', headers: {} } as unknown as HandlerEvent, {} as never);
        expect(res?.statusCode).toBe(401);
    });

    it('prevents duplicate bill creation for the same order_id with 409', async () => {
        getUserFromTokenMock.mockResolvedValueOnce({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValueOnce(true);

        fromMock.mockImplementation((table: string) => {
            if (table === 'bills') {
                return {
                    select: vi.fn(() => ({
                        eq: vi.fn(() => ({
                            neq: vi.fn(() => ({
                                maybeSingle: vi.fn(async () => ({
                                    data: { id: 'bill-existing', bill_number: 'BILL-20261216-0001' },
                                    error: null,
                                })),
                            })),
                        })),
                    })),
                };
            }
            return {};
        });

        const { handler } = await import('./bills');
        const res = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/bills',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({ order_id: '11111111-1111-4111-8111-111111111101' }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(409);
    });

    it('recalculates walk-in POS bill totals server-side and records payment', async () => {
        getUserFromTokenMock.mockResolvedValueOnce({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValueOnce(true);

        const insertedBills: Record<string, unknown>[] = [];
        const insertedPayments: Record<string, unknown>[] = [];

        fromMock.mockImplementation((table: string) => {
            if (table === 'menu_items') {
                return {
                    select: vi.fn(() => ({
                        in: vi.fn(async () => ({
                            data: [
                                {
                                    id: '22222222-2222-4222-8222-222222222201',
                                    name: 'White Sauce Pasta',
                                    dine_price_paise: 8000,
                                    delivery_price_paise: 9000,
                                    is_active: true,
                                    availability: true,
                                },
                            ],
                            error: null,
                        })),
                    })),
                };
            }
            if (table === 'bills') {
                return {
                    insert: vi.fn((row: Record<string, unknown>) => {
                        insertedBills.push(row);
                        return {
                            select: vi.fn(() => ({
                                single: vi.fn(async () => ({
                                    data: { id: 'bill-new', bill_number: 'BILL-20261216-0002', ...row },
                                    error: null,
                                })),
                            })),
                        };
                    }),
                    select: vi.fn(() => ({
                        eq: vi.fn(() => ({
                            single: vi.fn(async () => ({
                                data: { id: 'bill-new', bill_number: 'BILL-20261216-0002', ...insertedBills[0], bill_items: [], payments: [] },
                                error: null,
                            })),
                        })),
                    })),
                };
            }
            if (table === 'bill_items') {
                return { insert: vi.fn(async () => ({ error: null })) };
            }
            if (table === 'payments') {
                return {
                    insert: vi.fn(async (row: Record<string, unknown>) => {
                        insertedPayments.push(row);
                        return { error: null };
                    }),
                };
            }
            return {};
        });

        const { handler } = await import('./bills');
        const res = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/bills',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({
                    customer_name: 'Walk-in',
                    order_type: 'dine_in',
                    payment_method: 'upi',
                    discount_paise: 0,
                    tax_percent: 5,
                    mark_paid: true,
                    items: [{ menu_item_id: '22222222-2222-4222-8222-222222222201', quantity: 2 }],
                }),
            } as unknown as HandlerEvent,
            {} as never
        );

        expect(res?.statusCode).toBe(201);
        expect(insertedBills[0].subtotal_paise).toBe(16000);
        expect(insertedBills[0].tax_paise).toBe(800);
        expect(insertedBills[0].total_paise).toBe(16800);
        expect(insertedPayments[0].confirmed_by).toBe('owner-1');
        expect(insertedPayments[0].amount_paise).toBe(16800);
    });
});

