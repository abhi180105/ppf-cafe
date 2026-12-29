import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError } from '../_shared/errors';
import { extractIdFromSubPath, jsonResponse, requireOwnerAuth } from './_auth';

function csvEscape(val: unknown): string {
    const s = String(val ?? '');
    if (/[",\n\r]/.test(s)) {
        return `"${s.replace(/"/g, '""')}"`;
    }
    return s;
}

function toCsv(headers: string[], rows: Array<Array<unknown>>): string {
    return [headers.map(csvEscape).join(','), ...rows.map((r) => r.map(csvEscape).join(','))].join('\n');
}

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    if (event.httpMethod !== 'GET') {
        return jsonResponse(405, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId));
    }

    const auth = await requireOwnerAuth(event, correlationId);
    if (!auth.ok) return auth.response;

    const subPath = extractIdFromSubPath(event.path, '/reports') || '';
    const params = event.queryStringParameters || {};
    const now = new Date();
    const defaultFrom = new Date(now.getTime() - 30 * 86_400_000).toISOString();
    const fromIso = params.from || defaultFrom;
    const toIso = params.to || now.toISOString();
    const timezone = params.timezone || 'Asia/Kolkata';

    const supabase = getSupabaseAdmin();

    try {
        if (subPath === 'export') {
            const type = params.type || 'orders';
            let csv = '';

            if (type === 'orders' || type === 'sales') {
                const { data, error } = await supabase
                    .from('orders')
                    .select('id, order_type, status, payment_method_requested, payment_status, subtotal_paise, discount_paise, total_paise, created_at')
                    .gte('created_at', fromIso)
                    .lte('created_at', toIso)
                    .order('created_at', { ascending: false });
                if (error) throw error;
                csv = toCsv(
                    ['order_number', 'order_type', 'status', 'payment_method', 'payment_status', 'subtotal_rupees', 'discount_rupees', 'total_rupees', 'created_at'],
                    (data || []).map((o) => [
                        `ORD-${String(o.id).replace(/-/g, '').slice(0, 8).toUpperCase()}`,
                        o.order_type,
                        o.status,
                        o.payment_method_requested || '',
                        o.payment_status,
                        (o.subtotal_paise / 100).toFixed(2),
                        (o.discount_paise / 100).toFixed(2),
                        (o.total_paise / 100).toFixed(2),
                        o.created_at,
                    ])
                );
            } else if (type === 'expenses') {
                const fromDate = fromIso.slice(0, 10);
                const toDate = toIso.slice(0, 10);
                const { data, error } = await supabase
                    .from('expenses')
                    .select('title, category, amount_paise, payment_method, expense_date, description')
                    .eq('is_deleted', false)
                    .gte('expense_date', fromDate)
                    .lte('expense_date', toDate)
                    .order('expense_date', { ascending: false });
                if (error) throw error;
                csv = toCsv(
                    ['expense_date', 'title', 'category', 'payment_method', 'amount_rupees', 'description'],
                    (data || []).map((e) => [e.expense_date, e.title, e.category, e.payment_method, (e.amount_paise / 100).toFixed(2), e.description])
                );
            } else if (type === 'payments') {
                const { data, error } = await supabase
                    .from('payments')
                    .select('bill_id, method, amount_paise, reference, status, processed_at')
                    .gte('processed_at', fromIso)
                    .lte('processed_at', toIso)
                    .order('processed_at', { ascending: false });
                if (error) throw error;
                csv = toCsv(
                    ['bill_id', 'method', 'amount_rupees', 'reference', 'status', 'processed_at'],
                    (data || []).map((p) => [p.bill_id, p.method, (p.amount_paise / 100).toFixed(2), p.reference || '', p.status, p.processed_at])
                );
            } else if (type === 'inventory') {
                const { data, error } = await supabase
                    .from('inventory_items')
                    .select('name, sku, unit, current_stock, low_stock_threshold, unit_cost_paise, is_active')
                    .order('name', { ascending: true });
                if (error) throw error;
                csv = toCsv(
                    ['name', 'sku', 'unit', 'current_stock', 'low_stock_threshold', 'unit_cost_rupees', 'is_active'],
                    (data || []).map((i) => [i.name, i.sku, i.unit, i.current_stock, i.low_stock_threshold, (i.unit_cost_paise / 100).toFixed(2), i.is_active])
                );
            } else {
                return jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid export type', statusCode: 400 }, correlationId));
            }

            return {
                statusCode: 200,
                headers: {
                    'Content-Type': 'text/csv; charset=utf-8',
                    'Content-Disposition': `attachment; filename="ppf-${type}-${fromIso.slice(0, 10)}.csv"`,
                    'Cache-Control': 'no-store',
                },
                body: csv,
            };
        }

        const { data, error } = await supabase.rpc('get_owner_reports_server', {
            p_from: fromIso,
            p_to: toIso,
            p_timezone: timezone,
        });
        if (error) throw error;

        return jsonResponse(200, createSuccessResponse({ report: data, range: { from: fromIso, to: toIso, timezone } }, correlationId));
    } catch (err) {
        return jsonResponse(500, handleError(err, correlationId));
    }
};

