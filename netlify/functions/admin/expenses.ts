import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { AdminExpenseCreateSchema, AdminExpenseUpdateSchema, validate } from '../_shared/validation';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError, handleValidationError } from '../_shared/errors';
import { createChildLogger } from '../_shared/logging';
import { extractIdFromSubPath, isValidUuid, jsonResponse, parseJsonBody, requireOwnerAuth } from './_auth';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-expenses' });

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const expenseId = extractIdFromSubPath(event.path, '/expenses');
    const supabase = getSupabaseAdmin();

    try {
        if (event.httpMethod === 'GET') {
            const params = event.queryStringParameters || {};
            let query = supabase
                .from('expenses')
                .select('*', { count: 'exact' })
                .eq('is_deleted', false)
                .order('expense_date', { ascending: false })
                .order('created_at', { ascending: false })
                .limit(200);

            if (params.category) query = query.eq('category', params.category);
            if (params.from) query = query.gte('expense_date', params.from);
            if (params.to) query = query.lte('expense_date', params.to);

            const { data, error, count } = await query;
            if (error) throw error;
            return jsonResponse(200, createSuccessResponse({ expenses: data || [], total: count || 0 }, correlationId));
        }

        if (event.httpMethod === 'POST' && !expenseId) {
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminExpenseCreateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data, error } = await supabase
                .from('expenses')
                .insert({ ...validation.data, created_by: auth.user.id, updated_by: auth.user.id })
                .select('*')
                .single();
            if (error) throw error;

            logger.info('Expense recorded', { expenseId: data.id, amountPaise: data.amount_paise });
            return jsonResponse(201, createSuccessResponse({ expense: data }, correlationId));
        }

        if (event.httpMethod === 'PATCH') {
            if (!isValidUuid(expenseId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid expense ID', statusCode: 400 }, correlationId));
            }
            const parsed = parseJsonBody(event.body, correlationId);
            if (!parsed.ok) return parsed.response;

            const validation = validate(AdminExpenseUpdateSchema, parsed.data);
            if (!validation.success) return jsonResponse(400, handleValidationError(validation.errors, correlationId));

            const { data, error } = await supabase
                .from('expenses')
                .update({ ...validation.data, updated_by: auth.user.id })
                .eq('id', expenseId)
                .eq('is_deleted', false)
                .select('*')
                .single();
            if (error) {
                if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Expense not found', statusCode: 404 }, correlationId));
                throw error;
            }
            logger.info('Expense updated', { expenseId });
            return jsonResponse(200, createSuccessResponse({ expense: data }, correlationId));
        }

        if (event.httpMethod === 'DELETE') {
            if (!isValidUuid(expenseId)) {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid expense ID', statusCode: 400 }, correlationId));
            }
            // Soft deletion preserves historical expense audit trail
            const { data, error } = await supabase
                .from('expenses')
                .update({ is_deleted: true, updated_by: auth.user.id })
                .eq('id', expenseId)
                .eq('is_deleted', false)
                .select('*')
                .single();
            if (error) {
                if (error.code === 'PGRST116') return jsonResponse(404, createErrorResponse({ code: ErrorCodes.NOT_FOUND, message: 'Expense not found', statusCode: 404 }, correlationId));
                throw error;
            }
            logger.info('Expense soft-deleted', { expenseId });
            return jsonResponse(200, createSuccessResponse({ deleted: true, expense: data }, correlationId));
        }

        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

