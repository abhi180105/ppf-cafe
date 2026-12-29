import type { HandlerEvent } from '@netlify/functions';
import type { User } from '@supabase/supabase-js';
import { getSupabaseAdmin, getUserFromToken, isStaff } from '../_shared/supabase';
import { createErrorResponse, ErrorCodes, type ApiResponse } from '../_shared/errors';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function isValidUuid(value: string | undefined): value is string {
    return Boolean(value && UUID_REGEX.test(value));
}

export function extractIdFromSubPath(path: string, prefix: string): string | undefined {
    const cleanPath = path.replace(/^\/\.netlify\/functions\/admin/, '');
    if (!cleanPath.startsWith(prefix)) return undefined;
    const rest = cleanPath.slice(prefix.length).replace(/^\/+/, '');
    return rest || undefined;
}

export function parseJsonBody(rawBody: string | null, correlationId: string): { ok: true; data: unknown } | { ok: false; response: { statusCode: number; headers: Record<string, string>; body: string } } {
    if (!rawBody) {
        return {
            ok: false,
            response: jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Request body required', statusCode: 400 }, correlationId)),
        };
    }
    try {
        return { ok: true, data: JSON.parse(rawBody) };
    } catch {
        return {
            ok: false,
            response: jsonResponse(400, createErrorResponse({ code: ErrorCodes.VALIDATION_ERROR, message: 'Invalid JSON', statusCode: 400 }, correlationId)),
        };
    }
}

export function jsonResponse(statusCode: number, payload: ApiResponse<unknown>) {
    return {
        statusCode,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
    };
}

export async function requireOwnerAuth(
    event: HandlerEvent,
    correlationId: string
): Promise<
    | { ok: true; user: User }
    | { ok: false; response: { statusCode: number; headers: Record<string, string>; body: string } }
> {
    const authHeader = event.headers.authorization || event.headers.Authorization;
    if (!authHeader?.startsWith('Bearer ')) {
        return {
            ok: false,
            response: jsonResponse(401, createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Missing or invalid authorization header', statusCode: 401 }, correlationId)),
        };
    }

    const token = authHeader.slice(7);
    const { user, error: authError } = await getUserFromToken(token);
    if (authError || !user) {
        return {
            ok: false,
            response: jsonResponse(401, createErrorResponse({ code: ErrorCodes.UNAUTHORIZED, message: 'Invalid or expired token', statusCode: 401 }, correlationId)),
        };
    }

    if (!(await isStaff(user.id))) {
        return {
            ok: false,
            response: jsonResponse(403, createErrorResponse({ code: ErrorCodes.FORBIDDEN, message: 'Owner access required', statusCode: 403 }, correlationId)),
        };
    }

    return { ok: true, user };
}

export async function writeAuditEntry(
    tableName: string,
    recordId: string,
    action: 'INSERT' | 'UPDATE' | 'DELETE',
    actorId: string,
    oldData: Record<string, unknown> | null,
    newData: Record<string, unknown> | null
): Promise<void> {
    try {
        const supabase = getSupabaseAdmin();
        await supabase.from('audit_log').insert({
            table_name: tableName,
            record_id: recordId,
            action,
            user_id: actorId,
            old_data: oldData,
            new_data: newData,
        });
    } catch {
        // Best-effort application audit fallback if table triggers aren't installed yet
    }
}

