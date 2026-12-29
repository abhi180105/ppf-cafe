// Netlify Function: Admin Dashboard Metrics
// GET /.netlify/functions/admin/dashboard

import type { Handler, HandlerEvent, HandlerContext } from '@netlify/functions';
import { getSupabaseAdmin, getUserFromToken, isStaff } from '../_shared/supabase';
import { AdminDashboardQuerySchema, validate } from '../_shared/validation';
import { handleError, handleValidationError, createSuccessResponse, createErrorResponse, ErrorCodes } from '../_shared/errors';
import { logInfo, logError, createChildLogger } from '../_shared/logging';

const handler: Handler = async (event: HandlerEvent, context: HandlerContext) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    const logger = createChildLogger({ correlationId, functionName: 'admin-dashboard' });

    if (event.httpMethod !== 'GET') return createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId);

    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader?.startsWith('Bearer ')) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Missing or invalid authorization header', statusCode: 401 }, correlationId);

    const token = authHeader.slice(7);
    const { user, error: authError } = await getUserFromToken(token);
    if (authError || !user) return createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Invalid or expired token', statusCode: 401 }, correlationId);

    // Verify staff status via staff_users table (authoritative source)
    if (!await isStaff(user.id)) return createErrorResponse({ code: ErrorCodes.FORBIDDEN, message: 'Staff access required', statusCode: 403 }, correlationId);

    const queryValidation = validate(AdminDashboardQuerySchema, event.queryStringParameters || {});
    if (!queryValidation.success) return handleValidationError(queryValidation.errors, correlationId);

    const { timezone, from, to } = queryValidation.data;

    try {
        const supabase = getSupabaseAdmin();

        // Determine date range
        // Default: today in cafe timezone
        const cafeTimezone = timezone || 'Asia/Kolkata';
        const now = new Date();
        
        // Convert to cafe timezone for "today" calculation
        const cafeTime = new Date(now.toLocaleString('en-US', { timeZone: cafeTimezone }));
        const todayStart = new Date(cafeTime);
        todayStart.setHours(0, 0, 0, 0);
        
        const todayEnd = new Date(todayStart);
        todayEnd.setHours(23, 59, 59, 999);

        const rangeFrom = from ? new Date(from) : todayStart;
        const rangeTo = to ? new Date(to) : todayEnd;

        // Single efficient aggregate query for today's metrics
        const { data: metrics, error: metricsError } = await supabase
            .from('orders')
            .select('status, total_paise, created_at')
            .gte('created_at', rangeFrom.toISOString())
            .lte('created_at', rangeTo.toISOString());

        if (metricsError) throw metricsError;

        // Also get all-time pending and completed counts
        const { data: allOrders, error: allOrdersError } = await supabase
            .from('orders')
            .select('status')
            .in('status', ['pending', 'completed']);

        if (allOrdersError) throw allOrdersError;

        // Get today's completed revenue
        const { data: completedToday, error: completedError } = await supabase
            .from('orders')
            .select('total_paise')
            .eq('status', 'completed')
            .gte('completed_at', rangeFrom.toISOString())
            .lte('completed_at', rangeTo.toISOString());

        if (completedError) throw completedError;

        // Calculate metrics
        const orders = metrics || [];
        const todayOrders = orders.length;
        const todayRevenue = completedToday?.reduce((sum, o) => sum + (o.total_paise || 0), 0) || 0;
        const avgOrderValue = todayOrders > 0 ? Math.round(todayRevenue / todayOrders) : 0;

        const allOrdersData = allOrders || [];
        const pendingOrders = allOrdersData.filter(o => o.status === 'pending').length;
        const completedOrders = allOrdersData.filter(o => o.status === 'completed').length;

        // Active staff count
        const { count: activeStaff, error: staffError } = await supabase
            .from('staff_users')
            .select('*', { count: 'exact', head: true })
            .eq('is_active', true);

        if (staffError) throw staffError;

        // Menu items count
        const { count: menuItems, error: menuError } = await supabase
            .from('menu_items')
            .select('*', { count: 'exact', head: true })
            .eq('is_active', true);

        if (menuError) throw menuError;

        logger.info('Admin dashboard metrics fetched', { 
            todayOrders, 
            todayRevenue, 
            pendingOrders, 
            completedOrders 
        });

        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createSuccessResponse({
                todayOrders,
                todayRevenue,
                avgOrderValue,
                pendingOrders,
                completedOrders,
                activeStaff: activeStaff || 0,
                menuItems: menuItems || 0,
                timezone: cafeTimezone,
                dateRange: {
                    from: rangeFrom.toISOString(),
                    to: rangeTo.toISOString()
                }
            }, correlationId))
        };
    } catch (err) {
        logError('Failed to fetch dashboard metrics', { error: err instanceof Error ? err.message : String(err) }, err instanceof Error ? err : undefined);
        return handleError(err, correlationId);
    }
};

export { handler };