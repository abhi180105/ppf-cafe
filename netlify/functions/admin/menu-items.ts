import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminMenuItemCreateSchema, AdminMenuItemUpdateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth, writeAuditEntry } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-menu-items' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const itemId = extractIdFromSubPath(event.path, '/menu/items');
    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            if (itemId) {
                if (!isValidUuid(itemId)) {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid menu item ID', statusCode: 400 }, correlationId));
                }
                const { data, error } = await supabase
                    .from('menu_items')
                    .select('*, menu_categories(id, name)')
                    .eq('id', itemId)
                    .single();
                if (error) {
                    if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Menu item not found', statusCode: 404 }, correlationId));
                    throw error;
                }
                return jsonResponse(200, createSuccessResponse({ item: data }, correlationId));
            }

            const params = event.queryStringParameters || {};
            let query = supabase
                .from('menu_items')
                .select('*, menu_categories(id, name)', { count: 'exact' })
                .order('name', { ascending: true });

            if (params.category_id && isValidUuid(params.category_id)) {
                query = query.eq('category_id', params.category_id);
            }
            if (params.type && ['veg', 'egg', 'drinks'].includes(params.type)) {
                query = query.eq('item_type', params.type);
            }
            if (params.active_only === 'true') {
                query = query.eq('is_active', true);
            }
            if (params.search && params.search.trim()) {
                const safe = params.search.trim().replace(/[,()*%\\]/g, '');
                if (safe) query = query.ilike('name', `%${safe}%`);
            }

            const { data, error, count } = await query;
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ items: data || [], total: count || 0 }, correlationId));
        }

        if (event.httpMethod === 'POST') {
            if (itemId) {
                return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminMenuItemCreateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const sourceId = validation.data.source_id || `admin-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
            const { data, error } = await supabase
                .from('menu_items')
                .insert({ ...validation.data, source_id: sourceId })
                .select('*, menu_categories(id, name)')
                .single();
            if (error) {
                if (error.code === '23505') {
                    return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Menu item source_id already exists', statusCode: 409 }, correlationId));
                }
                if (error.code === '23503') {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Referenced category does not exist', statusCode: 400 }, correlationId));
                }
                throw error;
            }

            await writeAuditEntry('menu_items', data.id, 'INSERT', auth.user.id, null, data);
            logger.info('Menu item created', { itemId: data.id });
            return jsonResponse(201, createSuccessResponse({ item: data }, correlationId));
        }

        if (event.httpMethod === 'PATCH') {
            if (!isValidUuid(itemId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid menu item ID', statusCode: 400 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminMenuItemUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data: existing, error: fetchErr } = await supabase.from('menu_items').select('*').eq('id', itemId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Menu item not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            const { data, error } = await supabase
                .from('menu_items')
                .update(validation.data)
                .eq('id', itemId)
                .select('*, menu_categories(id, name)')
                .single();
            if (error) {
                if (error.code === '23503') {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Referenced category does not exist', statusCode: 400 }, correlationId));
                }
                throw error;
            }

            await writeAuditEntry('menu_items', itemId, 'UPDATE', auth.user.id, existing, data);
            logger.info('Menu item updated', { itemId });
            return jsonResponse(200, createSuccessResponse({ item: data }, correlationId));
        }

        if (event.httpMethod === 'DELETE') {
            if (!isValidUuid(itemId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid menu item ID', statusCode: 400 }, correlationId));
            }
            const { data: existing, error: fetchErr } = await supabase.from('menu_items').select('*').eq('id', itemId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Menu item not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            const [{ count: orderRefCount, error: oErr }, { count: comboRefCount, error: cErr }] = await Promise.all([
                supabase.from('order_items').select('id', { count: 'exact', head: true }).eq('menu_item_id', itemId),
                supabase.from('combo_items').select('combo_id', { count: 'exact', head: true }).eq('menu_item_id', itemId),
            ]);
            if (oErr) throw oErr;
            if (cErr) throw cErr;

            if ((orderRefCount || 0) > 0 || (comboRefCount || 0) > 0) {
                const { data: deactivated, error: deactErr } = await supabase
                    .from('menu_items')
                    .update({ is_active: false, availability: false })
                    .eq('id', itemId)
                    .select('*')
                    .single();
                if (deactErr) throw deactErr;

                await writeAuditEntry('menu_items', itemId, 'UPDATE', auth.user.id, existing, deactivated);
                logger.info('Menu item safely deactivated (referenced by orders/combos)', { itemId });
                return jsonResponse(200, createSuccessResponse({ deactivated: true, deleted: false, item: deactivated }, correlationId));
            }

            const { error: delErr } = await supabase.from('menu_items').delete().eq('id', itemId);
            if (delErr) throw delErr;

            await writeAuditEntry('menu_items', itemId, 'DELETE', auth.user.id, existing, null);
            logger.info('Menu item deleted', { itemId });
            return jsonResponse(200, createSuccessResponse({ deleted: true, deactivated: false, id: itemId }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

