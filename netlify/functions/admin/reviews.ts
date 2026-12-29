import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminReviewUpdateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-reviews' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const reviewId = extractIdFromSubPath(event.path, '/reviews');
    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            const params = event.queryStringParameters || {};
            let query = supabase
                .from('reviews')
                .select('*')
                .order('created_at', { ascending: false })
                .limit(200);

            if (params.status && ['published', 'flagged', 'hidden'].includes(params.status)) {
                query = query.eq('status', params.status);
            }

            const { data, error } = await query;
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ reviews: data || [] }, correlationId));
        }

        if (event.httpMethod === 'PATCH') {
            if (!isValidUuid(reviewId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid review ID', statusCode: 400 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminReviewUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data, error } = await supabase
                .from('reviews')
                .update({
                    ...validation.data,
                    moderated_by: auth.user.id,
                    moderated_at: new Date().toISOString(),
                })
                .eq('id', reviewId)
                .select('*')
                .single();
            if (error) {
                if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Review not found', statusCode: 404 }, correlationId));
                throw error;
            }
            logger.info('Review moderated', { reviewId, status: data.status });
            return jsonResponse(200, createSuccessResponse({ review: data }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

