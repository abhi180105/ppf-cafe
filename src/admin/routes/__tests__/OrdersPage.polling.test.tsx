import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { OrdersPage } from '@/admin/routes/OrdersPage';
import { mockAdminService } from '@/admin/services/mockAdminService';
import type { AdminOrder } from '@/admin/types/admin';
import * as notificationSound from '@/admin/utils/notificationSound';

function makeOrder(overrides: Partial<AdminOrder> = {}): AdminOrder {
  return {
    id: 'ord-1',
    orderNumber: 'PPF-001',
    customerName: 'Aarav',
    phone: '9876543210',
    address: null,
    orderType: 'dine_in',
    orderMode: 'ASAP',
    scheduledFor: null,
    status: 'pending',
    subtotalPaise: 12000,
    discountPaise: 0,
    totalPaise: 12000,
    specialInstructions: null,
    createdAt: '2026-12-16T01:00:00.000Z',
    updatedAt: '2026-12-16T01:00:00.000Z',
    confirmedAt: null,
    completedAt: null,
    items: [],
    bill: null,
    payments: [],
    ...overrides,
  };
}

describe('OrdersPage auto-refresh and sound notification', () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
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
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('polls orders every 5 seconds and plays sound when a new order appears', async () => {
    const playSpy = vi.spyOn(notificationSound, 'playNewOrderSound').mockResolvedValue(true);
    const baseOrder = makeOrder();
    const newOrder = makeOrder({ id: 'ord-2', orderNumber: 'PPF-002', customerName: 'Diya' });

    const getOrdersSpy = vi
      .spyOn(mockAdminService, 'getOrders')
      .mockResolvedValueOnce({ orders: [baseOrder], total: 1, limit: 10, offset: 0 })
      .mockResolvedValueOnce({ orders: [newOrder, baseOrder], total: 2, limit: 10, offset: 0 });

    await act(async () => {
      root!.render(
        <MemoryRouter>
          <OrdersPage />
        </MemoryRouter>
      );
    });

    expect(getOrdersSpy).toHaveBeenCalledTimes(1);
    expect(playSpy).not.toHaveBeenCalled();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(getOrdersSpy).toHaveBeenCalledTimes(2);
    expect(playSpy).toHaveBeenCalledTimes(1);
    expect(container?.textContent).toContain('PPF-002');
  });

  it('does not play sound on new order when muted', async () => {
    const playSpy = vi.spyOn(notificationSound, 'playNewOrderSound').mockResolvedValue(true);
    const baseOrder = makeOrder();
    const newOrder = makeOrder({ id: 'ord-2', orderNumber: 'PPF-002' });

    vi.spyOn(mockAdminService, 'getOrders')
      .mockResolvedValueOnce({ orders: [baseOrder], total: 1, limit: 10, offset: 0 })
      .mockResolvedValueOnce({ orders: [newOrder, baseOrder], total: 2, limit: 10, offset: 0 });

    await act(async () => {
      root!.render(
        <MemoryRouter>
          <OrdersPage />
        </MemoryRouter>
      );
    });

    const soundBtn = Array.from(container!.querySelectorAll('button')).find((b) =>
      b.textContent?.includes('Sound On')
    );
    expect(soundBtn).toBeTruthy();

    act(() => {
      soundBtn!.click();
    });
    expect(container?.textContent).toContain('Muted');

    await act(async () => {
      await vi.advanceTimersByTimeAsync(5000);
    });

    expect(playSpy).not.toHaveBeenCalled();
  });
});
