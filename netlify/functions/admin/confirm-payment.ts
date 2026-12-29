import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminConfirmPaymentSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-confirm-payment' });

    if (event.httpMethod !== 'POST') {
        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    }

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const pathParts = event.path.split('/');
    const orderId = pathParts[pathParts.length - 2]; // /admin/orders/:id/confirm-payment
    if (!isValidUuid(orderId)) {
        return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid order ID', statusCode: 400 }, correlationId));
    }

    const parsed = parseJsonBody(event.body, correlationId);
    if (!parsed.ok) return parsed.response;

    const validation = validate(AdminConfirmPaymentSchema, parsed.data);
    if (!validation.success) {
        return jsonResponse(400, handleValidationError(validation.errors, correlationId));
    }

    const { method, amount_paise, reference } = validation.data;

    try {
        const supabase = getSupabaseAdmin();
        const { data: result, error } = await supabase.rpc('confirm_order_payment_server', {
            p_order_id: orderId,
            p_method: method,
            p_amount_paise: amount_paise,
            p_reference: reference || null,
            p_confirmed_by: auth.user.id,
        });

        if (error) throw error;
        if (!result || !result.success) {
            const statusCode =
                result?.code === 'NOT_FOUND' ? 404
                    : result?.code === 'CONFLICT' ? 409
                        : 400;
            return jsonResponse(
                statusCode,
                createErrorResponse(
                    {
                        code: result?.code || ErrorCodes.VALIDATION_ERROR,
                        message: result?.error || 'Payment confirmation failed',
                        statusCode,
                    },
                    correlationId
                )
            );
        }

        logger.info('Order payment confirmed', {
            orderId,
            billNumber: result.bill_number,
            method,
            amountPaise: amount_paise,
            confirmedBy: auth.user.id,
        });

        return jsonResponse(200, createSuccessResponse(result, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

