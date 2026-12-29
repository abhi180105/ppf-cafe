// Netlify Function: Admin Orders List
// GET /.netlify/functions/admin/orders

import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { getSupabaseAdmin, getUserFromToken, isStaff } from '../_shared/supabase';
import { AdminOrdersQuerySchema, validate } from '../_shared/validation';
import { handleError, handleValidationError, createSuccessResponse, createErrorResponse, ErrorCodes } from '../_shared/errors';
import { logInfo, logError, createChildLogger } from '../_shared/logging';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string): boolean {
    return UUID_REGEX.test(value.trim());
}

/**
 * Builds a safe PostgREST `.or()` filter for order search without applying
 * `ilike` to the UUID `id` column or allowing PostgREST filter injection.
 */
export function buildOrdersSearchFilter(search: string): string | null {
    const trimmed = search.trim();
    if (!trimmed) return null;

    if (isValidUuid(trimmed)) {
        return `id.eq.${trimmed}`;
    }

    const safe = trimmed.replace(/[,()*%\\]/g, '').trim();
    if (!safe) return null;

    return `customer_name.ilike.%${safe}%,phone.ilike.%${safe}%`;
}

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-orders' });

    if (event.httpMethod !== 'GET') return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId);

    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader?.startsWith('Bearer ')) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Missing or invalid authorization header', statusCode: 401 }, correlationId);

    const token = authHeader.slice(7);
    const { user, error: authError } = await getUserFromToken(token);
    if (authError || !user) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Invalid or expired token', statusCode: 401 }, correlationId);

    // Verify staff status via staff_users table (authoritative source)
    if (!await isStaff(user.id)) return createErrorResponse({ code: ErrorCodes.FORBIDDEN, message: 'Staff access required', statusCode: 403 }, correlationId);

    const queryValidation = validate(AdminOrdersQuerySchema, event.queryStringParameters || {});
    if (!queryValidation.success) return handleValidationError(queryValidation.errors, correlationId);

    const { status, from, to, limit, offset, search, sort_by, sort_order } = queryValidation.data;

    try {
        // Build the query with search capability
        // Use the get_orders_staff RPC for base filtering, then apply search in memory if needed
        // For better performance, we'll create a new RPC or use direct query
        // For now, use direct query with Supabase admin client for search capability
        const supabase = getSupabaseAdmin();
        
        let query = supabase
            .from('orders')
            .select('*', { count: 'exact' });

        // Apply filters
        if (status) query = query.eq('status', status);
        if (from) query = query.gte('created_at', from);
        if (to) query = query.lte('created_at', to);
        
        // Apply search safely (exact match for UUIDs, ilike on text columns only)
        if (search) {
            const orFilter = buildOrdersSearchFilter(search);
            if (orFilter) {
                query = query.or(orFilter);
            }
        }

        // Apply sorting
        const sortColumn = sort_by === 'total_paise' ? 'total_paise' : 'created_at';
        query = query.order(sortColumn, { ascending: sort_order === 'asc' });

        // Apply pagination
        query = query.range(offset, offset + limit - 1);

        const { data: orders, error, count } = await query;

        if (error) throw error;

        logger.info('Admin orders fetched', { count: orders?.length || 0, total: count || 0 });

        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createSuccessResponse({
                orders: orders || [],
                total: count || 0,
                limit,
                offset
            }, correlationId))
        };
    } catch (err) {
        logError('Failed to fetch admin orders', { error: err instanceof Error ? err.message : String(err) }, err instanceof Error ? err : undefined);
        return handleError(err, correlationId);
    }
};

export { handler };