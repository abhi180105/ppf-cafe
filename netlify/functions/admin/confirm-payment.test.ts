import { describe, it, expect, vi, beforeEach } from 'vitest';
import type { HandlerEvent } from '@netlify/functions';

const getUserFromTokenMock = vi.fn();
const isStaffMock = vi.fn();
const rpcMock = vi.fn();

vi.mock('../_shared/supabase', () => ({
    getSupabaseAdmin: vi.fn(() => ({ rpc: rpcMock })),
    getUserFromToken: (...args: unknown[]) => getUserFromTokenMock(...args),
    isStaff: (...args: unknown[]) => isStaffMock(...args),
}));

describe('admin confirm-payment handler', () => {
    beforeEach(() => {
        vi.clearAllMocks();
    });

    it('rejects non-POST requests with 405', async () => {
        const { handler } = await import('./confirm-payment');
        const res = await handler({ httpMethod: 'GET', headers: {} } as unknown as HandlerEvent, {} as never);
        expect(res?.statusCode).toBe(405);
    });

    it('returns 401 when unauthenticated and 403 when non-owner', async () => {
        const { handler } = await import('./confirm-payment');
        const unauth = await handler(
            { httpMethod: 'POST', path: '/.netlify/functions/admin/orders/11111111-1111-4111-8111-111111111101/confirm-payment', headers: {} } as unknown as HandlerEvent,
            {} as never
        );
        expect(unauth?.statusCode).toBe(401);

        getUserFromTokenMock.mockResolvedValueOnce({ user: { id: 'user-2' }, error: null });
        isStaffMock.mockResolvedValueOnce(false);
        const forbidden = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/orders/11111111-1111-4111-8111-111111111101/confirm-payment',
                headers: { authorization: 'Bearer tok' },
                body: JSON.stringify({ method: 'cash', amount_paise: 15000 }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(forbidden?.statusCode).toBe(403);
    });

    it('rejects unsupported payment methods such as card', async () => {
        getUserFromTokenMock.mockResolvedValueOnce({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValueOnce(true);

        const { handler } = await import('./confirm-payment');
        const res = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/orders/11111111-1111-4111-8111-111111111101/confirm-payment',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({ method: 'card', amount_paise: 15000 }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(400);
        expect(rpcMock).not.toHaveBeenCalled();
    });

    it('returns 409 on duplicate payment confirmation', async () => {
        getUserFromTokenMock.mockResolvedValueOnce({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValueOnce(true);
        rpcMock.mockResolvedValueOnce({
            data: { success: false, code: 'CONFLICT', error: 'Payment has already been paid' },
            error: null,
        });

        const { handler } = await import('./confirm-payment');
        const res = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/orders/11111111-1111-4111-8111-111111111101/confirm-payment',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({ method: 'upi', amount_paise: 15000, reference: 'UTR123456' }),
            } as unknown as HandlerEvent,
            {} as never
        );
        expect(res?.statusCode).toBe(409);
    });

    it('confirms Cash/UPI payment atomically and records owner confirmed_by', async () => {
        getUserFromTokenMock.mockResolvedValueOnce({ user: { id: 'owner-1' }, error: null });
        isStaffMock.mockResolvedValueOnce(true);
        rpcMock.mockResolvedValueOnce({
            data: {
                success: true,
                order_id: '11111111-1111-4111-8111-111111111101',
                bill_id: 'bill-1',
                bill_number: 'BILL-20261216-0001',
                payment_id: 'pay-1',
                method: 'upi',
                amount_paise: 15000,
                payment_status: 'paid',
                confirmed_by: 'owner-1',
            },
            error: null,
        });

        const { handler } = await import('./confirm-payment');
        const res = await handler(
            {
                httpMethod: 'POST',
                path: '/.netlify/functions/admin/orders/11111111-1111-4111-8111-111111111101/confirm-payment',
                headers: { authorization: 'Bearer owner-tok' },
                body: JSON.stringify({ method: 'upi', amount_paise: 15000, reference: 'UTR123456' }),
            } as unknown as HandlerEvent,
            {} as never
        );

        expect(res?.statusCode).toBe(200);
        expect(rpcMock).toHaveBeenCalledWith('confirm_order_payment_server', {
            p_order_id: '11111111-1111-4111-8111-111111111101',
            p_method: 'upi',
            p_amount_paise: 15000,
            p_reference: 'UTR123456',
            p_confirmed_by: 'owner-1',
        });
    });
});

