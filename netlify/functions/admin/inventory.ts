import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import {
    AdminInventoryItemCreateSchema,
    AdminInventoryItemUpdateSchema,
    AdminInventoryMovementSchema,
    AdminRecipeUpsertSchema,
    validate,
} from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-inventory' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const subPath = extractIdFromSubPath(event.path, '/inventory') || '';
    const supabase = getSupabaseAdmin();

    try {
        // Movements routes
        if (subPath === 'movements') {
            if (event.httpMethod === 'GET') {
                const params = event.queryStringParameters || {};
                let query = supabase
                    .from('inventory_movements')
                    .select('*, inventory_items(id, name, unit)')
                    .order('created_at', { ascending: false })
                    .limit(200);
                if (params.inventory_item_id && isValidUuid(params.inventory_item_id)) {
                    query = query.eq('inventory_item_id', params.inventory_item_id);
                }
                const { data, error } = await query;
                if (error) throw error;
                return jsonResponse(200, createSuccessResponse({ movements: data || [] }, correlationId));
            }

            if (event.httpMethod === 'POST') {
                const parsed = parseJsonBody(event.body, correlationId);
                if (!parsed.ok) return parsed.response;
                const validation = validate(AdminInventoryMovementSchema, parsed.data);
                if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

                const { inventory_item_id, movement_type, quantity_delta, unit_cost_paise, notes } = validation.data;
                const { data: result, error } = await supabase.rpc('record_inventory_movement_server', {
                    p_inventory_item_id: inventory_item_id,
                    p_movement_type: movement_type,
                    p_quantity_delta: quantity_delta,
                    p_notes: notes,
                    p_unit_cost_paise: unit_cost_paise ?? null,
                    p_recorded_by: auth.user.id,
                });
                if (error) throw error;
                if (!result || !result.success) {
                    const statusCode = result?.code === 'NOT_FOUND' ? 404 : 400;
                    return jsonResponse(statusCode, createErrorResponse({ code: result?.code || ErrorCodes.VALIDATION_ERROR, message: result?.error || 'Movement failed', statusCode }, correlationId));
                }
                logger.info('Inventory movement recorded', { itemId: inventory_item_id, movement_type, quantity_delta });
                return jsonResponse(201, createSuccessResponse(result, correlationId));
            }
            return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
        }

        // Recipe ingredient mapping routes
        if (subPath === 'recipes' || subPath.startsWith('recipes/')) {
            const recipeId = subPath.startsWith('recipes/') ? subPath.slice('recipes/'.length) : undefined;
            if (event.httpMethod === 'GET') {
                const { data, error } = await supabase
                    .from('menu_item_ingredients')
                    .select('*, menu_items(id, name), inventory_items(id, name, unit)')
                    .order('created_at', { ascending: false });
                if (error) throw error;
                return jsonResponse(200, createSuccessResponse({ recipes: data || [] }, correlationId));
            }
            if (event.httpMethod === 'POST') {
                const parsed = parseJsonBody(event.body, correlationId);
                if (!parsed.ok) return parsed.response;
                const validation = validate(AdminRecipeUpsertSchema, parsed.data);
                if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

                const { data, error } = await supabase
                    .from('menu_item_ingredients')
                    .upsert(validation.data, { onConflict: 'menu_item_id,inventory_item_id' })
                    .select('*, menu_items(id, name), inventory_items(id, name, unit)')
                    .single();
                if (error) throw error;
                return jsonResponse(201, createSuccessResponse({ recipe: data }, correlationId));
            }
            if (event.httpMethod === 'DELETE' && isValidUuid(recipeId)) {
                const { error } = await supabase.from('menu_item_ingredients').delete().eq('id', recipeId);
                if (error) throw error;
                return jsonResponse(200, createSuccessResponse({ deleted: true, id: recipeId }, correlationId));
            }
            return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
        }

        // Inventory items CRUD
        if (event.httpMethod === 'GET' && !subPath) {
            const { data, error } = await supabase
                .from('inventory_items')
                .select('*')
                .order('name', { ascending: true });
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ items: data || [] }, correlationId));
        }

        if (event.httpMethod === 'POST' && !subPath) {
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;
            const validation = validate(AdminInventoryItemCreateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { opening_stock, ...fields } = validation.data;
            const { data: created, error } = await supabase
                .from('inventory_items')
                .insert({ ...fields, current_stock: 0 })
                .select('*')
                .single();
            if (error) {
                if (error.code === '23505') return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Inventory item name already exists', statusCode: 409 }, correlationId));
                throw error;
            }

            if (opening_stock > 0) {
                await supabase.rpc('record_inventory_movement_server', {
                    p_inventory_item_id: created.id,
                    p_movement_type: 'opening',
                    p_quantity_delta: opening_stock,
                    p_notes: 'Opening stock',
                    p_unit_cost_paise: fields.unit_cost_paise,
                    p_recorded_by: auth.user.id,
                });
            }

            const { data: reloaded } = await supabase.from('inventory_items').select('*').eq('id', created.id).single();
            logger.info('Inventory item created', { itemId: created.id });
            return jsonResponse(201, createSuccessResponse({ item: reloaded || created }, correlationId));
        }

        if (event.httpMethod === 'PATCH' && isValidUuid(subPath)) {
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;
            const validation = validate(AdminInventoryItemUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data, error } = await supabase
                .from('inventory_items')
                .update(validation.data)
                .eq('id', subPath)
                .select('*')
                .single();
            if (error) {
                if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Inventory item not found', statusCode: 404 }, correlationId));
                throw error;
            }
            return jsonResponse(200, createSuccessResponse({ item: data }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

