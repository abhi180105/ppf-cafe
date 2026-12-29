// Netlify Functions - Admin Orders Tests

import { describe, it, expect } from 'vitest';
import { AdminOrdersQuerySchema, AdminOrderStatusUpdateSchema, AdminDashboardQuerySchema } from '../_shared/validation';
import { buildOrdersSearchFilter, isValidUuid } from './orders';

describe('AdminOrdersQuerySchema', () => {
    it('should validate default query parameters', () => {
        const result = AdminOrdersQuerySchema.parse({});
        expect(result.limit).toBe(50);
        expect(result.offset).toBe(0);
        expect(result.sort_by).toBe('created_at');
        expect(result.sort_order).toBe('desc');
    });

    it('should validate status filter', () => {
        const result = AdminOrdersQuerySchema.parse({ status: 'pending' });
        expect(result.status).toBe('pending');
    });

    it('should reject invalid status', () => {
        expect(() => AdminOrdersQuerySchema.parse({ status: 'invalid' })).toThrow();
    });

    it('should validate date range', () => {
        const result = AdminOrdersQuerySchema.parse({ 
            from: '2024-01-01T00:00:00.000Z',
            to: '2024-12-31T23:59:59.000Z'
        });
        expect(result.from).toBe('2024-01-01T00:00:00.000Z');
        expect(result.to).toBe('2024-12-31T23:59:59.000Z');
    });

    it('should validate search parameter', () => {
        const result = AdminOrdersQuerySchema.parse({ search: 'order-123' });
        expect(result.search).toBe('order-123');
    });

    it('should reject search too long', () => {
        expect(() => AdminOrdersQuerySchema.parse({ search: 'a'.repeat(101) })).toThrow();
    });

    it('should validate sort options', () => {
        const result = AdminOrdersQuerySchema.parse({ sort_by: 'total_paise', sort_order: 'asc' });
        expect(result.sort_by).toBe('total_paise');
        expect(result.sort_order).toBe('asc');
    });

    it('should reject invalid sort_by', () => {
        expect(() => AdminOrdersQuerySchema.parse({ sort_by: 'invalid' })).toThrow();
    });

    it('should validate pagination limits', () => {
        expect(() => AdminOrdersQuerySchema.parse({ limit: 0 })).toThrow();
        expect(() => AdminOrdersQuerySchema.parse({ limit: 201 })).toThrow();
        expect(() => AdminOrdersQuerySchema.parse({ offset: -1 })).toThrow();
    });
});

describe('AdminOrderStatusUpdateSchema', () => {
    it('should validate valid status transitions', () => {
        const validStatuses = ['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled'];
        for (const status of validStatuses) {
            const result = AdminOrderStatusUpdateSchema.parse({ status });
            expect(result.status).toBe(status);
        }
    });

    it('should reject invalid status', () => {
        expect(() => AdminOrderStatusUpdateSchema.parse({ status: 'invalid' })).toThrow();
    });
});

describe('AdminDashboardQuerySchema', () => {
    it('should validate default timezone', () => {
        const result = AdminDashboardQuerySchema.parse({});
        expect(result.timezone).toBe('Asia/Kolkata');
    });

    it('should validate custom timezone', () => {
        const result = AdminDashboardQuerySchema.parse({ timezone: 'UTC' });
        expect(result.timezone).toBe('UTC');
    });

    it('should validate date range', () => {
        const result = AdminDashboardQuerySchema.parse({
            from: '2024-01-01T00:00:00.000Z',
            to: '2024-12-31T23:59:59.000Z'
        });
        expect(result.from).toBe('2024-01-01T00:00:00.000Z');
        expect(result.to).toBe('2024-12-31T23:59:59.000Z');
    });
});

describe('buildOrdersSearchFilter', () => {
    it('uses exact UUID match when search is a valid UUID', () => {
        const uuid = '123e4567-e89b-12d3-a456-426614174000';
        expect(isValidUuid(uuid)).toBe(true);
        expect(buildOrdersSearchFilter(uuid)).toBe(`id.eq.${uuid}`);
    });

    it('searches text columns only for normal text input', () => {
        expect(buildOrdersSearchFilter('Aarav')).toBe('customer_name.ilike.%Aarav%,phone.ilike.%Aarav%');
        expect(buildOrdersSearchFilter('9811234501')).toBe('customer_name.ilike.%9811234501%,phone.ilike.%9811234501%');
    });

    it('handles invalid UUIDs and strips unsafe PostgREST filter characters', () => {
        expect(isValidUuid('not-a-uuid')).toBe(false);
        expect(buildOrdersSearchFilter('not-a-uuid')).toBe('customer_name.ilike.%not-a-uuid%,phone.ilike.%not-a-uuid%');
        expect(buildOrdersSearchFilter('test,id.eq.1()')).toBe('customer_name.ilike.%testid.eq.1%,phone.ilike.%testid.eq.1%');
        expect(buildOrdersSearchFilter('   ')).toBeNull();
    });
});