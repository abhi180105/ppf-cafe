import { describe, it, expect, vi, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { AdminApp } from '@/admin/AdminApp';

vi.mock('@/services/supabase', () => ({
  supabase: {
    auth: {
      getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
      onAuthStateChange: vi.fn(() => ({ data: { subscription: { unsubscribe: vi.fn() } } })),
      signInWithPassword: vi.fn(),
      signOut: vi.fn(),
    },
  },
}));

let activeRoot: Root | null = null;
let activeContainer: HTMLElement | null = null;

afterEach(() => {
  if (activeRoot) {
    act(() => {
      activeRoot?.unmount();
    });
    activeRoot = null;
  }
  if (activeContainer) {
    activeContainer.remove();
    activeContainer = null;
  }
  localStorage.clear();
});

async function renderAndWaitForText(initialPath: string, expectedText: string): Promise<HTMLElement> {
  const container = document.createElement('div');
  document.body.appendChild(container);
  activeContainer = container;
  const root = createRoot(container);
  activeRoot = root;

  act(() => {
    root.render(
      <MemoryRouter initialEntries={[initialPath]}>
        <Routes>
          <Route path="/admin/*" element={<AdminApp />} />
        </Routes>
      </MemoryRouter>
    );
  });

  const deadline = Date.now() + 2000;
  while (Date.now() < deadline) {
    if (container.textContent?.includes(expectedText)) {
      return container;
    }
    await act(async () => {
      await new Promise((r) => setTimeout(r, 25));
    });
  }

  return container;
}

describe('AdminApp routing', () => {
  it('redirects unauthenticated /admin to Login UI', async () => {
    const container = await renderAndWaitForText('/admin', 'Sign In');
    expect(container.textContent).toContain('PPF Cafe Admin');
    expect(container.textContent).toContain('Sign In');
  });

  const routeCases: Array<[string, string]> = [
    ['/admin/dashboard', '7-Day Sales Overview'],
    ['/admin/orders', 'Orders Management'],
    ['/admin/menu', 'Menu Management'],
    ['/admin/combos', 'Combos'],
    ['/admin/promotions', 'Promotions'],
    ['/admin/billing', 'POS & Billing'],
    ['/admin/expenses', 'Expenses'],
    ['/admin/refunds', 'Refunds'],
    ['/admin/reviews', 'Customer Reviews'],
    ['/admin/audit', 'Audit Logs'],
    ['/admin/inventory', 'Inventory'],
    ['/admin/reports', 'Reports & Exports'],
    ['/admin/settings', 'Cafe Settings'],
  ];

  it.each(routeCases)('renders %s inside AdminLayout Outlet', async (path, expectedHeading) => {
    localStorage.setItem('ppf_admin_mock_session', JSON.stringify({ email: 'admin@ppf-cafe.com' }));
    const container = await renderAndWaitForText(path, expectedHeading);
    expect(container.textContent).toContain(expectedHeading);
  });
});
