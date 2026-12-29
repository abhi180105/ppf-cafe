// Netlify Function: Admin Order Status Update
// PATCH /.netlify/functions/admin/orders/:id/status

import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { getSupabaseAdmin, getUserFromToken, isStaff } from '../_shared/supabase';
import { AdminOrderStatusUpdateSchema, validate } from '../_shared/validation';
import { handleError, handleValidationError, createSuccessResponse, createErrorResponse, ErrorCodes } from '../_shared/errors';
import { logInfo, logError, createChildLogger } from '../_shared/logging';

// Valid status transitions based on business logic
const VALID_TRANSITIONS: Record<string, string[]> = {
    pending: ['confirmed', 'cancelled'],
    confirmed: ['preparing', 'cancelled'],
    preparing: ['ready', 'cancelled'],
    ready: ['completed', 'cancelled'],
    completed: [], // Terminal state - no transitions allowed
    cancelled: []  // Terminal state - no transitions allowed
};

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-order-status' });

    if (event.httpMethod !== 'PATCH') return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId);

    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader?.startsWith('Bearer ')) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Missing or invalid authorization header', statusCode: 401 }, correlationId);

    const token = authHeader.slice(7);
    const { user, error: authError } = await getUserFromToken(token);
    if (authError || !user) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Invalid or expired token', statusCode: 401 }, correlationId);

    // Verify staff status via staff_users table (authoritative source)
    if (!await isStaff(user.id)) return createErrorResponse({ code: ErrorCodes.FORBIDDEN, message: 'Staff access required', statusCode: 403 }, correlationId);

    // Extract order ID from path
    const pathParts = event.path.split('/');
    const orderId = pathParts[pathParts.length - 2]; // /admin/orders/:id/status
    
    if (!orderId || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderId)) {
        return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid order ID', statusCode: 400 }, correlationId);
    }

    if (!event.body) return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Request body required', statusCode: 400 }, correlationId);

    let body: unknown;
    try { body = JSON.parse(event.body); } catch { return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid JSON', statusCode: 400 }, correlationId); }

    const bodyValidation = validate(AdminOrderStatusUpdateSchema, body);
    if (!bodyValidation.success) return handleValidationError(bodyValidation.errors, correlationId);

    const { status: newStatus } = bodyValidation.data;

    try {
        const supabase = getSupabaseAdmin();

        // Fetch current order
        const { data: order, error: orderError } = await supabase
            .from('orders')
            .select('id, status, completed_at')
            .eq('id', orderId)
            .single();

        if (orderError) {
            if (orderError.code === 'PGRST116') {
                return createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Order not found', statusCode: 404 }, correlationId);
            }
            throw orderError;
        }

        const currentStatus = order.status;

        // Check if transition is valid
        const validNextStatuses = VALID_TRANSITIONS[currentStatus] || [];
        if (!validNextStatuses.includes(newStatus)) {
            return createErrorResponse({ 
                code: ErrorCodes.VALIDATION_ERROR, 
                message: `Invalid status transition from '${currentStatus}' to '${newStatus}'. Valid transitions: ${validNextStatuses.join(', ') || 'none (terminal state)'}`, 
                statusCode: 400 
            }, correlationId);
        }

        // Check for concurrent modification using optimistic locking
        const { data: updatedOrder, error: updateError } = await supabase
            .from('orders')
            .update({ 
                status: newStatus,
                completed_at: newStatus === 'completed' ? new Date().toISOString() : null,
                updated_at: new Date().toISOString()
            })
            .eq('id', orderId)
            .eq('status', currentStatus) // Optimistic locking: only update if status hasn't changed
            .select()
            .single();

        if (updateError) {
            if (updateError.code === 'PGRST116') {
                // No rows updated - status was changed by another request
                return createErrorResponse({ 
                    code: ErrorCodes.CONFLICT, 
                    message: 'Order was modified by another request. Please refresh and try again.', 
                    statusCode: 409 
                }, correlationId);
            }
            throw updateError;
        }

        logger.info('Admin order status updated', { orderId, from: currentStatus, to: newStatus, by: user.id });

        // Idempotent inventory deduction on confirmation / reversal on cancellation
        if (newStatus === 'confirmed') {
            await supabase.rpc('deduct_order_inventory_server', { p_order_id: orderId, p_actor_id: user.id });
        } else if (newStatus === 'cancelled') {
            await supabase.rpc('reverse_order_inventory_server', { p_order_id: orderId, p_actor_id: user.id });
        }

        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createSuccessResponse({
                order: updatedOrder,
                message: `Order status updated from ${currentStatus} to ${newStatus}`
            }, correlationId))
        };
    } catch (err) {
        logError('Failed to update order status', { error: err instanceof Error ? err.message : String(err) }, err instanceof Error ? err : undefined);
        return handleError(err, correlationId);
    }
};

export { handler };
