// Netlify Function: Public Approved Reviews
// GET /.netlify/functions/public/get-reviews

import type { Handler, HandlerEvent } from '@netlify/functions';
import { getSupabaseAdmin } from '../_shared/supabase';
import { createErrorResponse, createSuccessResponse, ErrorCodes, handleError } from '../_shared/errors';

export const handler: Handler = async (event: HandlerEvent) => {
    const correlationId = `req_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
    if (event.httpMethod !== 'GET') {
        return {
            statusCode: 405,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Method not allowed', statusCode: 405 }, correlationId)),
        };
    }

    try {
        const supabase = getSupabaseAdmin();
        const { data, error } = await supabase
            .from('reviews')
            .select('id, name, rating, comment, reply, created_at')
            .eq('status', 'published')
            .order('created_at', { ascending: false })
            .limit(50);
        if (error) throw error;

        return {
            statusCode: 200,
            headers: { 'Content-Type': 'application/json', 'Cache-Control': 'public, max-age=30' },
            body: JSON.stringify(createSuccessResponse({ reviews: data || [] }, correlationId)),
        };
    } catch (err) {
        return {
            statusCode: 500,
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(handleError(err, correlationId)),
        };
    }
};

