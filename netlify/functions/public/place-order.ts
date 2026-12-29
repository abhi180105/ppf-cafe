// Netlify Function: Customer Order Creation
// POST /.netlify/functions/public/place-order

import crypto from 'node:crypto';
import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { PlaceOrderBodySchema, validate } from '../_shared/validation';
import { handleError, handleValidationError, createSuccessResponse, createErrorResponse, ErrorCodes } from '../_shared/errors';
import { logError, createChildLogger } from '../_shared/logging';
import { getClientIpForRateLimit, getRateLimitKey } from '../_shared/security';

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
    const logger = createChildLogger({ correlationId, functionName: 'place-order' });

    if (event.httpMethod !== 'POST') {
        return json(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    }
    if (!event.body) {
        return json(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Request body required', statusCode: 400 }, correlationId));
    }

    const clientIp = getClientIpForRateLimit(event, context);
    const supabase = getSupabaseAdmin();
    const rateLimitKey = getRateLimitKey(event, context);

    try {
        const { data: rateLimit } = await supabase.rpc('check_rate_limit', {
            p_identifier: rateLimitKey,
            p_endpoint: 'place-order',
            p_max_requests: 10,
            p_window_minutes: 15,
        });
        if (rateLimit && !rateLimit.allowed) {
            return json(
                429,
                createErrorResponse({ code: ErrorCodes.RATE_LIMITED, message: 'Rate limit exceeded. Try again later.', statusCode: 429 }, correlationId),
                { 'Retry-After': '900' }
            );
        }

        let body: unknown;
        try {
            body = JSON.parse(event.body);
        } catch {
            return json(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid JSON', statusCode: 400 }, correlationId));
        }

        const bodyValidation = validate(PlaceOrderBodySchema, body);
        if (!bodyValidation.success) {
            return json(400, handleValidationError(bodyValidation.errors, correlationId));
        }

        const orderData = bodyValidation.data;
        if (orderData.order_type === 'delivery' && !orderData.address) {
            return json(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Delivery address is required', statusCode: 400 }, correlationId));
        }

        const trackingToken = crypto.randomBytes(24).toString('base64url');

        const { data: result, error } = await supabase.rpc('create_order_server', {
            p_customer_name: orderData.customer_name,
            p_phone: orderData.phone,
            p_address: orderData.address,
            p_order_type: orderData.order_type,
            p_order_mode: orderData.order_mode,
            p_scheduled_for: orderData.scheduled_for || null,
            p_special_instructions: orderData.special_instructions,
            p_delivery_latitude: orderData.delivery_latitude || null,
            p_delivery_longitude: orderData.delivery_longitude || null,
            p_items: orderData.items,
            p_idempotency_key: orderData.idempotency_key,
            p_payment_method_requested: orderData.payment_method_requested,
            p_promo_code: orderData.promo_code || null,
            p_tracking_token: trackingToken,
        });

        if (error) throw error;
        if (!result || !result.success) {
            const isConflict = result?.code === 'IDEMPOTENCY_CONFLICT';
            return json(
                isConflict ? 409 : 400,
                createErrorResponse(
                    {
                        code: result?.code || ErrorCodes.VALIDATION_ERROR,
                        message: result?.error || 'Order creation failed',
                        statusCode: isConflict ? 409 : 400,
                    },
                    correlationId
                )
            );
        }

        logger.info('Order created successfully', {
            orderId: result.order_id,
            totalPaise: result.total_paise,
            paymentMethodRequested: orderData.payment_method_requested,
            clientIp,
        });

        return json(
            201,
            createSuccessResponse(
                {
                    order_id: result.order_id,
                    order_number: result.order_number,
                    tracking_token: result.tracking_token || trackingToken,
                    subtotal_paise: result.subtotal_paise,
                    discount_paise: result.discount_paise ?? 0,
                    total_paise: result.total_paise,
                    payment_method_requested: result.payment_method_requested || orderData.payment_method_requested,
                    payment_status: result.payment_status || 'unpaid',
                },
                correlationId
            )
        );
    } catch (err) {
        logError('Failed to place order', { error: err instanceof Error ? err.message : String(err) }, err instanceof Error ? err : undefined);
        return json(500, handleError(err, correlationId));
    }
};

export { handler };
