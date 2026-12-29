import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError } from '../_shared/errors';
import { jsonResponse, requireOwnerAuth } from './_auth';

function sanitizeAuditPayload(obj: unknown): Record<string, unknown> | null {
    if (!obj || typeof obj !== 'object') return null;
    const copy = { ...(obj as Record<string, unknown>) };
    delete copy.tracking_token;
    delete copy.idempotency_key;
    return copy;
}

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    if (event.httpMethod !== 'GET') {
        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    }

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    try {
        const supabase = getSupabaseAdmin();
        const params = event.queryStringParameters || {};
        let query = supabase
            .from('audit_log')
            .select('id, table_name, record_id, action, old_data, new_data, user_id, created_at', { count: 'exact' })
            .order('created_at', { ascending: false })
            .limit(200);

        if (params.table_name) query = query.eq('table_name', params.table_name);
        if (params.action && ['INSERT', 'UPDATE', 'DELETE'].includes(params.action)) {
            query = query.eq('action', params.action);
        }
        if (params.from) query = query.gte('created_at', params.from);
        if (params.to) query = query.lte('created_at', params.to);

        const { data, error, count } = await query;
        if (error) throw error;

        const logs = (data || []).map((row) => ({
            id: row.id,
            table_name: row.table_name,
            record_id: row.record_id,
            action: row.action,
            old_data: sanitizeAuditPayload(row.old_data),
            new_data: sanitizeAuditPayload(row.new_data),
            user_id: row.user_id,
            created_at: row.created_at,
        }));

        return jsonResponse(200, createSuccessResponse({ logs, total: count || 0 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

