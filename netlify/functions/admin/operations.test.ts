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

describe('Phase 4H operations handlers', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        getUserFromTokenMock.mockResolvedValue({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValue(true);
    });

    it('soft-deletes expenses instead of destructive deletion', async () => {
        const updatePayloads: Record<string, unknown>[] = [];
        fromMock.mockImplementation(() => ({
            update: vi.fn((payload: Record<string, unknown>) => {
                updatePayloads.push(payload);
                return {
                    eq: vi.fn(() => ({
                        eq: vi.fn(() => ({
                            select: vi.fn(() => ({
                                single: vi.fn(async () => ({ data: { id: '11111111-1111-4111-8111-111111111101', is_deleted: true }, error: null })),
                            })),
                        })),
                    })),
                };
            }),
        }));

        const { handler } = await import('./expenses');
        const res = await handler(
            {
                httpMethod: 'DELETE',
                path: '/.netlify/functions/admin/expenses/11111111-1111-4111-8111-111111111101',
                headers: { authorization: 'Bearer owner-tok' },
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(200);
        expect(updatePayloads[0].is_deleted).toBe(true);
    });

    it('rejects refund exceeding paid amount via process_refund_server', async () => {
        rpcMock.mockResolvedValueOnce({
            data: { success: false, code: 'VALIDATION_ERROR', error: 'Refund amount exceeds paid balance (15000 paise)' },
            error: null,
        });

        const { handler } = await import('./refunds');
        const res = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/refunds',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({
                    bill_id: '11111111-1111-4111-8111-111111111101',
                    amount_paise: 20000,
                    reason: 'Customer cancelled',
                    type: 'partial',
                }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(400);
    });

    it('rejects mutations on audit-logs with 405 and strips sensitive keys on GET', async () => {
        const { handler } = await import('./audit-logs');
        const postRes = await handler({ httpMethod: 'POST', headers: { authorization: 'Bearer owner-tok' } } as unknown as HandlerEvent, {} as never);
        expect(postRes?.statusCode).toBe(405);

        fromMock.mockImplementation(() => ({
            select: vi.fn(() => ({
                order: vi.fn(() => ({
                    limit: vi.fn(async () => ({
                        data: [
                            {
                                id: 'log-1',
                                table_name: 'orders',
                                record_id: 'ord-1',
                                action: 'INSERT',
                                old_data: null,
                                new_data: { status: 'pending', tracking_token: 'secret-tok', idempotency_key: 'idem-1' },
                                user_id: 'owner-1',
                                created_at: '2026-12-16T00:00:00Z',
                            },
                        ],
                        error: null,
                        count: 1,
                    })),
                })),
            })),
        }));

        const getRes = await handler({ httpMethod: 'GET', headers: { authorization: 'Bearer owner-tok' } } as unknown as HandlerEvent, {} as never);
        expect(getRes?.statusCode).toBe(200);
        const body = JSON.parse(getRes!.body);
        expect(body.data.logs[0].new_data.tracking_token).toBeUndefined();
        expect(body.data.logs[0].new_data.idempotency_key).toBeUndefined();
    });

    it('public get-reviews returns only published reviews', async () => {
        const eqCalls: Array<[string, unknown]> = [];
        fromMock.mockImplementation(() => ({
            select: vi.fn(() => ({
                eq: vi.fn((col: string, val: unknown) => {
                    eqCalls.push([col, val]);
                    return {
                        order: vi.fn(() => ({
                            limit: vi.fn(async () => ({
                                data: [{ id: 'r1', name: 'Aarav', rating: 5, comment: 'Great!', reply: '', created_at: '2026-12-16T00:00:00Z' }],
                                error: null,
                            })),
                        })),
                    };
                }),
            })),
        }));

        const { handler } = await import('../public/get-reviews');
        const res = await handler({ httpMethod: 'GET' } as unknown as HandlerEvent, {} as never);
        expect(res?.statusCode).toBe(200);
        expect(eqCalls).toContainEqual(['status', 'published']);
    });
});

