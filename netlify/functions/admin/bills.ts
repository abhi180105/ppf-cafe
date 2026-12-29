import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminCreateBillSchema, AdminVoidBillSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-bills' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const subId = extractIdFromSubPath(event.path, '/bills');
    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            if (subId) {
                if (!isValidUuid(subId)) {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid bill ID', statusCode: 400 }, correlationId));
                }
                const { data, error } = await supabase
                    .from('bills')
                    .select('*, bill_items(*), payments(*)')
                    .eq('id', subId)
                    .single();
                if (error) {
                    if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Bill not found', statusCode: 404 }, correlationId));
                    throw error;
                }
                return jsonResponse(200, createSuccessResponse({ bill: data }, correlationId));
            }

            const params = event.queryStringParameters || {};
            let query = supabase
                .from('bills')
                .select('*, bill_items(*), payments(*)', { count: 'exact' })
                .order('created_at', { ascending: false })
                .limit(100);

            if (params.status && ['open', 'paid', 'void', 'refunded'].includes(params.status)) {
                query = query.eq('status', params.status);
            }

            const { data, error, count } = await query;
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ bills: data || [], total: count || 0 }, correlationId));
        }

        if (event.httpMethod === 'POST' && subId && subId.endsWith('/void')) {
            const billId = subId.replace(/\/void$/, '');
            if (!isValidUuid(billId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid bill ID', statusCode: 400 }, correlationId));
            }

            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminVoidBillSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data: existing, error: fetchErr } = await supabase.from('bills').select('*').eq('id', billId).single();
            if (fetchErr) {
                if (fetchErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Bill not found', statusCode: 404 }, correlationId));
                throw fetchErr;
            }
            if (existing.status === 'void') {
                return jsonResponse(409, createErrorResponse({ code: ErrorCodes.CONFLICT, message: 'Bill is already voided', statusCode: 409 }, correlationId));
            }

            const { data: voided, error: voidErr } = await supabase
                .from('bills')
                .update({ status: 'void', voided_at: new Date().toISOString(), void_reason: validation.data.reason })
                .eq('id', billId)
                .select('*, bill_items(*), payments(*)')
                .single();
            if (voidErr) throw voidErr;

            logger.info('Bill voided', { billId, reason: validation.data.reason });
            return jsonResponse(200, createSuccessResponse({ bill: voided }, correlationId));
        }

        if (event.httpMethod === 'POST' && !subId) {
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminCreateBillSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const input = validation.data;
            let subtotalPaise = 0;
            let customerName = input.customer_name || 'Walk-in Guest';
            let phone = input.phone || '';
            let orderType = input.order_type;
            let billItemRows: Array<{
                order_item_id: string | null;
                menu_item_id: string | null;
                name_snapshot: string;
                quantity: number;
                unit_price_paise: number;
            }> = [];

            if (input.order_id) {
                const { data: existingBill } = await supabase
                    .from('bills')
                    .select('id, bill_number')
                    .eq('order_id', input.order_id)
                    .neq('status', 'void')
                    .maybeSingle();
                if (existingBill) {
                    return jsonResponse(409, createErrorResponse({
                        code: ErrorCodes.CONFLICT,
                        message: `Bill ${existingBill.bill_number} already exists for this order`,
                        statusCode: 409,
                    }, correlationId));
                }

                const { data: order, error: orderErr } = await supabase
                    .from('orders')
                    .select('*, order_items(*)')
                    .eq('id', input.order_id)
                    .single();
                if (orderErr) {
                    if (orderErr.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Order not found', statusCode: 404 }, correlationId));
                    throw orderErr;
                }
                if (order.status === 'cancelled') {
                    return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Cannot bill a cancelled order', statusCode: 400 }, correlationId));
                }

                customerName = order.customer_name;
                phone = order.phone || '';
                orderType = order.order_type;

                const orderItems = Array.isArray(order.order_items) ? order.order_items : [];
                billItemRows = orderItems.map((oi: Record<string, unknown>) => ({
                    order_item_id: String(oi.id),
                    menu_item_id: oi.menu_item_id ? String(oi.menu_item_id) : null,
                    name_snapshot: String(oi.name_snapshot),
                    quantity: Number(oi.quantity),
                    unit_price_paise: Number(oi.unit_price_paise),
                }));
                subtotalPaise = orderItems.reduce(
                    (sum: number, oi: Record<string, unknown>) => sum + Number(oi.unit_price_paise) * Number(oi.quantity),
                    0
                );
            } else if (input.items && input.items.length > 0) {
                const itemIds = input.items.map((i) => i.menu_item_id);
                const { data: dbItems, error: dbItemsErr } = await supabase
                    .from('menu_items')
                    .select('id, name, dine_price_paise, delivery_price_paise, is_active, availability')
                    .in('id', itemIds);
                if (dbItemsErr) throw dbItemsErr;

                const itemMap = new Map((dbItems || []).map((m) => [m.id, m]));
                for (const line of input.items) {
                    const dbItem = itemMap.get(line.menu_item_id);
                    if (!dbItem || !dbItem.is_active) {
                        return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'One or more menu items are invalid or inactive', statusCode: 400 }, correlationId));
                    }
                    const unitPrice = orderType === 'delivery' ? dbItem.delivery_price_paise : dbItem.dine_price_paise;
                    subtotalPaise += unitPrice * line.quantity;
                    billItemRows.push({
                        order_item_id: null,
                        menu_item_id: dbItem.id,
                        name_snapshot: dbItem.name,
                        quantity: line.quantity,
                        unit_price_paise: unitPrice,
                    });
                }
            }

            const discountPaise = Math.min(subtotalPaise, Math.max(0, input.discount_paise));
            const taxablePaise = Math.max(0, subtotalPaise - discountPaise);
            const taxPaise = Math.round((taxablePaise * input.tax_percent) / 100);
            const totalPaise = taxablePaise + taxPaise;
            const nowIso = new Date().toISOString();

            const { data: createdBill, error: billErr } = await supabase
                .from('bills')
                .insert({
                    order_id: input.order_id || null,
                    customer_name: customerName,
                    phone,
                    order_type: orderType,
                    subtotal_paise: subtotalPaise,
                    discount_paise: discountPaise,
                    tax_paise: taxPaise,
                    total_paise: totalPaise,
                    status: input.mark_paid ? 'paid' : 'open',
                    payment_method: input.mark_paid ? input.payment_method : null,
                    paid_at: input.mark_paid ? nowIso : null,
                })
                .select('*')
                .single();
            if (billErr) throw billErr;

            if (billItemRows.length > 0) {
                const { error: biErr } = await supabase
                    .from('bill_items')
                    .insert(billItemRows.map((row) => ({ ...row, bill_id: createdBill.id })));
                if (biErr) throw biErr;
            }

            if (input.mark_paid && totalPaise > 0) {
                const { error: payErr } = await supabase.from('payments').insert({
                    bill_id: createdBill.id,
                    method: input.payment_method,
                    amount_paise: totalPaise,
                    reference: input.payment_reference || null,
                    status: 'completed',
                    processed_at: nowIso,
                    confirmed_by: auth.user.id,
                });
                if (payErr) throw payErr;

                if (input.order_id) {
                    await supabase.from('orders').update({ payment_status: 'paid' }).eq('id', input.order_id);
                }
            }

            const { data: fullBill } = await supabase
                .from('bills')
                .select('*, bill_items(*), payments(*)')
                .eq('id', createdBill.id)
                .single();

            logger.info('Bill created', { billId: createdBill.id, billNumber: createdBill.bill_number, totalPaise });
            return jsonResponse(201, createSuccessResponse({ bill: fullBill || createdBill }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

