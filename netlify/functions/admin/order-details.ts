// Netlify Function: Admin Order Details
// GET /.netlify/functions/admin/orders/:id

import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { getSupabaseAdmin, getUserFromToken, isStaff } from '../_shared/supabase';
import { handleError, createSuccessResponse, createErrorResponse, ErrorCodes } from '../_shared/errors';
import { logInfo, logError, createChildLogger } from '../_shared/logging';

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-order-details' });

    if (event.httpMethod !== 'GET') return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId);

    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader?.startsWith('Bearer ')) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Missing or invalid authorization header', statusCode: 401 }, correlationId);

    const token = authHeader.slice(7);
    const { user, error: authError } = await getUserFromToken(token);
    if (authError || !user) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Invalid or expired token', statusCode: 401 }, correlationId);

    // Verify staff status via staff_users table (authoritative source)
    if (!await isStaff(user.id)) return createErrorResponse({ code: ErrorCodes.FORBIDDEN, message: 'Staff access required', statusCode: 403 }, correlationId);

    // Extract order ID from path
    const pathParts = event.path.split('/');
    const orderId = pathParts[pathParts.length - 1];
    
    if (!orderId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
        return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid order ID', statusCode: 400 }, correlationId);
    }

    try {
        const supabase = getSupabaseAdmin();

        // Fetch order with items
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('*')
            .eq('id', orderId)
            .single();

        if (orderError) {
            if (orderError.code === 'PGRST116') {
                return createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Order not found', statusCode: 404 }, correlationId);
            }
            throw orderError;
        }

        // Fetch order items
        const { data: items, error: itemsError } = await supabase
            .from('order_items')
            .select(`
                id,
                menu_item_id,
                combo_id,
                name_snapshot,
                quantity,
                unit_price_paise,
                line_total_paise,
                is_combo,
                created_at
            `)
            .eq('order_id', orderId);

        if (itemsError) throw itemsError;

        // Fetch related bill if exists
        const { data: bill, error: billError } = await supabase
            .from('bills')
            .select('id, bill_number, status, payment_method, paid_at, total_paise, subtotal_paise, discount_paise, tax_paise, created_at')
            .eq('order_id', orderId)
            .maybeSingle();

        if (billError && billError.code !== 'PGRST116') throw billError;

        // Fetch payments if bill exists
        let payments: any[] = [];
        if (bill) {
            const { data: billPayments, error: paymentsError } = await supabase
                .from('payments')
                .select('id, method, amount_paise, reference, status, processed_at, confirmed_by, created_at')
                .eq('bill_id', bill.id);
            
            if (paymentsError) throw paymentsError;
            payments = billPayments || [];
        }

        logger.info('Admin order details fetched', { orderId });

        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createSuccessResponse({
                order: {
                    ...order,
                    items: items || [],
                    bill: bill || null,
                    payments
                }
            }, correlationId))
        };
    } catch (err) {
        logError('Failed to fetch admin order details', { error: err instanceof Error ? err.message : String(err) }, err instanceof Error ? err : undefined);
        return handleError(err, correlationId);
    }
};

export { handler };