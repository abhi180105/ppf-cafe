import { describe, it, expect } from 'vitest';
import {
  normalizeCombo,
  normalizeDashboardData,
  normalizeMenuCategory,
  normalizeMenuItem,
  normalizeOrder,
  normalizePromotion,
} from '@/admin/services/normalizers';

describe('API response normalizers', () => {
  it('maps snake_case order list row to camelCase AdminOrder with derived orderNumber', () => {
    const raw = {
      id: '123e4567-e89b-12d3-a456-426614174000',
      customer_name: 'Aarav Sharma',
      phone: '9811234501',
      address: null,
      order_type: 'dine_in',
      order_mode: 'ASAP',
      scheduled_for: null,
      subtotal_paise: 15000,
      discount_paise: 0,
      total_paise: 15000,
      status: 'pending',
      special_instructions: null,
      created_at: '2026-12-15T10:00:00Z',
      updated_at: '2026-12-15T10:00:00Z',
      confirmed_at: null,
      completed_at: null,
    };

    const normalized = normalizeOrder(raw);
    expect(normalized.id).toBe(raw.id);
    expect(normalized.orderNumber).toBe('ORD-123E4567');
    expect(normalized.customerName).toBe('Aarav Sharma');
    expect(normalized.orderType).toBe('dine_in');
    expect(normalized.orderMode).toBe('ASAP');
    expect(normalized.totalPaise).toBe(15000);
    expect(normalized.createdAt).toBe('2026-12-15T10:00:00Z');
    expect(normalized.address).toBeNull();
    expect(normalized.scheduledFor).toBeNull();
    expect(normalized.confirmedAt).toBeNull();
    expect(normalized.completedAt).toBeNull();
    expect(normalized.items).toEqual([]);
    expect(normalized.bill).toBeNull();
    expect(normalized.payments).toEqual([]);
  });

  it('normalizes full order details with items, bill, and payments', () => {
    const raw = {
      id: '123e4567-e89b-12d3-a456-426614174001',
      customer_name: 'Priya Nair',
      phone: '9876543210',
      address: 'Block B-14',
      order_type: 'delivery',
      order_mode: 'Scheduled',
      scheduled_for: '2026-12-15T12:00:00Z',
      subtotal_paise: 20000,
      discount_paise: 2000,
      total_paise: 18000,
      status: 'completed',
      special_instructions: 'Ring bell',
      created_at: '2026-12-15T10:00:00Z',
      updated_at: '2026-12-15T11:00:00Z',
      confirmed_at: '2026-12-15T10:05:00Z',
      completed_at: '2026-12-15T11:00:00Z',
      items: [
        {
          id: 'item-row-1',
          menu_item_id: 'menu-1',
          combo_id: null,
          name_snapshot: 'Paneer Masala Patties',
          quantity: 2,
          unit_price_paise: 5000,
          line_total_paise: 10000,
          is_combo: false,
          created_at: '2026-12-15T10:00:00Z',
        },
      ],
      bill: {
        id: 'bill-1',
        bill_number: 'BILL-20261215-0001',
        status: 'paid',
        payment_method: 'upi',
        paid_at: '2026-12-15T10:02:00Z',
        subtotal_paise: 20000,
        discount_paise: 2000,
        tax_paise: 900,
        total_paise: 18900,
        created_at: '2026-12-15T10:01:00Z',
      },
      payments: [
        {
          id: 'pay-1',
          method: 'upi',
          amount_paise: 18900,
          reference: 'UPI-123456',
          status: 'completed',
          processed_at: '2026-12-15T10:02:00Z',
          created_at: '2026-12-15T10:02:00Z',
        },
      ],
    };

    const normalized = normalizeOrder(raw);
    expect(normalized.items).toHaveLength(1);
    expect(normalized.items[0].nameSnapshot).toBe('Paneer Masala Patties');
    expect(normalized.items[0].unitPricePaise).toBe(5000);
    expect(normalized.items[0].lineTotalPaise).toBe(10000);
    expect(normalized.items[0].isCombo).toBe(false);

    expect(normalized.bill).not.toBeNull();
    expect(normalized.bill?.billNumber).toBe('BILL-20261215-0001');
    expect(normalized.bill?.paymentMethod).toBe('upi');
    expect(normalized.bill?.taxPaise).toBe(900);

    expect(normalized.payments).toHaveLength(1);
    expect(normalized.payments[0].amountPaise).toBe(18900);
    expect(normalized.payments[0].reference).toBe('UPI-123456');
  });

  it('provides graceful empty fallbacks for missing dashboard widget arrays without fabricating metrics', () => {
    const raw = {
      todayOrders: 4,
      todayRevenue: 52000,
      avgOrderValue: 13000,
      pendingOrders: 1,
      completedOrders: 3,
      activeStaff: 2,
      menuItems: 15,
      timezone: 'Asia/Kolkata',
      dateRange: { from: '2026-12-15T00:00:00Z', to: '2026-12-15T23:59:59Z' },
    };

    const normalized = normalizeDashboardData(raw);
    expect(normalized.todayOrders).toBe(4);
    expect(normalized.todayRevenue).toBe(52000);
    expect(normalized.salesSeries).toEqual([]);
    expect(normalized.popularItems).toEqual([]);
    expect(normalized.recentOrders).toEqual([]);
  });

  it('normalizes snake_case menu category, menu item, combo, and promotion rows', () => {
    const category = normalizeMenuCategory({
      id: 'cat-1',
      name: 'PASTA',
      description: 'Freshly tossed pasta',
      display_order: 1,
      is_active: true,
    });
    expect(category).toEqual({
      id: 'cat-1',
      name: 'PASTA',
      description: 'Freshly tossed pasta',
      sortOrder: 1,
      isActive: true,
    });

    const item = normalizeMenuItem({
      id: 'item-1',
      category_id: 'cat-1',
      menu_categories: { id: 'cat-1', name: 'PASTA' },
      name: 'White Sauce Pasta',
      description: 'Creamy pasta',
      item_type: 'veg',
      dine_price_paise: 8000,
      delivery_price_paise: 9000,
      image: '/items/whitesaucepasta.jpg',
      availability: true,
      deliverable: true,
      updated_at: '2026-12-16T00:00:00Z',
    });
    expect(item.categoryName).toBe('PASTA');
    expect(item.dinePricePaise).toBe(8000);
    expect(item.isAvailable).toBe(true);

    const combo = normalizeCombo({
      id: 'combo-1',
      name: 'Pasta + Coffee',
      description: 'Lunch deal',
      regular_price_paise: 15000,
      combo_price_paise: 12000,
      is_active: true,
      combo_items: [
        {
          menu_item_id: 'item-1',
          quantity: 1,
          menu_items: { id: 'item-1', name: 'White Sauce Pasta', dine_price_paise: 8000 },
        },
      ],
    });
    expect(combo.items[0].name).toBe('White Sauce Pasta');
    expect(combo.items[0].unitPricePaise).toBe(8000);
    expect(combo.isAvailable).toBe(true);

    const promo = normalizePromotion({
      id: 'promo-1',
      code: 'WELCOME10',
      title: 'Welcome 10%',
      description: '10% off',
      discount_type: 'percent',
      discount_value: 1000, // basis points -> 10%
      min_order_paise: 15000,
      valid_from: '2026-12-01T00:00:00Z',
      valid_to: '2026-12-31T23:59:59Z',
      max_uses: 100,
      used_count: 5,
      is_active: true,
    });
    expect(promo.discountValue).toBe(10);
    expect(promo.validFrom).toBe('2026-12-01');
    expect(promo.validTo).toBe('2026-12-31');
    expect(promo.isActive).toBe(true);
  });
});

