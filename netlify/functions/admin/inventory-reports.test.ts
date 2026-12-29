import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';

const getUserFromTokenMock = vi.fn();
const isStaffMock = vi.fn();
const fromMock = vi.fn();
const rpcMock = vi.fn();

vi.mock('../_shared/supabase', () => ({
    getSupabaseAdmin: vi.fn(() => ({ from: fromMock, rpc: rpcMock })),
    getUserFromToken: (...args: unknown[]) => getUserFromTokenMock(...args),
    isStaff: (...args: unknown[]) => isStaffMock(...args),
}));

describe('Phase 4I inventory & reports handlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('rejects unauthenticated inventory and report requests with 401', async () => {
        const { handler: invHandler } = await import('./inventory');
        const { handler: repHandler } = await import('./reports');

        const invRes = await invHandler({ httpMethod: 'GET', path: '/.netlify/functions/admin/inventory', headers: {} } as unknown as HandlerEvent, {} as never);
        const repRes = await repHandler({ httpMethod: 'GET', path: '/.netlify/functions/admin/reports', headers: {} } as unknown as HandlerEvent, {} as never);

        expect(invRes?.statusCode).toBe(401);
        expect(repRes?.statusCode).toBe(401);
    });

    it('rejects zero quantity_delta on inventory movements and records valid movement', async () => {
        getUserFromTokenMock.mockResolvedValue({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValue(true);

        const { handler } = await import('./inventory');
        const badRes = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/inventory/movements',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({
                    inventory_item_id: '11111111-1111-4111-8111-111111111101',
                    movement_type: 'purchase',
                    quantity_delta: 0,
                }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(badRes?.statusCode).toBe(400);

        rpcMock.mockResolvedValueOnce({
            data: { success: true, movement_id: 'mov-1', balance_after: 15 },
            error: null,
        });
        const okRes = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/inventory/movements',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({
                    inventory_item_id: '11111111-1111-4111-8111-111111111101',
                    movement_type: 'purchase',
                    quantity_delta: 10,
                    notes: 'Morning dairy restock',
                }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(okRes?.statusCode).toBe(201);
        expect(rpcMock).toHaveBeenCalledWith('record_inventory_movement_server', expect.objectContaining({
            p_movement_type: 'purchase',
            p_quantity_delta: 10,
            p_recorded_by: 'owner-1',
        }));
    });

    it('exports orders CSV without customer phone or address PII', async () => {
        getUserFromTokenMock.mockResolvedValue({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValue(true);

        fromMock.mockImplementation(() => ({
            select: vi.fn(() => ({
                gte: vi.fn(() => ({
                    lte: vi.fn(() => ({
                        order: vi.fn(async () => ({
                            data: [
                                {
                                    id: '11111111-1111-4111-8111-111111111101',
                                    order_type: 'takeaway',
                                    status: 'completed',
                                    payment_method_requested: 'upi',
                                    payment_status: 'paid',
                                    subtotal_paise: 15000,
                                    discount_paise: 0,
                                    total_paise: 15000,
                                    created_at: '2026-12-16T00:00:00Z',
                                },
                            ],
                            error: null,
                        })),
                    })),
                })),
            })),
        }));

        const { handler } = await import('./reports');
        const res = await handler(
            {
                httpMethod: 'GET',
                path: '/.netlify/functions/admin/reports/export',
                queryStringParameters: { type: 'orders', from: '2026-12-01T00:00:00Z', to: '2026-12-31T23:59:59Z' },
                headers: { authorization: 'Bearer owner-tok' },
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(200);
        expect(res?.headers?.['Content-Type']).toContain('text/csv');
        expect(res?.body).toContain('ORD-11111111');
        expect(res?.body).not.toContain('phone');
        expect(res?.body).not.toContain('address');
    });
});

