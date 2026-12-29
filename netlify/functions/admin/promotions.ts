import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminPromotionCreateSchema, AdminPromotionUpdateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth, writeAuditEntry } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-promotions' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const promoId = extractIdFromSubPath(event.path, '/promotions');
    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            if (promoId) {
                if (!isValidUuid(promoId)) {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid promotion ID', statusCode: 400 }, correlationId));
                }
                const { data, error } = await supabase.from('promotions').select('*').eq('id', promoId).single();
                if (error) {
                    if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Promotion not found', statusCode: 404 }, correlationId));
                    throw error;
                }
                return jsonResponse(200, createSuccessResponse({ promotion: data }, correlationId));
            }

            const { data, error } = await supabase
                .from('promotions')
                .select('*')
                .order('valid_from', { ascending: false });
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ promotions: data || [] }, correlationId));
        }

        if (event.httpMethod === 'POST') {
            if (promoId) {
                return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminPromotionCreateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const sourceId = validation.data.source_id || `promo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const { data, error } = await supabase
                .from('promotions')
                .insert({ ...validation.data, source_id: sourceId })
                .select('*')
                .single();
            if (error) {
                if (error.code === '23505') {
                    return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Promotion code already exists', statusCode: 409 }, correlationId));
                }
                throw error;
            }

            await writeAuditEntry('promotions', data.id, 'INSERT', auth.user.id, null, data);
            logger.info('Promotion created', { promoId: data.id });
            return jsonResponse(201, createSuccessResponse({ promotion: data }, correlationId));
        }

        if (event.httpMethod === 'PATCH') {
            if (!isValidUuid(promoId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid promotion ID', statusCode: 400 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminPromotionUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data: existing, error: fetchErr } = await supabase.from('promotions').select('*').eq('id', promoId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Promotion not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            const effectiveFrom = new Date(validation.data.valid_from || existing.valid_from);
            const effectiveTo = new Date(validation.data.valid_to || existing.valid_to);
            if (effectiveTo <= effectiveFrom) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'valid_to must be after valid_from', statusCode: 400 }, correlationId));
            }

            const { data, error } = await supabase
                .from('promotions')
                .update(validation.data)
                .eq('id', promoId)
                .select('*')
                .single();
            if (error) {
                if (error.code === '23505') {
                    return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Promotion code already exists', statusCode: 409 }, correlationId));
                }
                throw error;
            }

            await writeAuditEntry('promotions', promoId, 'UPDATE', auth.user.id, existing, data);
            logger.info('Promotion updated', { promoId });
            return jsonResponse(200, createSuccessResponse({ promotion: data }, correlationId));
        }

        if (event.httpMethod === 'DELETE') {
            if (!isValidUuid(promoId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid promotion ID', statusCode: 400 }, correlationId));
            }
            const { data: existing, error: fetchErr } = await supabase.from('promotions').select('*').eq('id', promoId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Promotion not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            if ((existing.used_count || 0) > 0) {
                const { data: deactivated, error: deactErr } = await supabase
                    .from('promotions')
                    .update({ is_active: false })
                    .eq('id', promoId)
                    .select('*')
                    .single();
                if (deactErr) throw deactErr;

                await writeAuditEntry('promotions', promoId, 'UPDATE', auth.user.id, existing, deactivated);
                logger.info('Promotion safely deactivated (has redemptions)', { promoId });
                return jsonResponse(200, createSuccessResponse({ deactivated: true, deleted: false, promotion: deactivated }, correlationId));
            }

            const { error: delErr } = await supabase.from('promotions').delete().eq('id', promoId);
            if (delErr) throw delErr;

            await writeAuditEntry('promotions', promoId, 'DELETE', auth.user.id, existing, null);
            logger.info('Promotion deleted', { promoId });
            return jsonResponse(200, createSuccessResponse({ deleted: true, deactivated: false, id: promoId }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

