import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminComboCreateSchema, AdminComboUpdateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth, writeAuditEntry } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-combos' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const comboId = extractIdFromSubPath(event.path, '/combos');
    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            if (comboId) {
                if (!isValidUuid(comboId)) {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid combo ID', statusCode: 400 }, correlationId));
                }
                const { data, error } = await supabase
                    .from('combos')
                    .select('*, combo_items(menu_item_id, quantity, menu_items(id, name, dine_price_paise, delivery_price_paise, availability, is_active))')
                    .eq('id', comboId)
                    .single();
                if (error) {
                    if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Combo not found', statusCode: 404 }, correlationId));
                    throw error;
                }
                return jsonResponse(200, createSuccessResponse({ combo: data }, correlationId));
            }

            const { data, error } = await supabase
                .from('combos')
                .select('*, combo_items(menu_item_id, quantity, menu_items(id, name, dine_price_paise, delivery_price_paise, availability, is_active))')
                .order('name', { ascending: true });
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ combos: data || [] }, correlationId));
        }

        if (event.httpMethod === 'POST') {
            if (comboId) {
                return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminComboCreateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { items, ...comboFields } = validation.data;
            const sourceId = comboFields.source_id || `combo-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

            const { data: createdCombo, error: comboErr } = await supabase
                .from('combos')
                .insert({ ...comboFields, source_id: sourceId })
                .select('*')
                .single();
            if (comboErr) {
                if (comboErr.code === '23505') {
                    return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Combo source_id already exists', statusCode: 409 }, correlationId));
                }
                throw comboErr;
            }

            const comboItemsPayload = items.map((i) => ({
                combo_id: createdCombo.id,
                menu_item_id: i.menu_item_id,
                quantity: i.quantity,
            }));

            const { error: itemsErr } = await supabase.from('combo_items').insert(comboItemsPayload);
            if (itemsErr) {
                await supabase.from('combos').delete().eq('id', createdCombo.id);
                if (itemsErr.code === '23503') {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'One or more menu_item_id references do not exist', statusCode: 400 }, correlationId));
                }
                throw itemsErr;
            }

            const { data: fullCombo } = await supabase
                .from('combos')
                .select('*, combo_items(menu_item_id, quantity, menu_items(id, name, dine_price_paise, delivery_price_paise, availability, is_active))')
                .eq('id', createdCombo.id)
                .single();

            await writeAuditEntry('combos', createdCombo.id, 'INSERT', auth.user.id, null, fullCombo || createdCombo);
            logger.info('Combo created', { comboId: createdCombo.id });
            return jsonResponse(201, createSuccessResponse({ combo: fullCombo || createdCombo }, correlationId));
        }

        if (event.httpMethod === 'PATCH') {
            if (!isValidUuid(comboId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid combo ID', statusCode: 400 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminComboUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data: existing, error: fetchErr } = await supabase.from('combos').select('*').eq('id', comboId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Combo not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            const { items, ...comboFields } = validation.data;
            if (Object.keys(comboFields).length > 0) {
                const { error: updErr } = await supabase.from('combos').update(comboFields).eq('id', comboId);
                if (updErr) throw updErr;
            }

            if (items) {
                const { error: delItemsErr } = await supabase.from('combo_items').delete().eq('combo_id', comboId);
                if (delItemsErr) throw delItemsErr;

                const { error: insItemsErr } = await supabase.from('combo_items').insert(
                    items.map((i) => ({ combo_id: comboId, menu_item_id: i.menu_item_id, quantity: i.quantity }))
                );
                if (insItemsErr) {
                    if (insItemsErr.code === '23503') {
                        return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'One or more menu_item_id references do not exist', statusCode: 400 }, correlationId));
                    }
                    throw insItemsErr;
                }
            }

            const { data: updated, error: reloadErr } = await supabase
                .from('combos')
                .select('*, combo_items(menu_item_id, quantity, menu_items(id, name, dine_price_paise, delivery_price_paise, availability, is_active))')
                .eq('id', comboId)
                .single();
            if (reloadErr) throw reloadErr;

            await writeAuditEntry('combos', comboId, 'UPDATE', auth.user.id, existing, updated);
            logger.info('Combo updated', { comboId });
            return jsonResponse(200, createSuccessResponse({ combo: updated }, correlationId));
        }

        if (event.httpMethod === 'DELETE') {
            if (!isValidUuid(comboId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid combo ID', statusCode: 400 }, correlationId));
            }
            const { data: existing, error: fetchErr } = await supabase.from('combos').select('*').eq('id', comboId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Combo not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }

            const { count: orderRefCount, error: oErr } = await supabase
                .from('order_items')
                .select('id', { count: 'exact', head: true })
                .eq('combo_id', comboId);
            if (oErr) throw oErr;

            if ((orderRefCount || 0) > 0) {
                const { data: deactivated, error: deactErr } = await supabase
                    .from('combos')
                    .update({ is_active: false })
                    .eq('id', comboId)
                    .select('*')
                    .single();
                if (deactErr) throw deactErr;

                await writeAuditEntry('combos', comboId, 'UPDATE', auth.user.id, existing, deactivated);
                logger.info('Combo safely deactivated (referenced by orders)', { comboId });
                return jsonResponse(200, createSuccessResponse({ deactivated: true, deleted: false, combo: deactivated }, correlationId));
            }

            const { error: delErr } = await supabase.from('combos').delete().eq('id', comboId);
            if (delErr) throw delErr;

            await writeAuditEntry('combos', comboId, 'DELETE', auth.user.id, existing, null);
            logger.info('Combo deleted', { comboId });
            return jsonResponse(200, createSuccessResponse({ deleted: true, deactivated: false, id: comboId }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

