// Netlify Functions - Shared Security Utilities
// This file must NEVER be imported in frontend code

import type { HandlerEvent, HandlerContext } from '@netlify/functions';

// ============================================================
// Client IP Extraction
// ============================================================
// Netlify's edge network sets a trusted `ip` property on the Context object.
// This IP is set by Netlify's edge network and CANNOT be spoofed by the client.
// The Context object is available via the second parameter of the handler function.
// See: https://docs.netlify.com/functions/get-started/\#context-object

/**
 * Extract the trusted client IP from Netlify's Context.
 * This IP is set by Netlify's edge network and cannot be spoofed by the client.
 * Falls back to 'unknown' if Context or IP is not available.
 */
export function getTrustedClientIp(context: HandlerContext): string {
    // Netlify Functions v2 provides Context via the second parameter
    // The Context type from @netlify/types includes `ip` property
    // @ts-ignore - Context type from @netlify/types has `ip` property
    const ctx = context as unknown as { ip?: string };
    return ctx.ip ?? 'unknown';
}

/**
 * Extract client IP from request headers (fallback only).
 * WARNING: These headers CAN be spoofed by the client.
 * Use only as a last resort when trusted Context IP is unavailable.
 * This is kept for defense-in-depth, not as a primary IP source.
 */
export function getFallbackClientIp(event: HandlerEvent): string {
    // Handle missing headers object
    const headers = event.headers ?? {};
    
    // x-forwarded-for: may contain multiple IPs (client, proxies)
    // First IP is typically the original client, but can be spoofed
    const forwarded = headers['x-forwarded-for'];
    if (forwarded) {
        const ips = forwarded.split(',').map(ip => ip.trim());
        // Return first non-private IP if possible, else first
        for (const ip of ips) {
            if (!isPrivateIp(ip)) {
                return ip;
            }
        }
        // All IPs are private, return first
        return ips[0];
    }
    // Fallback to x-real-ip (also spoofable)
    if (headers['x-real-ip']) {
        return headers['x-real-ip'];
    }
    return 'unknown';
}

/**
 * Check if an IP address is in a private range (RFC 1918).
 * Used to filter out private IPs from forwarded headers.
 */
export function isPrivateIp(ip: string): boolean {
    if (ip.startsWith('10.') || ip.startsWith('192.168.')) return true;
    // 172.16.0.0/12 = 172.16.0.0 - 172.31.255.255
    const match = ip.match(/^172\.(\d+)\./);
    if (match) {
        const secondOctet = parseInt(match[1], 10);
        if (secondOctet >= 16 && secondOctet <= 31) return true;
    }
    // Loopback
    if (ip === '127.0.0.1' || ip.startsWith('127.')) return true;
    // Link-local
    if (ip.startsWith('169.254.')) return true;
    return false;
}

/**
 * Get the best available client IP for rate limiting.
 * Priority order:
 * 1. Trusted Netlify Context IP (unspoofable) - PRIMARY
 * 2. Fallback to headers (spoofable) - DEFENSE IN DEPTH ONLY
 * 3. 'unknown' - SAFE FALLBACK
 */
export function getClientIpForRateLimit(event: HandlerEvent, context: HandlerContext): string {
    // PRIMARY: Trusted Netlify Context IP (unspoofable)
    const trustedIp = getTrustedClientIp(context);
    if (trustedIp !== 'unknown') {
        return trustedIp;
    }

    // FALLBACK: Headers (spoofable) - defense in depth only
    const fallbackIp = getFallbackClientIp(event);
    return fallbackIp;
}

/**
 * Generate a rate-limit key that combines IP with user ID for authenticated users.
 * This prevents IP spoofing from bypassing limits for authenticated users.
 */
export function getRateLimitKey(
    event: HandlerEvent,
    context: HandlerContext,
    userId?: string
): string {
    const ip = getClientIpForRateLimit(event, context);
    // If user is authenticated, use user ID as primary key (unspoofable)
    // Otherwise fall back to IP (with all its limitations)
    return userId ? `user:${userId}` : `ip:${ip}`;
}
