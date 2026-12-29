import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminRefundCreateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { jsonResponse, parseJsonBody, requireOwnerAuth } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-refunds' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            const { data, error } = await supabase
                .from('refunds')
                .select('*, bills(id, bill_number, order_id, customer_name, payment_method, total_paise)')
                .order('processed_at', { ascending: false })
                .limit(200);
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ refunds: data || [] }, correlationId));
        }

        if (event.httpMethod === 'POST') {
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminRefundCreateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { bill_id, amount_paise, reason, type } = validation.data;
            const { data: result, error } = await supabase.rpc('process_refund_server', {
                p_bill_id: bill_id,
                p_amount_paise: amount_paise,
                p_reason: reason,
                p_type: type,
                p_processed_by: auth.user.id,
            });
            if (error) throw error;

            if (!result || !result.success) {
                const statusCode =
                    result?.code === 'NOT_FOUND' ? 404
                        : result?.code === 'CONFLICT' ? 409
                            : 400;
                return jsonResponse(
                    statusCode,
                    createErrorResponse({ code: result?.code || ErrorCodes.VALIDATION_ERROR, message: result?.error || 'Refund failed', statusCode }, correlationId)
                );
            }

            logger.info('Refund recorded', { refundId: result.refund_id, billId: bill_id, amountPaise: amount_paise });
            return jsonResponse(201, createSuccessResponse(result, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

