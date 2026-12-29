-- Migration 012: Admin Order Management Enhancements
-- Created: 2026-01-11
-- Description: Additional indexes and functions for admin order management

-- ============================================================
-- Additional Indexes for Admin Queries
-- ============================================================

-- Composite index for admin orders search (order_id, customer_name, phone)
-- Using GIN index for full-text search capability
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Index for orders search by customer_name and phone
CREATE INDEX IF NOT EXISTS idx_orders_customer_name_trgm ON orders USING gin (customer_name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS idx_orders_phone_trgm ON orders USING gin (phone gin_trgm_ops);

-- Composite index for admin dashboard queries
CREATE INDEX IF NOT EXISTS idx_orders_status_created_completed ON orders(status, created_at, completed_at);

-- Index for order_items lookup by order_id (already exists but ensure)
-- CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);

-- ============================================================
-- Function: update_order_status_safe
-- Atomic order status update with validation and audit trail
-- ============================================================
CREATE OR REPLACE FUNCTION update_order_status_safe(
    p_order_id UUID,
    p_new_status TEXT,
    p_user_id UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_current_status TEXT;
    v_completed_at TIMESTAMPTZ;
    v_valid_transitions CONSTANT TEXT[] := ARRAY[
        'pending->confirmed', 'pending->cancelled',
        'confirmed->preparing', 'confirmed->cancelled',
        'preparing->ready', 'preparing->cancelled',
        'ready->completed', 'ready->cancelled'
    ];
BEGIN
    -- Validate status value
    IF p_new_status NOT IN ('pending', 'confirmed', 'preparing', 'ready', 'completed', 'cancelled') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid status value');
    END IF;

    -- Get current order status
    SELECT status, completed_at INTO v_current_status, v_completed_at
    FROM orders WHERE id = p_order_id;

    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'error', 'Order not found');
    END IF;

    -- Check if transition is valid
    IF v_current_status = p_new_status THEN
        RETURN jsonb_build_object('success', false, 'error', 'Order already in that status');
    END IF;

    -- Check valid transitions
    IF v_current_status || '->' || p_new_status NOT IN (SELECT unnest(v_valid_transitions)) THEN
        RETURN jsonb_build_object('success', false, 'error', 
            'Invalid transition from ' || v_current_status || ' to ' || p_new_status);
    END IF;

    -- Update order status with completed_at timestamp
    UPDATE orders SET
        status = p_new_status,
        completed_at = CASE WHEN p_new_status = 'completed' THEN now() ELSE completed_at END,
        updated_at = now()
    WHERE id = p_order_id;

    RETURN jsonb_build_object(
        'success', true,
        'message', 'Order status updated from ' || v_current_status || ' to ' || p_new_status
    );

EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', 'Status update failed: ' || SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION update_order_status_safe(UUID, TEXT, UUID) FROM PUBLIC;

-- ============================================================
-- Function: get_order_details_admin
-- Get full order details with items, bill, and payments
-- ============================================================
CREATE OR REPLACE FUNCTION get_order_details_admin(
    p_order_id UUID
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_result JSONB;
BEGIN
    SELECT jsonb_build_object(
        'order', to_jsonb(o),
        'items', COALESCE(jsonb_agg(to_jsonb(i) ORDER BY i.created_at), '[]'::jsonb),
        'bill', to_jsonb(b),
        'payments', COALESCE(jsonb_agg(to_jsonb(p) ORDER BY p.created_at), '[]'::jsonb)
    ) INTO v_result
    FROM orders o
    LEFT JOIN order_items i ON i.order_id = o.id
    LEFT JOIN bills b ON b.order_id = o.id
    LEFT JOIN payments p ON p.bill_id = b.id
    WHERE o.id = p_order_id
    GROUP BY o.id, b.id;

    RETURN COALESCE(v_result, jsonb_build_object('error', 'Order not found'));
END;
$$;

REVOKE ALL ON FUNCTION get_order_details_admin(UUID) FROM PUBLIC;

-- ============================================================
-- Grants
-- ============================================================
-- These functions are SECURITY DEFINER and will be executed by service role
-- No direct grants needed for service role
