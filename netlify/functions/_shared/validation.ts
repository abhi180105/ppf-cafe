// Netlify Functions - Request Validation Schemas
// Uses Zod for runtime validation

import { z } from 'zod';

// ============================================================
// Public Menu/Status - Query Parameters
// ============================================================
export const GetMenuQuerySchema = z.object({
    category: z.string().optional(),
    type: z.enum(['veg', 'egg', 'drinks']).optional(),
    active_only: z.coerce.boolean().default(true),
    limit: z.coerce.number().int().min(1).max(100).default(50),
    offset: z.coerce.number().int().min(0).default(0),
});

export type GetMenuQuery = z.infer<typeof GetMenuQuerySchema>;

// ============================================================
// Public Review Submission
// ============================================================
export const SubmitReviewBodySchema = z.object({
    name: z.string().min(1).max(100),
    rating: z.number().int().min(1).max(5),
    comment: z.string().max(500).optional().default(''),
});

export type SubmitReviewBody = z.infer<typeof SubmitReviewBodySchema>;

// ============================================================
// Customer Order Creation
// ============================================================
export const OrderItemSchema = z.object({
    item_id: z.string().uuid(),
    quantity: z.number().int().min(1).max(50),
    is_combo: z.boolean().default(false),
});

export const PlaceOrderBodySchema = z.object({
    customer_name: z.string().trim().min(1).max(100),
    phone: z.string().trim().min(10).max(15).regex(/^\d+$/),
    address: z.string().trim().max(500).optional().default(''),
    order_type: z.enum(['dine_in', 'takeaway', 'delivery']),
    order_mode: z.enum(['ASAP', 'Scheduled']).default('ASAP'),
    scheduled_for: z.string().datetime().optional(), // ISO 8601
    special_instructions: z.string().trim().max(500).optional().default(''),
    delivery_latitude: z.number().min(-90).max(90).optional(),
    delivery_longitude: z.number().min(-180).max(180).optional(),
    items: z.array(OrderItemSchema).min(1).max(50),
    idempotency_key: z.string().uuid(), // Client-generated UUID v4
    payment_method_requested: z.enum(['cash', 'upi']).default('cash'),
    promo_code: z.string().trim().max(40).optional(),
});

export type PlaceOrderBody = z.infer<typeof PlaceOrderBodySchema>;

export const TrackOrderQuerySchema = z.object({
    token: z.string().trim().min(16).max(128).regex(/^[A-Za-z0-9_-]+$/, 'Invalid tracking token'),
});

export type TrackOrderQuery = z.infer<typeof TrackOrderQuerySchema>;

// ============================================================
// Staff Verification
// ============================================================
export const StaffVerifyBodySchema = z.object({
    // Token is passed in Authorization header, not body
});

export type StaffVerifyBody = z.infer<typeof StaffVerifyBodySchema>;

// ============================================================
// Staff Orders Query
// ============================================================
export const StaffOrdersQuerySchema = z.object({
    status: z.enum(['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled']).optional(),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
    limit: z.coerce.number().int().min(1).max(200).default(50),
    offset: z.coerce.number().int().min(0).default(0),
});

export type StaffOrdersQuery = z.infer<typeof StaffOrdersQuerySchema>;

// ============================================================
// Staff Create Bill
// ============================================================
export const CreateBillBodySchema = z.object({
    order_id: z.string().uuid(),
    payment_method: z.enum(['cash', 'upi', 'card', 'split']),
    discount_paise: z.number().int().min(0).default(0),
    tax_paise: z.number().int().min(0).default(0),
});

export type CreateBillBody = z.infer<typeof CreateBillBodySchema>;

// ============================================================
// Admin Orders Query (extends StaffOrdersQuery with search)
// ============================================================
export const AdminOrdersQuerySchema = StaffOrdersQuerySchema.extend({
    search: z.string().max(100).optional(), // order number, customer name, phone
    sort_by: z.enum(['created_at', 'total_paise', 'status']).default('created_at'),
    sort_order: z.enum(['asc', 'desc']).default('desc'),
});

export type AdminOrdersQuery = z.infer<typeof AdminOrdersQuerySchema>;

// ============================================================
// Admin Order Status Update
// ============================================================
export const AdminOrderStatusUpdateSchema = z.object({
    status: z.enum(['pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled']),
});

export type AdminOrderStatusUpdate = z.infer<typeof AdminOrderStatusUpdateSchema>;

// ============================================================
// Admin Dashboard Query
// ============================================================
export const AdminDashboardQuerySchema = z.object({
    timezone: z.string().optional().default('Asia/Kolkata'),
    from: z.string().datetime().optional(),
    to: z.string().datetime().optional(),
});

export type AdminDashboardQuery = z.infer<typeof AdminDashboardQuerySchema>;

