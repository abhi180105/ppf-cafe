import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';

const getSessionMock = vi.fn();
const signOutMock = vi.fn();
const signInWithPasswordMock = vi.fn();
const onAuthStateChangeMock = vi.fn(() => ({
  data: { subscription: { unsubscribe: vi.fn() } },
}));

vi.mock('@/services/supabase', () => ({
  supabase: {
    auth: {
      getSession: getSessionMock,
      signOut: signOutMock,
      signInWithPassword: signInWithPasswordMock,
      onAuthStateChange: onAuthStateChangeMock,
    },
  },
}));

describe('dataMode switching', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('defaults to mock mode when VITE_ADMIN_LIVE_API is unset', async () => {
    vi.stubEnv('VITE_ADMIN_LIVE_API', '');
    vi.resetModules();
    const { ADMIN_UI_MOCK_MODE } = await import('@/admin/services/dataMode');
    expect(ADMIN_UI_MOCK_MODE).toBe(true);
  });

  it('disables mock mode when VITE_ADMIN_LIVE_API is "true"', async () => {
    vi.stubEnv('VITE_ADMIN_LIVE_API', 'true');
    vi.resetModules();
    const { ADMIN_UI_MOCK_MODE } = await import('@/admin/services/dataMode');
    expect(ADMIN_UI_MOCK_MODE).toBe(false);
  });
});

describe('adminApi live integration', () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
  });

  afterEach(() => {
    globalThis.fetch = originalFetch;
  });

  it('throws AUTH_REQUIRED when no session token exists', async () => {
    getSessionMock.mockResolvedValue({ data: { session: null } });
    const { adminApi } = await import('@/admin/services/adminApi');

    await expect(adminApi.getOrders()).rejects.toThrow('AUTH_REQUIRED');
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('signs out and throws Session expired on 401', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'tok-1' } } });
    fetchMock.mockResolvedValue({ status: 401, json: async () => ({}) });

    const { adminApi } = await import('@/admin/services/adminApi');
    await expect(adminApi.getDashboardStats()).rejects.toThrow('Session expired');
    expect(signOutMock).toHaveBeenCalledTimes(1);
  });

  it('throws FORBIDDEN on 403', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'tok-1' } } });
    fetchMock.mockResolvedValue({ status: 403, json: async () => ({}) });

    const { adminApi } = await import('@/admin/services/adminApi');
    await expect(adminApi.getOrders()).rejects.toThrow('FORBIDDEN');
  });

  it('normalizes dashboard, orders, order details, and status update responses', async () => {
    getSessionMock.mockResolvedValue({ data: { session: { access_token: 'tok-live' } } });
    const { adminApi } = await import('@/admin/services/adminApi');

    fetchMock.mockResolvedValueOnce({
      status: 200,
      json: async () => ({
        success: true,
        data: {
          todayOrders: 4,
          todayRevenue: 120000,
          avgOrderValue: 30000,
          pendingOrders: 1,
          completedOrders: 3,
          activeStaff: 1,
          menuItems: 12,
        },
      }),
    });
    const dash = await adminApi.getDashboardStats();
    expect(dash.success).toBe(true);
    expect(dash.data.todayOrders).toBe(4);
    expect(dash.data.salesSeries).toEqual([]);
    expect(dash.data.popularItems).toEqual([]);
    expect(dash.data.recentOrders).toEqual([]);

    fetchMock.mockResolvedValueOnce({
      status: 200,
      json: async () => ({
        success: true,
        data: {
          orders: [
            {
              id: '11111111-1111-4111-8111-111111111101',
              customer_name: 'Test Guest',
              phone: '9999999999',
              order_type: 'takeaway',
              order_mode: 'ASAP',
              total_paise: 15000,
              status: 'pending',
              created_at: '2026-12-15T10:00:00Z',
              updated_at: '2026-12-15T10:00:00Z',
            },
          ],
          total: 1,
        },
      }),
    });
    const list = await adminApi.getOrders({ status: 'pending', limit: 10 });
    expect(fetchMock).toHaveBeenLastCalledWith(
      '/.netlify/functions/admin/orders?status=pending&limit=10',
      expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer tok-live' }),
      })
    );
    expect(list.data.orders[0].customerName).toBe('Test Guest');
    expect(list.data.orders[0].totalPaise).toBe(15000);

    fetchMock.mockResolvedValueOnce({
      status: 200,
      json: async () => ({
        success: true,
        data: {
          order: {
            id: '11111111-1111-4111-8111-111111111101',
            customer_name: 'Test Guest',
            total_paise: 15000,
            status: 'confirmed',
            created_at: '2026-12-15T10:00:00Z',
            updated_at: '2026-12-15T10:05:00Z',
          },
        },
      }),
    });
    const updated = await adminApi.updateOrderStatus('11111111-1111-4111-8111-111111111101', 'confirmed');
    expect(updated.data.order.customerName).toBe('Test Guest');
    expect(updated.data.order.status).toBe('confirmed');
  });

  it('extracts backend ApiError messages and detects 409 conflicts', async () => {
    const { extractApiErrorMessage, isConflictApiResponse } = await import('@/admin/services/adminApi');

    const conflictPayload = {
      success: false,
      error: {
        code: 'CONFLICT',
        message: 'Order was modified by another request.',
        statusCode: 409,
      },
    };
    expect(isConflictApiResponse(conflictPayload)).toBe(true);
    expect(extractApiErrorMessage(conflictPayload, 'Fallback')).toBe('Order was modified by another request.');
    expect(extractApiErrorMessage({}, 'Fallback')).toBe('Fallback');
  });
});

describe('AuthProvider live session restoration', () => {
  const originalFetch = globalThis.fetch;
  let fetchMock: ReturnType<typeof vi.fn>;
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    vi.clearAllMocks();
    fetchMock = vi.fn();
    globalThis.fetch = fetchMock as unknown as typeof fetch;
    vi.stubEnv('VITE_ADMIN_LIVE_API', 'true');
    vi.resetModules();
  });

  afterEach(() => {
    if (root) {
      act(() => {
        root?.unmount();
      });
      root = null;
    }
    if (container) {
      container.remove();
      container = null;
    }
    globalThis.fetch = originalFetch;
    vi.unstubAllEnvs();
    vi.resetModules();
  });

  it('restores active Supabase session and verifies owner status via verify-session', async () => {
    getSessionMock.mockResolvedValue({
      data: {
        session: {
          access_token: 'owner-jwt',
          user: { id: 'owner-uuid', email: 'admin@ppf.com' },
        },
      },
    });
    fetchMock.mockResolvedValue({
      ok: true,
      json: async () => ({ success: true, data: { staff: true } }),
    });

    const { AuthProvider, useAuth } = await import('@/admin/hooks/useAuth');

    const Probe = () => {
      const { loading, isOwner, isMockMode, user } = useAuth();
      return (
        <div data-testid="probe">
          {loading ? 'loading' : `${isMockMode ? 'mock' : 'live'}:${isOwner ? 'owner' : 'denied'}:${user?.email ?? 'none'}`}
        </div>
      );
    };

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);

    act(() => {
      root!.render(
        <AuthProvider>
          <Probe />
        </AuthProvider>
      );
    });

    const deadline = Date.now() + 2000;
    while (Date.now() < deadline && container.textContent === 'loading') {
      await act(async () => {
        await new Promise((r) => setTimeout(r, 20));
      });
    }

    expect(container.textContent).toBe('live:owner:admin@ppf.com');
    expect(fetchMock).toHaveBeenCalledWith(
      '/.netlify/functions/staff/verify-session',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer owner-jwt' }),
      })
    );
  });
});
