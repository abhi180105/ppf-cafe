import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';

const rpcMock = vi.fn();
const singleMock = vi.fn();

vi.mock('../_shared/supabase', () => ({
    getSupabaseAdmin: vi.fn(() => ({
        rpc: rpcMock,
        from: vi.fn(() => ({
            select: vi.fn(() => ({
                eq: vi.fn(() => ({
                    single: singleMock,
                })),
            })),
        })),
    })),
}));

vi.mock('../_shared/security', () => ({
    getClientIpForRateLimit: vi.fn(() => '127.0.0.1'),
    getRateLimitKey: vi.fn(() => 'ip:127.0.0.1'),
}));

describe('public place-order handler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('rejects non-POST requests with 405', async () => {
        const { handler } = await import('./place-order');
        const res = await handler({ httpMethod: 'GET' } as unknown as HandlerEvent, {} as never);
        expect(res?.statusCode).toBe(405);
    });

    it('enforces rate limiting with 429', async () => {
        rpcMock.mockResolvedValueOnce({ data: { allowed: false }, error: null });
        const { handler } = await import('./place-order');
        const res = await handler({ httpMethod: 'POST', body: '{}' } as unknown as HandlerEvent, {} as never);
        expect(res?.statusCode).toBe(429);
    });

    it('returns 409 on duplicate idempotency key', async () => {
        rpcMock
            .mockResolvedValueOnce({ data: { allowed: true }, error: null })
            .mockResolvedValueOnce({ data: { success: false, code: 'IDEMPOTENCY_CONFLICT', error: 'Duplicate order submission' }, error: null });

        const { handler } = await import('./place-order');
        const res = await handler(
            {
                httpMethod: 'POST',
                body: JSON.stringify({
                    customer_name: 'Aarav',
                    phone: '9876543210',
                    order_type: 'takeaway',
                    items: [{ item_id: '11111111-1111-4111-8111-111111111101', quantity: 2, is_combo: false }],
                    idempotency_key: '22222222-2222-4222-8222-222222222201',
                    payment_method_requested: 'upi',
                }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(409);
    });

    it('creates order with unpredictable tracking_token and unpaid payment_status', async () => {
        rpcMock
            .mockResolvedValueOnce({ data: { allowed: true }, error: null })
            .mockImplementationOnce(async (_fn: string, args: Record<string, unknown>) => ({
                data: {
                    success: true,
                    order_id: '33333333-3333-4333-8333-333333333301',
                    order_number: 'ORD-33333333',
                    subtotal_paise: 16000,
                    discount_paise: 0,
                    total_paise: 16000,
                    payment_method_requested: args.p_payment_method_requested,
                    payment_status: 'unpaid',
                    tracking_token: args.p_tracking_token,
                },
                error: null,
            }));

        const { handler } = await import('./place-order');
        const res = await handler(
            {
                httpMethod: 'POST',
                body: JSON.stringify({
                    customer_name: 'Aarav',
                    phone: '9876543210',
                    order_type: 'dine_in',
                    items: [{ item_id: '11111111-1111-4111-8111-111111111101', quantity: 2, is_combo: false }],
                    idempotency_key: '22222222-2222-4222-8222-222222222202',
                    payment_method_requested: 'upi',
                }),
            } as unknown as HandlerEvent,
            {} as never
        );

        expect(res?.statusCode).toBe(201);
        const body = JSON.parse(res!.body);
        expect(body.success).toBe(true);
        expect(body.data.order_number).toBe('ORD-33333333');
        expect(body.data.payment_status).toBe('unpaid');
        expect(body.data.payment_method_requested).toBe('upi');
        expect(typeof body.data.tracking_token).toBe('string');
        expect(body.data.tracking_token.length).toBeGreaterThanOrEqual(24);
    });
});

describe('public track-order handler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('returns generic 404 for invalid/short token format to prevent enumeration', async () => {
        rpcMock.mockResolvedValueOnce({ data: { allowed: true }, error: null });
        const { handler } = await import('./track-order');
        const res = await handler(
            { httpMethod: 'GET', queryStringParameters: { token: '123' } } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(404);
    });

    it('returns customer-safe order status without exposing PII or internal fields', async () => {
        rpcMock.mockResolvedValueOnce({ data: { allowed: true }, error: null });
        singleMock.mockResolvedValueOnce({
            data: {
                id: '33333333-3333-4333-8333-333333333301',
                order_type: 'takeaway',
                order_mode: 'ASAP',
                scheduled_for: null,
                subtotal_paise: 16000,
                discount_paise: 0,
                total_paise: 16000,
                status: 'preparing',
                payment_method_requested: 'upi',
                payment_status: 'unpaid',
                created_at: '2026-12-16T00:00:00Z',
                updated_at: '2026-12-16T00:05:00Z',
                confirmed_at: '2026-12-16T00:02:00Z',
                completed_at: null,
                order_items: [
                    { name_snapshot: 'White Sauce Pasta', quantity: 2, unit_price_paise: 8000, line_total_paise: 16000, is_combo: false },
                ],
            },
            error: null,
        });

        const { handler } = await import('./track-order');
        const res = await handler(
            {
                httpMethod: 'GET',
                queryStringParameters: { token: 'valid_random_tracking_token_123456' },
            } as unknown as HandlerEvent,
            {} as never
        );

        expect(res?.statusCode).toBe(200);
        const body = JSON.parse(res!.body);
        expect(body.success).toBe(true);
        expect(body.data.order_number).toBe('ORD-33333333');
        expect(body.data.status).toBe('preparing');
        expect(body.data.payment_status).toBe('unpaid');
        expect(body.data.payment_note).toContain('owner');
        expect(body.data.phone).toBeUndefined();
        expect(body.data.address).toBeUndefined();
        expect(body.data.tracking_token).toBeUndefined();
    });
});