// ============================================================
// Admin Catalog: Categories, Menu Items, Combos, Promotions
// ============================================================
export const AdminCategoryCreateSchema = z.object({
    name: z.string().trim().min(1, 'Category name is required').max(80),
    display_order: z.number().int().min(0).max(10000).optional().default(0),
    description: z.string().trim().max(300).optional(),
    is_active: z.boolean().optional(),
});

export const AdminCategoryUpdateSchema = AdminCategoryCreateSchema.partial().refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one field must be provided' }
);

export const AdminMenuItemCreateSchema = z.object({
    source_id: z.string().trim().min(1).max(100).optional(),
    category_id: z.string().uuid('Invalid category ID'),
    name: z.string().trim().min(1, 'Item name is required').max(120),
    item_type: z.enum(['veg', 'egg', 'drinks']),
    dine_price_paise: z.number().int().positive('Dine-in price must be positive'),
    delivery_price_paise: z.number().int().positive('Delivery price must be positive'),
    availability: z.boolean().optional().default(true),
    deliverable: z.boolean().optional().default(true),
    image: z.string().trim().max(500).optional().default(''),
    description: z.string().trim().max(500).optional().default(''),
    is_active: z.boolean().optional().default(true),
});

export const AdminMenuItemUpdateSchema = AdminMenuItemCreateSchema.partial().refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one field must be provided' }
);

export const AdminComboItemInputSchema = z.object({
    menu_item_id: z.string().uuid('Invalid menu item ID'),
    quantity: z.number().int().positive().max(50),
});

export const AdminComboCreateSchema = z.object({
    source_id: z.string().trim().min(1).max(100).optional(),
    name: z.string().trim().min(1, 'Combo name is required').max(120),
    description: z.string().trim().max(500).optional().default(''),
    regular_price_paise: z.number().int().positive('Regular price must be positive'),
    combo_price_paise: z.number().int().positive('Combo price must be positive'),
    image: z.string().trim().max(500).optional().default(''),
    is_active: z.boolean().optional().default(true),
    items: z.array(AdminComboItemInputSchema).min(1, 'At least one item is required in a combo'),
});

export const AdminComboUpdateSchema = AdminComboCreateSchema.partial().refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one field must be provided' }
);

export const AdminPromotionCreateSchema = z.object({
    source_id: z.string().trim().min(1).max(100).optional(),
    code: z.string().trim().min(2, 'Promo code is required').max(40).transform((v) => v.toUpperCase()),
    title: z.string().trim().min(1, 'Title is required').max(120),
    description: z.string().trim().max(500).optional().default(''),
    discount_type: z.enum(['percent', 'fixed', 'free_delivery']),
    discount_value: z.number().int().min(0),
    min_order_paise: z.number().int().min(0).optional().default(0),
    valid_from: z.string().datetime('valid_from must be an ISO datetime'),
    valid_to: z.string().datetime('valid_to must be an ISO datetime'),
    max_uses: z.number().int().positive().nullable().optional(),
    is_active: z.boolean().optional().default(true),
}).refine((data) => new Date(data.valid_to) > new Date(data.valid_from), {
    message: 'valid_to must be after valid_from',
    path: ['valid_to'],
});

export const AdminPromotionUpdateSchema = z.object({
    code: z.string().trim().min(2).max(40).transform((v) => v.toUpperCase()).optional(),
    title: z.string().trim().min(1).max(120).optional(),
    description: z.string().trim().max(500).optional(),
    discount_type: z.enum(['percent', 'fixed', 'free_delivery']).optional(),
    discount_value: z.number().int().min(0).optional(),
    min_order_paise: z.number().int().min(0).optional(),
    valid_from: z.string().datetime().optional(),
    valid_to: z.string().datetime().optional(),
    max_uses: z.number().int().positive().nullable().optional(),
    is_active: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
});

export const AdminConfirmPaymentSchema = z.object({
    method: z.enum(['cash', 'upi']),
    amount_paise: z.number().int().positive('Amount must be positive'),
    reference: z.string().trim().max(120).optional(),
});

export const AdminCreateBillSchema = z.object({
    order_id: z.string().uuid('Invalid order ID').optional(),
    customer_name: z.string().trim().max(100).optional().default('Walk-in Guest'),
    phone: z.string().trim().max(20).optional().default(''),
    order_type: z.enum(['dine_in', 'takeaway', 'delivery']).default('dine_in'),
    payment_method: z.enum(['cash', 'upi']).default('cash'),
    payment_reference: z.string().trim().max(120).optional(),
    discount_paise: z.number().int().min(0).optional().default(0),
    tax_percent: z.number().min(0).max(28).optional().default(5),
    mark_paid: z.boolean().optional().default(true),
    items: z
        .array(
            z.object({
                menu_item_id: z.string().uuid('Invalid menu item ID'),
                quantity: z.number().int().positive().max(50),
            })
        )
        .optional(),
}).refine((data) => Boolean(data.order_id) || (Array.isArray(data.items) && data.items.length > 0), {
    message: 'Either order_id or at least one item is required',
});

