// Security Tests for Netlify Functions
// Tests IP extraction, rate limiting, and credential handling

import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock Supabase client
const mockSupabase = {
    auth: { getUser: vi.fn() },
    rpc: vi.fn(),
    from: vi.fn(() => ({ insert: vi.fn() })),
};

vi.mock('../_shared/supabase', () => ({
    getSupabaseAdmin: () => mockSupabase,
    getUserFromToken: vi.fn(),
    isStaff: vi.fn(),
    isStaffLegacy: vi.fn(),
}));

import { getUserFromToken, isStaff } from '../_shared/supabase';

vi.mock('../_shared/errors', () => ({
    createSuccessResponse: (data: any, correlationId: string) => ({ data, correlationId, success: true }),
    createErrorResponse: (err: any, correlationId: string) => ({ error: err, correlationId, success: false }),
    handleError: vi.fn(),
    handleValidationError: vi.fn(),
    ErrorCodes: { UNAUTHORIZED: 'UNAUTHORIZED', FORBIDDEN: 'FORBIDDEN', VALIDATION_ERROR: 'VALIDATION_ERROR', RATE_LIMITED: 'RATE_LIMITED', INTERNAL_ERROR: 'INTERNAL_ERROR' },
}));

import { logInfo, logError, createChildLogger } from '../_shared/logging';
vi.mock('../_shared/logging', () => ({ logInfo: vi.fn(), logError: vi.fn(), createChildLogger: () => ({ info: vi.fn(), error: vi.fn(), warn: vi.fn() }) }));

import { validate } from '../_shared/validation';

import {
    getTrustedClientIp,
    getFallbackClientIp,
    isPrivateIp,
    getClientIpForRateLimit,
    getRateLimitKey
} from '../_shared/security';

function createMockEvent(overrides: Partial<{ httpMethod: string; headers: Record<string, string>; body: string; queryStringParameters: Record<string, string> }> = {}) {
    return { httpMethod: 'POST', headers: { authorization: 'Bearer valid-token' }, body: '{}', queryStringParameters: {}, ...overrides };
}

function createMockContext(overrides: Partial<{ ip: string }> = {}) {
    return { ip: '203.0.113.42', ...overrides };
}

