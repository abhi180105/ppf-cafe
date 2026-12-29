import type { HandlerResponse } from '@netlify/functions';
import { createApiError, createErrorResponse } from './errors';
import { generateCorrelationId } from './supabase';

/**
 * Extracts the subpath after `/.netlify/functions/<group>` or `/api/<group>`.
 */
export function extractSubPath(rawPath: string | undefined, group: string): string {
  const path = rawPath || '';
  const pattern = new RegExp(`^(?:\\/\\.netlify\\/functions|\\/api)\\/${group}(.*)$`);
  const match = path.match(pattern);
  return (match ? match[1] : path).replace(/\/+$/, '') || '/';
}

/**
 * Normalizes handler return values (including bare ApiResponse objects) into
 * valid Netlify HandlerResponse objects with a numerical statusCode.
 */
export function toNetlifyResponse(res: unknown): HandlerResponse {
  if (res && typeof res === 'object' && 'statusCode' in res && typeof (res as { statusCode: unknown }).statusCode === 'number') {
    return res as HandlerResponse;
  }
  const apiRes = res as { success?: boolean; error?: { statusCode?: number } } | null;
  const statusCode = apiRes?.error?.statusCode ?? (apiRes?.success ? 200 : 500);
  return {
    statusCode,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(res),
  };
}

/**
 * Builds a standardized 404 JSON response for unmatched subroutes.
 */
export function notFoundResponse(message: string, subPath: string): HandlerResponse {
  return {
    statusCode: 404,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(
      createErrorResponse(
        createApiError('NOT_FOUND', message, { path: subPath }, 404),
        generateCorrelationId()
      )
    ),
  };
}