export const AdminVoidBillSchema = z.object({
    reason: z.string().trim().min(2, 'Void reason is required').max(300),
});

// ============================================================
// Phase 4H: Expenses, Refunds, Reviews, Settings
// ============================================================
export const AdminExpenseCreateSchema = z.object({
    title: z.string().trim().min(1, 'Title is required').max(120),
    category: z.enum(['ingredients', 'rent', 'utilities', 'staff', 'marketing', 'maintenance', 'other']),
    amount_paise: z.number().int().positive('Amount must be positive'),
    description: z.string().trim().max(500).optional().default(''),
    expense_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Invalid expense date (YYYY-MM-DD)'),
    payment_method: z.enum(['cash', 'upi', 'card', 'bank_transfer', 'other']).optional().default('cash'),
});

export const AdminExpenseUpdateSchema = AdminExpenseCreateSchema.partial().refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one field must be provided' }
);

export const AdminRefundCreateSchema = z.object({
    bill_id: z.string().uuid('Invalid bill ID'),
    amount_paise: z.number().int().positive('Refund amount must be positive'),
    reason: z.string().trim().min(3, 'Refund reason is required').max(300),
    type: z.enum(['full', 'partial', 'void']).default('full'),
});

export const AdminReviewUpdateSchema = z.object({
    status: z.enum(['published', 'flagged', 'hidden']).optional(),
    reply: z.string().trim().max(500).optional(),
}).refine((data) => data.status !== undefined || data.reply !== undefined, {
    message: 'Status or reply must be provided',
});

export const AdminCafeSettingsUpdateSchema = z.object({
    cafe_name: z.string().trim().min(1).max(120).optional(),
    phone: z.string().trim().max(30).optional(),
    address: z.string().trim().max(300).optional(),
    gstin: z.string().trim().max(30).optional(),
    is_open: z.boolean().optional(),
    open_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
    close_time: z.string().regex(/^\d{2}:\d{2}(:\d{2})?$/).optional(),
    timezone: z.string().trim().min(1).max(60).optional(),
    delivery_radius_km: z.number().int().min(0).max(50).optional(),
    min_order_paise: z.number().int().min(0).optional(),
    tax_percent: z.number().min(0).max(28).optional(),
    whatsapp_number: z.string().trim().min(8).max(20).optional(),
    upi_id: z.string().trim().max(100).optional(),
    receipt_header: z.string().trim().max(200).optional(),
    receipt_footer: z.string().trim().max(200).optional(),
}).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one setting must be provided',
});

// ============================================================
// Phase 4I: Inventory & Reporting
// ============================================================
export const AdminInventoryItemCreateSchema = z.object({
    name: z.string().trim().min(1, 'Item name is required').max(120),
    sku: z.string().trim().max(60).optional().default(''),
    unit: z.enum(['kg', 'g', 'litre', 'ml', 'pieces']),
    opening_stock: z.number().min(0).optional().default(0),
    low_stock_threshold: z.number().min(0).optional().default(0),
    unit_cost_paise: z.number().int().min(0).optional().default(0),
});

export const AdminInventoryItemUpdateSchema = z.object({
    name: z.string().trim().min(1).max(120).optional(),
    sku: z.string().trim().max(60).optional(),
    unit: z.enum(['kg', 'g', 'litre', 'ml', 'pieces']).optional(),
    low_stock_threshold: z.number().min(0).optional(),
    unit_cost_paise: z.number().int().min(0).optional(),
    is_active: z.boolean().optional(),
}).refine((data) => Object.keys(data).length > 0, {
    message: 'At least one field must be provided',
});

export const AdminInventoryMovementSchema = z.object({
    inventory_item_id: z.string().uuid('Invalid inventory item ID'),
    movement_type: z.enum(['opening', 'purchase', 'consumption', 'adjustment', 'wastage', 'return', 'correction']),
    quantity_delta: z.number().refine((v) => v !== 0, { message: 'Quantity delta must be non-zero' }),
    unit_cost_paise: z.number().int().min(0).optional(),
    notes: z.string().trim().max(300).optional().default(''),
});

export const AdminRecipeUpsertSchema = z.object({
    menu_item_id: z.string().uuid('Invalid menu item ID'),
    inventory_item_id: z.string().uuid('Invalid inventory item ID'),
    quantity_required: z.number().positive('Quantity required must be positive'),
});

// ============================================================
// Validation Helper
// ============================================================
export function validate<T>(schema: z.ZodSchema<T>, data: unknown): { success: true; data: T } | { success: false; errors: z.ZodError } {
    const result = schema.safeParse(data);
    if (result.success) {
        return { success: true, data: result.data };
    }
    return { success: false, errors: result.error };
}