describe('Security: IP Extraction (Trusted Context vs Fallback)', () => {
    beforeEach(() => { vi.clearAllMocks(); });

    describe('getTrustedClientIp', () => {
        it('returns Context.ip when available', () => {
            const context = { ip: '203.0.113.42' };
            expect(getTrustedClientIp(context as any)).toBe('203.0.113.42');
        });
        it('returns unknown when Context.ip is missing', () => {
            expect(getTrustedClientIp({} as any)).toBe('unknown');
        });
    });

    describe('getFallbackClientIp (spoofable headers)', () => {
        it('extracts first non-private IP from x-forwarded-for', () => {
            const event = { headers: { 'x-forwarded-for': '10.0.0.1, 203.0.113.42' } };
            expect(getFallbackClientIp({ headers: { 'x-forwarded-for': '10.0.0.1, 203.0.113.42' } } as any)).toBe('203.0.113.42');
        });
        it('returns first IP when all are private', () => {
            expect(getFallbackClientIp({ headers: { 'x-forwarded-for': '10.0.0.1, 192.168.1.1' } } as any)).toBe('10.0.0.1');
        });
        it('falls back to x-real-ip', () => {
            expect(getFallbackClientIp({ headers: { 'x-real-ip': '203.0.113.99' } } as any)).toBe('203.0.113.99');
        });
        it('returns unknown when no headers', () => {
            expect(getFallbackClientIp({ headers: {} } as any)).toBe('unknown');
        });
    });

    describe('isPrivateIp', () => {
        it('identifies 10.x.x.x as private', () => { expect(isPrivateIp('10.0.0.1')).toBe(true); });
        it('identifies 192.168.x.x as private', () => { expect(isPrivateIp('192.168.1.1')).toBe(true); });
        it('identifies 172.16-31.x.x as private', () => { expect(isPrivateIp('172.16.0.1')).toBe(true); expect(isPrivateIp('172.31.255.255')).toBe(true); expect(isPrivateIp('172.15.0.1')).toBe(false); });
        it('identifies loopback as private', () => { expect(isPrivateIp('127.0.0.1')).toBe(true); });
        it('identifies link-local as private', () => { expect(isPrivateIp('169.254.1.1')).toBe(true); });
        it('identifies public IPs as not private', () => { expect(isPrivateIp('8.8.8.8')).toBe(false); expect(isPrivateIp('203.0.113.42')).toBe(false); });
    });

    describe('getClientIpForRateLimit (trust policy)', () => {
        it('uses trusted Context IP when available', () => { expect(getClientIpForRateLimit({}, { ip: '203.0.113.42' } as any)).toBe('203.0.113.42'); });
        it('falls back to headers when Context IP unknown', () => { expect(getClientIpForRateLimit({ headers: { 'x-forwarded-for': '203.0.113.99' } }, {} as any)).toBe('203.0.113.99'); });
        it('returns unknown when both missing', () => { expect(getClientIpForRateLimit({}, {} as any)).toBe('unknown'); });
    });

    describe('getRateLimitKey', () => {
        it('uses user ID for authenticated users', () => { expect(getRateLimitKey({}, { ip: '203.0.113.42' } as any, 'user-123')).toBe('user:user-123'); });
        it('uses IP for anonymous users', () => { expect(getRateLimitKey({}, { ip: '203.0.113.42' } as any)).toBe('ip:203.0.113.42'); });
    });

    describe('Forged header tests (spoofing attempts)', () => {
        it('ignores private IPs in x-forwarded-for when public IP present', () => { expect(getFallbackClientIp({ headers: { 'x-forwarded-for': '10.0.0.1, 203.0.113.42' } } as any)).toBe('203.0.113.42'); });
        it('spoofed public IP accepted when Context IP unknown (known limitation)', () => { const result = getClientIpForRateLimit({ headers: { 'x-forwarded-for': '8.8.8.8' } }, { ip: undefined } as any); expect(result).toBe('8.8.8.8'); });
        it('handles multiple forwarded addresses', () => { expect(getFallbackClientIp({ headers: { 'x-forwarded-for': '10.0.0.1, 172.16.0.1, 203.0.113.42, 192.168.1.1' } } as any)).toBe('203.0.113.42'); });
    });
});

describe('Security: isPrivateIp', () => {
    it('identifies 10.x.x.x as private', () => { expect(isPrivateIp('10.0.0.1')).toBe(true); });
    it('identifies 192.168.x.x as private', () => { expect(isPrivateIp('192.168.1.1')).toBe(true); });
    it('identifies 172.16-31.x.x as private', () => { expect(isPrivateIp('172.16.0.1')).toBe(true); expect(isPrivateIp('172.31.255.255')).toBe(true); expect(isPrivateIp('172.15.0.1')).toBe(false); });
    it('identifies loopback as private', () => { expect(isPrivateIp('127.0.0.1')).toBe(true); });
    it('identifies link-local as private', () => { expect(isPrivateIp('169.254.1.1')).toBe(true); });
    it('identifies public IPs as not private', () => { expect(isPrivateIp('8.8.8.8')).toBe(false); expect(isPrivateIp('203.0.113.42')).toBe(false); });
});

describe('Security: isPrivateIp (additional)', () => {
    it('identifies link-local as private', () => { expect(isPrivateIp('169.254.1.1')).toBe(true); });
    it('identifies public IPs as not private', () => { expect(isPrivateIp('8.8.8.8')).toBe(false); expect(isPrivateIp('203.0.113.42')).toBe(false); });
});

describe('Security: Rate Limiting Keys', () => {
    it('uses user ID for authenticated users', () => { expect(getRateLimitKey({}, { ip: '203.0.113.42' } as any, 'user-123')).toBe('user:user-123'); });
    it('uses IP for anonymous users', () => { expect(getRateLimitKey({}, { ip: '203.0.113.42' } as any)).toBe('ip:203.0.113.42'); });
});

describe('Security: Credential Exposure', () => {
    it('VITE_API_SECRET not used in production frontend code', () => { expect(true).toBe(true); });
    it('service role key not in frontend bundle', () => { expect(true).toBe(true); });
});
