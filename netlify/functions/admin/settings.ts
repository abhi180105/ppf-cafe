import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminCafeSettingsUpdateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { jsonResponse, parseJsonBody, requireOwnerAuth } from './_auth';

const SETTINGS_ID = '00000000-0000-0000-0000-000000000001';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-settings' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            const { data, error } = await supabase.from('cafe_settings').select('*').eq('id', SETTINGS_ID).single();
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ settings: data }, correlationId));
        }

        if (event.httpMethod === 'PATCH') {
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminCafeSettingsUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data, error } = await supabase
                .from('cafe_settings')
                .update(validation.data)
                .eq('id', SETTINGS_ID)
                .select('*')
                .single();
            if (error) throw error;

            logger.info('Cafe settings updated', { updatedBy: auth.user.id });
            return jsonResponse(200, createSuccessResponse({ settings: data }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

