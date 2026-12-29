import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act } from 'react';
import { createRoot, Root } from 'react-dom/client';
import OrderTrackingModal from '@/components/OrderTrackingModal';
import { saveRecentOrderTrack, loadRecentOrderTracks } from '@/services/catalogAPI';

describe('Customer Order History', () => {
  let root: Root | null = null;
  let container: HTMLElement | null = null;

  beforeEach(() => {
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
  });

  it('renders empty state when no orders have been placed', () => {
    act(() => {
      root!.render(<OrderTrackingModal isOpen={true} onClose={() => {}} />);
    });
    expect(container?.textContent).toContain('Order History');
    expect(container?.textContent).toContain('No past orders on this device yet');
  });

  it('persists and displays placed orders in order history', () => {
    saveRecentOrderTrack({
      orderNumber: 'PPF-1042',
      total: 180,
      createdAt: '2026-12-16T01:00:00.000Z',
      itemsSummary: '2x Aloo Sandwich, 1x Cold Coffee',
      orderType: 'takeaway',
      paymentMethod: 'upi',
    });

    const saved = loadRecentOrderTracks();
    expect(saved).toHaveLength(1);
    expect(saved[0].orderNumber).toBe('PPF-1042');

    act(() => {
      root!.render(<OrderTrackingModal isOpen={true} onClose={() => {}} />);
    });
    expect(container?.textContent).toContain('PPF-1042');
    expect(container?.textContent).toContain('2x Aloo Sandwich, 1x Cold Coffee');
    expect(container?.textContent).toContain('180.00');
  });
});

