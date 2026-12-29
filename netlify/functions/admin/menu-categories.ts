import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminCategoryCreateSchema, AdminCategoryUpdateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth, writeAuditEntry } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-menu-categories' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const categoryId = extractIdFromSubPath(event.path, '/menu/categories');
    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            if (categoryId) {
                if (!isValidUuid(categoryId)) {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid category ID', statusCode: 400 }, correlationId));
                }
                const { data, error } = await supabase.from('menu_categories').select('*').eq('id', categoryId).single();
                if (error) {
                    if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Category not found', statusCode: 404 }, correlationId));
                    throw error;
                }
                return jsonResponse(200, createSuccessResponse({ category: data }, correlationId));
            }

            const { data, error } = await supabase
                .from('menu_categories')
                .select('*')
                .order('display_order', { ascending: true })
                .order('name', { ascending: true });
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ categories: data || [] }, correlationId));
        }

        if (event.httpMethod === 'POST') {
            if (categoryId) {
                return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminCategoryCreateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const payload: Record<string, unknown> = {
                name: validation.data.name,
                display_order: validation.data.display_order,
            };
            if (validation.data.description !== undefined) payload.description = validation.data.description;
            if (validation.data.is_active !== undefined) payload.is_active = validation.data.is_active;

            const { data, error } = await supabase.from('menu_categories').insert(payload).select('*').single();
            if (error) {
                if (error.code === '23505') {
                    return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Category name already exists', statusCode: 409 }, correlationId));
                }
                throw error;
            }

            await writeAuditEntry('menu_categories', data.id, 'INSERT', auth.user.id, null, data);
            logger.info('Category created', { categoryId: data.id });
            return jsonResponse(201, createSuccessResponse({ category: data }, correlationId));
        }

        if (event.httpMethod === 'PATCH') {
            if (!isValidUuid(categoryId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid category ID', statusCode: 400 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminCategoryUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data: existing, error: fetchErr } = await supabase.from('menu_categories').select('*').eq('id', categoryId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Category not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            const { data, error } = await supabase
                .from('menu_categories')
                .update(validation.data)
                .eq('id', categoryId)
                .select('*')
                .single();
            if (error) {
                if (error.code === '23505') {
                    return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Category name already exists', statusCode: 409 }, correlationId));
                }
                throw error;
            }

            await writeAuditEntry('menu_categories', categoryId, 'UPDATE', auth.user.id, existing, data);
            logger.info('Category updated', { categoryId });
            return jsonResponse(200, createSuccessResponse({ category: data }, correlationId));
        }

        if (event.httpMethod === 'DELETE') {
            if (!isValidUuid(categoryId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid category ID', statusCode: 400 }, correlationId));
            }
            const { data: existing, error: fetchErr } = await supabase.from('menu_categories').select('*').eq('id', categoryId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Category not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            const { count: itemCount, error: countErr } = await supabase
                .from('menu_items')
                .select('id', { count: 'exact', head: true })
                .eq('category_id', categoryId);
            if (countErr) throw countErr;

            if ((itemCount || 0) > 0) {
                return jsonResponse(409, createErrorResponse({
                    code: ErrorCodes.CONFLICT,
                    message: 'Cannot delete category with linked menu items. Reassign or remove items first.',
                    statusCode: 409,
                }, correlationId));
            }

            const { error: delErr } = await supabase.from('menu_categories').delete().eq('id', categoryId);
            if (delErr) throw delErr;

            await writeAuditEntry('menu_categories', categoryId, 'DELETE', auth.user.id, existing, null);
            logger.info('Category deleted', { categoryId });
            return jsonResponse(200, createSuccessResponse({ deleted: true, id: categoryId }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

