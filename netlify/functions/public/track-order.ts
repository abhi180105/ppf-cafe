// Netlify Function: Public Order Tracking
// GET /.netlify/functions/public/track-order?token=<tracking_token>

import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { TrackOrderQuerySchema, validate } from '../_shared/validation';
import { handleError, createSuccessResponse, createErrorResponse, ErrorCodes } from '../_shared/errors';
import { logError, createChildLogger } from '../_shared/logging';
import { getRateLimitKey } from '../_shared/security';

function json(statusCode: number, body: unknown, extraHeaders: Record<string, string> = {}) {
    return {
        statusCode,
        headers: {
            'Content-Type': 'application/json',
            'Cache-Control': 'no-store',
            ...extraHeaders,
        },
        body: JSON.stringify(body),
    };
}

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'track-order' });

    if (event.httpMethod !== 'GET') {
        return json(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    }

    const supabase = getSupabaseAdmin();
    const rateLimitKey = getRateLimitKey(event, context);

    try {
        const { data: rateLimit } = await supabase.rpc('check_rate_limit', {
            p_identifier: rateLimitKey,
            p_endpoint: 'track-order',
            p_max_requests: 30,
            p_window_minutes: 15,
        });
        if (rateLimit && !rateLimit.allowed) {
            return json(
                429,
                createErrorResponse({ code: ErrorCodes.RATE_LIMITED, message: 'Too many tracking requests. Try again later.', statusCode: 429 }, correlationId),
                { 'Retry-After': '900' }
            );
        }

        const queryValidation = validate(TrackOrderQuerySchema, event.queryStringParameters || {});
        if (!queryValidation.success) {
            // Return generic 404 to avoid token enumeration
            return json(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Order not found', statusCode: 404 }, correlationId));
        }

        const { token } = queryValidation.data;

        const { data: order, error } = await supabase
            .from('orders')
            .select(
                'id, order_type, order_mode, scheduled_for, subtotal_paise, discount_paise, total_paise, status, payment_method_requested, payment_status, created_at, updated_at, confirmed_at, completed_at, order_items(name_snapshot, quantity, unit_price_paise, line_total_paise, is_combo)'
            )
            .eq('tracking_token', token)
            .single();

        if (error || !order) {
            return json(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Order not found', statusCode: 404 }, correlationId));
        }

        const orderNumber = `ORD-${String(order.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`;
        const items = Array.isArray(order.order_items) ? order.order_items : [];

        logger.info('Order tracked', { orderNumber, status: order.status });

        return json(
            200,
            createSuccessResponse(
                {
                    order_number: orderNumber,
                    status: order.status,
                    order_type: order.order_type,
                    order_mode: order.order_mode,
                    scheduled_for: order.scheduled_for,
                    subtotal_paise: order.subtotal_paise,
                    discount_paise: order.discount_paise,
                    total_paise: order.total_paise,
                    payment_method_requested: order.payment_method_requested || 'cash',
                    payment_status: order.payment_status || 'unpaid',
                    payment_note:
                        order.payment_status === 'paid'
                            ? 'Payment confirmed by PPF Cafe.'
                            : 'Payment is not confirmed until the cafe owner verifies Cash or UPI receipt.',
                    created_at: order.created_at,
                    updated_at: order.updated_at,
                    confirmed_at: order.confirmed_at,
                    completed_at: order.completed_at,
                    items: items.map((item) => ({
                        name: item.name_snapshot,
                        quantity: item.quantity,
                        unit_price_paise: item.unit_price_paise,
                        line_total_paise: item.line_total_paise,
                        is_combo: item.is_combo,
                    })),
                },
                correlationId
            )
        );
    } catch (err) {
        logError('Failed to track order', { error: err instanceof Error ? err.message : String(err) }, err instanceof Error ? err : undefined);
        return json(500, handleError(err, correlationId));
    }
};

export { handler };

