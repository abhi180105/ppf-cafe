import { describe, it, expect } from 'vitest';
import { mockAdminService } from '@/admin/services/mockAdminService';

describe('mockAdminService', () => {
  it('returns dashboard stats with sales series and popular items', async () => {
    const stats = await mockAdminService.getDashboardStats();
    expect(stats.todayRevenue).toBeGreaterThan(0);
    expect(stats.salesSeries.length).toBe(7);
    expect(stats.popularItems.length).toBeGreaterThan(0);
    expect(stats.recentOrders.length).toBeGreaterThan(0);
  });

  it('filters, paginates, and updates order status with audit log', async () => {
    const list = await mockAdminService.getOrders({ status: 'pending', limit: 5, offset: 0 });
    expect(list.orders.length).toBeGreaterThan(0);
    const target = list.orders[0];

    const updated = await mockAdminService.updateOrderStatus(target.id, 'confirmed');
    expect(updated.status).toBe('confirmed');
    expect(updated.confirmedAt).toBeTruthy();

    await expect(mockAdminService.updateOrderStatus(target.id, 'completed')).rejects.toThrow(/Invalid transition/);

    const logs = await mockAdminService.getAuditLogs();
    expect(logs.some((l) => l.entityId === target.id && l.action === 'STATUS_CHANGE')).toBe(true);
  });

  it('supports menu categories, items CRUD, and availability toggle', async () => {
    const before = await mockAdminService.getMenuData();
    const cat = await mockAdminService.saveMenuCategory({
      name: 'Seasonal Specials',
      description: 'Winter specials',
      sortOrder: 9,
      isActive: true,
    });
    expect(cat.id).toBeTruthy();

    const created = await mockAdminService.saveMenuItem({
      name: 'Test Masala Bun',
      categoryId: cat.id,
      description: 'Warm buttered bun',
      itemType: 'veg',
      dinePricePaise: 4000,
      deliveryPricePaise: 4500,
      image: '/items/bun.jpg',
      isAvailable: true,
      isDeliverable: true,
    });
    expect(created.categoryName).toBe('Seasonal Specials');

    const toggled = await mockAdminService.toggleMenuItemAvailability(created.id);
    expect(toggled.isAvailable).toBe(false);

    await expect(mockAdminService.deleteMenuCategory(cat.id)).rejects.toThrow(/still has menu items/);
    await mockAdminService.deleteMenuItem(created.id);
    await mockAdminService.deleteMenuCategory(cat.id);

    const after = await mockAdminService.getMenuData();
    expect(after.items.length).toBe(before.items.length);
  });

  it('supports combos, promotions, and duplicate code prevention', async () => {
    const combos = await mockAdminService.getCombos();
    expect(combos.length).toBeGreaterThan(0);

    const savedCombo = await mockAdminService.saveCombo({
      name: 'Tea Time Duo',
      description: 'Patties + Chai',
      image: '/items/chai.jpg',
      items: [{ menuItemId: 'item-1', name: 'Classic Aloo Patties', quantity: 1, unitPricePaise: 3000 }],
      regularPricePaise: 5500,
      comboPricePaise: 4500,
      isAvailable: true,
    });
    expect(savedCombo.id).toBeTruthy();

    await expect(
      mockAdminService.savePromotion({
        code: 'PPF15',
        title: 'Duplicate',
        description: 'Should fail',
        discountType: 'percent',
        discountValue: 10,
        minOrderPaise: 10000,
        validFrom: '2026-12-01',
        validTo: '2026-12-31',
        maxUses: 50,
        isActive: true,
      })
    ).rejects.toThrow(/already exists/);
  });

  it('creates POS bills with sequential bill numbers and tax calculation', async () => {
    const bill = await mockAdminService.createPosBill({
      customerName: 'Counter Guest',
      orderType: 'takeaway',
      paymentMethod: 'upi',
      discountPaise: 1000,
      items: [{ menuItemId: 'item-1', name: 'Classic Aloo Patties', quantity: 2, unitPricePaise: 3000 }],
    });
    expect(bill.billNumber).toMatch(/^BILL-/);
    expect(bill.subtotalPaise).toBe(6000);
    expect(bill.discountPaise).toBe(1000);
    expect(bill.taxPaise).toBe(250);
    expect(bill.totalPaise).toBe(5250);
  });

  it('supports expenses, refunds, reviews moderation, and settings', async () => {
    const expense = await mockAdminService.createExpense({
      title: 'Test Packaging',
      category: 'Packaging',
      amountPaise: 50000,
      description: 'Boxes',
      expenseDate: '2026-12-15',
    });
    expect(expense.id).toBeTruthy();
    await mockAdminService.deleteExpense(expense.id);

    const refunds = await mockAdminService.getRefunds();
    expect(refunds.length).toBeGreaterThan(0);

    const reviews = await mockAdminService.getReviews();
    const moderated = await mockAdminService.updateReviewModeration(reviews[0].id, 'published', 'Thanks!');
    expect(moderated.reply).toBe('Thanks!');

    const settings = await mockAdminService.getSettings();
    const updatedSettings = await mockAdminService.updateSettings({
      ...settings,
      hours: { ...settings.hours, deliveryRadiusKm: 5 },
    });
    expect(updatedSettings.hours.deliveryRadiusKm).toBe(5);
  });
});
