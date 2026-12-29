-- Migration 018: Phase 4I Inventory & Owner Reporting
-- Description: Additive inventory ledger tables, recipe mappings, atomic stock RPCs,
-- idempotent order stock deduction/reversal, and server-side owner reporting RPC.

-- 1. Inventory Items
CREATE TABLE IF NOT EXISTS inventory_items (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name TEXT NOT NULL UNIQUE,
    sku TEXT NOT NULL DEFAULT '',
    unit TEXT NOT NULL CHECK (unit IN ('kg', 'g', 'litre', 'ml', 'pieces')),
    current_stock NUMERIC(12, 3) NOT NULL DEFAULT 0 CHECK (current_stock >= 0),
    low_stock_threshold NUMERIC(12, 3) NOT NULL DEFAULT 0 CHECK (low_stock_threshold >= 0),
    unit_cost_paise INT NOT NULL DEFAULT 0 CHECK (unit_cost_paise >= 0),
    is_active BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 2. Menu Item Ingredient Mapping
CREATE TABLE IF NOT EXISTS menu_item_ingredients (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    menu_item_id UUID NOT NULL REFERENCES menu_items(id) ON DELETE CASCADE,
    inventory_item_id UUID NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
    quantity_required NUMERIC(12, 3) NOT NULL CHECK (quantity_required > 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (menu_item_id, inventory_item_id)
);

CREATE INDEX IF NOT EXISTS idx_menu_item_ingredients_menu ON menu_item_ingredients(menu_item_id);

-- 3. Immutable Inventory Movement Ledger
CREATE TABLE IF NOT EXISTS inventory_movements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    inventory_item_id UUID NOT NULL REFERENCES inventory_items(id) ON DELETE RESTRICT,
    order_id UUID REFERENCES orders(id) ON DELETE SET NULL,
    movement_type TEXT NOT NULL CHECK (
        movement_type IN ('opening', 'purchase', 'consumption', 'adjustment', 'wastage', 'return', 'correction')
    ),
    quantity_delta NUMERIC(12, 3) NOT NULL,
    balance_after NUMERIC(12, 3) NOT NULL CHECK (balance_after >= 0),
    unit_cost_paise INT,
    notes TEXT NOT NULL DEFAULT '',
    recorded_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_inventory_movements_item_created
    ON inventory_movements(inventory_item_id, created_at DESC);

CREATE UNIQUE INDEX IF NOT EXISTS idx_inventory_movements_order_deduct
    ON inventory_movements(order_id, inventory_item_id, movement_type)
    WHERE order_id IS NOT NULL AND movement_type IN ('consumption', 'return');

-- 4. RLS & Triggers
ALTER TABLE inventory_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE menu_item_ingredients ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_movements ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Staff full access inventory_items" ON inventory_items;
CREATE POLICY "Staff full access inventory_items" ON inventory_items
    FOR ALL USING (is_staff_v2());

DROP POLICY IF EXISTS "Staff full access menu_item_ingredients" ON menu_item_ingredients;
CREATE POLICY "Staff full access menu_item_ingredients" ON menu_item_ingredients
    FOR ALL USING (is_staff_v2());

DROP POLICY IF EXISTS "Staff full access inventory_movements" ON inventory_movements;
CREATE POLICY "Staff full access inventory_movements" ON inventory_movements
    FOR ALL USING (is_staff_v2());

DROP TRIGGER IF EXISTS trg_inventory_items_updated ON inventory_items;
CREATE TRIGGER trg_inventory_items_updated
    BEFORE UPDATE ON inventory_items
    FOR EACH ROW EXECUTE FUNCTION set_updated_at();

DROP TRIGGER IF EXISTS trg_inventory_items_audit ON inventory_items;
CREATE TRIGGER trg_inventory_items_audit
    AFTER INSERT OR UPDATE OR DELETE ON inventory_items
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- 5. Atomic Inventory Movement RPC
CREATE OR REPLACE FUNCTION record_inventory_movement_server(
    p_inventory_item_id UUID,
    p_movement_type TEXT,
    p_quantity_delta NUMERIC,
    p_notes TEXT DEFAULT '',
    p_unit_cost_paise INT DEFAULT NULL,
    p_recorded_by UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_item RECORD;
    v_next_stock NUMERIC(12, 3);
    v_movement_id UUID;
BEGIN
    IF p_movement_type NOT IN ('opening', 'purchase', 'consumption', 'adjustment', 'wastage', 'return', 'correction') THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Invalid movement type');
    END IF;
    IF p_quantity_delta IS NULL OR p_quantity_delta = 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Quantity delta must be non-zero');
    END IF;

    SELECT * INTO v_item FROM inventory_items WHERE id = p_inventory_item_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'NOT_FOUND', 'error', 'Inventory item not found');
    END IF;

    v_next_stock := v_item.current_stock + p_quantity_delta;
    IF v_next_stock < 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Insufficient stock for ' || v_item.name);
    END IF;

    UPDATE inventory_items
    SET current_stock = v_next_stock,
        unit_cost_paise = COALESCE(p_unit_cost_paise, unit_cost_paise)
    WHERE id = p_inventory_item_id;

    INSERT INTO inventory_movements (
        inventory_item_id, movement_type, quantity_delta, balance_after, unit_cost_paise, notes, recorded_by
    ) VALUES (
        p_inventory_item_id, p_movement_type, p_quantity_delta, v_next_stock, p_unit_cost_paise, COALESCE(TRIM(p_notes), ''), p_recorded_by
    ) RETURNING id INTO v_movement_id;

    RETURN jsonb_build_object(
        'success', true,
        'movement_id', v_movement_id,
        'inventory_item_id', p_inventory_item_id,
        'balance_after', v_next_stock
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'code', 'INTERNAL_ERROR', 'error', 'Inventory movement failed: ' || SQLERRM);
END;
$$;

-- 6. Idempotent Order Stock Deduction & Cancellation Reversal RPCs
CREATE OR REPLACE FUNCTION deduct_order_inventory_server(
    p_order_id UUID,
    p_actor_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_ing RECORD;
    v_inv RECORD;
    v_next NUMERIC(12, 3);
    v_deducted_count INT := 0;
BEGIN
    FOR v_ing IN
        SELECT
            mii.inventory_item_id,
            SUM(mii.quantity_required * oi.quantity) AS total_required
        FROM order_items oi
        JOIN menu_item_ingredients mii ON mii.menu_item_id = oi.menu_item_id
        WHERE oi.order_id = p_order_id
          AND oi.menu_item_id IS NOT NULL
        GROUP BY mii.inventory_item_id
    LOOP
        IF EXISTS (
            SELECT 1 FROM inventory_movements
            WHERE order_id = p_order_id
              AND inventory_item_id = v_ing.inventory_item_id
              AND movement_type = 'consumption'
        ) THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_inv FROM inventory_items WHERE id = v_ing.inventory_item_id FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;

        v_next := GREATEST(0, v_inv.current_stock - v_ing.total_required);
        UPDATE inventory_items SET current_stock = v_next WHERE id = v_inv.id;

        INSERT INTO inventory_movements (
            inventory_item_id, order_id, movement_type, quantity_delta, balance_after, notes, recorded_by
        ) VALUES (
            v_inv.id, p_order_id, 'consumption', -v_ing.total_required, v_next, 'Order confirmed deduction', p_actor_id
        ) ON CONFLICT DO NOTHING;

        v_deducted_count := v_deducted_count + 1;
    END LOOP;

    RETURN jsonb_build_object('success', true, 'deducted_items', v_deducted_count);
END;
$$;

CREATE OR REPLACE FUNCTION reverse_order_inventory_server(
    p_order_id UUID,
    p_actor_id UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_mov RECORD;
    v_inv RECORD;
    v_next NUMERIC(12, 3);
    v_reversed_count INT := 0;
BEGIN
    FOR v_mov IN
        SELECT inventory_item_id, ABS(quantity_delta) AS qty
        FROM inventory_movements
        WHERE order_id = p_order_id AND movement_type = 'consumption'
    LOOP
        IF EXISTS (
            SELECT 1 FROM inventory_movements
            WHERE order_id = p_order_id
              AND inventory_item_id = v_mov.inventory_item_id
              AND movement_type = 'return'
        ) THEN
            CONTINUE;
        END IF;

        SELECT * INTO v_inv FROM inventory_items WHERE id = v_mov.inventory_item_id FOR UPDATE;
        IF NOT FOUND THEN CONTINUE; END IF;

        v_next := v_inv.current_stock + v_mov.qty;
        UPDATE inventory_items SET current_stock = v_next WHERE id = v_inv.id;

        INSERT INTO inventory_movements (
            inventory_item_id, order_id, movement_type, quantity_delta, balance_after, notes, recorded_by
        ) VALUES (
            v_inv.id, p_order_id, 'return', v_mov.qty, v_next, 'Order cancelled stock reversal', p_actor_id
        ) ON CONFLICT DO NOTHING;

        v_reversed_count := v_reversed_count + 1;
    END LOOP;

    RETURN jsonb_build_object('success', true, 'reversed_items', v_reversed_count);
END;
$$;

-- 7. Server-side Owner Reporting RPC
CREATE OR REPLACE FUNCTION get_owner_reports_server(
    p_from TIMESTAMPTZ,
    p_to TIMESTAMPTZ,
    p_timezone TEXT DEFAULT 'Asia/Kolkata'
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_orders JSONB;
    v_payments JSONB;
    v_expenses JSONB;
    v_inventory JSONB;
    v_daily_sales JSONB;
    v_paid_rev INT := 0;
    v_refunds INT := 0;
    v_exp_total INT := 0;
BEGIN
    SELECT jsonb_build_object(
        'total_orders', COUNT(*),
        'pending_orders', COUNT(*) FILTER (WHERE status = 'pending'),
        'completed_orders', COUNT(*) FILTER (WHERE status = 'completed'),
        'cancelled_orders', COUNT(*) FILTER (WHERE status = 'cancelled'),
        'avg_order_value_paise', COALESCE(ROUND(AVG(total_paise) FILTER (WHERE status <> 'cancelled')), 0),
        'unpaid_orders_paise', COALESCE(SUM(total_paise) FILTER (WHERE status <> 'cancelled' AND payment_status <> 'paid'), 0)
    ) INTO v_orders
    FROM orders
    WHERE created_at >= p_from AND created_at <= p_to;

    SELECT
        COALESCE(SUM(amount_paise) FILTER (WHERE status IN ('completed', 'refunded')), 0),
        COALESCE(SUM(amount_paise) FILTER (WHERE method = 'cash' AND status = 'completed'), 0),
        COALESCE(SUM(amount_paise) FILTER (WHERE method = 'upi' AND status = 'completed'), 0)
    INTO v_paid_rev, v_exp_total, v_refunds
    FROM payments
    WHERE processed_at >= p_from AND processed_at <= p_to;

    -- Use dedicated variables cleanly
    SELECT COALESCE(SUM(amount_paise), 0) INTO v_refunds
    FROM refunds
    WHERE processed_at >= p_from AND processed_at <= p_to;

    SELECT jsonb_build_object(
        'paid_amount_paise', COALESCE((SELECT SUM(amount_paise) FROM payments WHERE status = 'completed' AND processed_at >= p_from AND processed_at <= p_to), 0),
        'cash_collections_paise', COALESCE((SELECT SUM(amount_paise) FROM payments WHERE method = 'cash' AND status = 'completed' AND processed_at >= p_from AND processed_at <= p_to), 0),
        'upi_collections_paise', COALESCE((SELECT SUM(amount_paise) FROM payments WHERE method = 'upi' AND status = 'completed' AND processed_at >= p_from AND processed_at <= p_to), 0),
        'refund_total_paise', v_refunds
    ) INTO v_payments;

    SELECT COALESCE(SUM(amount_paise), 0) INTO v_exp_total
    FROM expenses
    WHERE is_deleted = false
      AND expense_date >= (p_from AT TIME ZONE p_timezone)::date
      AND expense_date <= (p_to AT TIME ZONE p_timezone)::date;

    SELECT jsonb_build_object(
        'total_expenses_paise', v_exp_total,
        'by_category', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('category', category, 'total_paise', cat_total))
            FROM (
                SELECT category, SUM(amount_paise) AS cat_total
                FROM expenses
                WHERE is_deleted = false
                  AND expense_date >= (p_from AT TIME ZONE p_timezone)::date
                  AND expense_date <= (p_to AT TIME ZONE p_timezone)::date
                GROUP BY category
                ORDER BY cat_total DESC
            ) sub
        ), '[]'::jsonb)
    ) INTO v_expenses;

    SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb) INTO v_daily_sales
    FROM (
        SELECT
            to_char((created_at AT TIME ZONE p_timezone)::date, 'YYYY-MM-DD') AS date,
            COUNT(*) AS orders,
            COALESCE(SUM(total_paise), 0) AS revenue_paise
        FROM orders
        WHERE status <> 'cancelled'
          AND created_at >= p_from AND created_at <= p_to
        GROUP BY (created_at AT TIME ZONE p_timezone)::date
        ORDER BY (created_at AT TIME ZONE p_timezone)::date ASC
    ) d;

    SELECT jsonb_build_object(
        'total_items', COUNT(*),
        'low_stock_count', COUNT(*) FILTER (WHERE is_active = true AND current_stock <= low_stock_threshold),
        'low_stock_items', COALESCE((
            SELECT jsonb_agg(jsonb_build_object('id', id, 'name', name, 'unit', unit, 'current_stock', current_stock, 'low_stock_threshold', low_stock_threshold))
            FROM inventory_items
            WHERE is_active = true AND current_stock <= low_stock_threshold
        ), '[]'::jsonb)
    ) INTO v_inventory
    FROM inventory_items
    WHERE is_active = true;

    v_paid_rev := COALESCE((v_payments->>'paid_amount_paise')::int, 0);

    RETURN jsonb_build_object(
        'orders', v_orders,
        'payments', v_payments,
        'expenses', v_expenses,
        'inventory', v_inventory,
        'daily_sales', v_daily_sales,
        'profit_overview', jsonb_build_object(
            'paid_revenue_paise', v_paid_rev,
            'refund_total_paise', v_refunds,
            'expenses_total_paise', v_exp_total,
            'estimated_operating_surplus_paise', v_paid_rev - v_refunds - v_exp_total,
            'is_estimate', true,
            'note', 'Estimated operating surplus (confirmed payments minus refunds and recorded expenses; excludes unrecorded overhead).'
        )
    );
END;
$$;

REVOKE ALL ON FUNCTION record_inventory_movement_server(UUID, TEXT, NUMERIC, TEXT, INT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION record_inventory_movement_server(UUID, TEXT, NUMERIC, TEXT, INT, UUID) TO service_role;

REVOKE ALL ON FUNCTION deduct_order_inventory_server(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION deduct_order_inventory_server(UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION reverse_order_inventory_server(UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION reverse_order_inventory_server(UUID, UUID) TO service_role;

REVOKE ALL ON FUNCTION get_owner_reports_server(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION get_owner_reports_server(TIMESTAMPTZ, TIMESTAMPTZ, TEXT) TO service_role;

