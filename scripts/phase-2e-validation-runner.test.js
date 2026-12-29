import { describe, it, expect, vi } from 'vitest';
import {
  apiRequest,
  isValidUuid,
  signInWithSupabasePassword,
  validateEnvironment,
} from './phase-2e-validation-runner.js';

describe('phase-2e-validation-runner', () => {
  it('validates UUID format strictly', () => {
    expect(isValidUuid('123e4567-e89b-12d3-a456-426614174000')).toBe(true);
    expect(isValidUuid('not-a-uuid')).toBe(false);
    expect(isValidUuid('')).toBe(false);
  });

  it('fails fast on missing required env vars without exposing secret values', () => {
    expect(() => validateEnvironment({ VITE_SUPABASE_URL: 'https://example.supabase.co' })).toThrow(
      /Missing required environment variables:.*VITE_SUPABASE_ANON_KEY.*TEST_ADMIN_EMAIL/
    );
  });

  it('rejects invalid synthetic order UUIDs', () => {
    const env = {
      VITE_SUPABASE_URL: 'https://example.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'anon-key',
      TEST_ADMIN_EMAIL: 'owner@test.local',
      TEST_ADMIN_PASSWORD: 'secret-password',
      TEST_ORDER_PENDING: 'invalid-uuid',
    };
    expect(() => validateEnvironment(env)).toThrow(/Invalid UUID format in: TEST_ORDER_PENDING/);
  });

  it('authenticates via Supabase password grant using mocked fetch', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ access_token: 'mock-jwt-token', user: { id: 'user-1' } }),
    });

    const session = await signInWithSupabasePassword(
      {
        supabaseUrl: 'https://example.supabase.co',
        anonKey: 'test-anon-key',
        email: 'admin@test.local',
        password: 'test-password',
      },
      mockFetch
    );

    expect(session.accessToken).toBe('mock-jwt-token');
    expect(mockFetch).toHaveBeenCalledWith(
      'https://example.supabase.co/auth/v1/token?grant_type=password',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ apikey: 'test-anon-key' }),
      })
    );
  });

  it('throws readable error when Supabase auth fails', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      ok: false,
      status: 400,
      json: async () => ({ error_description: 'Invalid login credentials' }),
    });

    await expect(
      signInWithSupabasePassword(
        {
          supabaseUrl: 'https://example.supabase.co',
          anonKey: 'test-anon-key',
          email: 'admin@test.local',
          password: 'wrong',
        },
        mockFetch
      )
    ).rejects.toThrow(/Invalid login credentials/);
  });

  it('attaches Bearer token and parses JSON safely in apiRequest', async () => {
    const mockFetch = vi.fn().mockResolvedValue({
      status: 200,
      json: async () => ({ success: true, data: { orders: [] } }),
    });

    const res = await apiRequest(
      'http://localhost:8888',
      'GET',
      '/.netlify/functions/admin/orders',
      { token: 'jwt-123' },
      mockFetch
    );

    expect(res.status).toBe(200);
    expect(res.data.success).toBe(true);
    expect(mockFetch).toHaveBeenCalledWith(
      'http://localhost:8888/.netlify/functions/admin/orders',
      expect.objectContaining({
        method: 'GET',
        headers: expect.objectContaining({ Authorization: 'Bearer jwt-123' }),
      })
    );
  });
});

