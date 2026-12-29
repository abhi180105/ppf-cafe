-- Migration 015: Phase 4E Order Creation RPC Update
-- Description: Extends create_order_server to support requested payment method (cash/upi),
-- server-side promotion validation, combo constituent availability checks, and tracking_token.
-- New orders always start with payment_status = 'unpaid' (manual owner confirmation required).

DROP FUNCTION IF EXISTS create_order_server(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, NUMERIC, NUMERIC, JSONB, TEXT);

CREATE OR REPLACE FUNCTION create_order_server(
    p_customer_name TEXT,
    p_phone TEXT,
    p_address TEXT,
    p_order_type TEXT,
    p_order_mode TEXT,
    p_scheduled_for TIMESTAMPTZ,
    p_special_instructions TEXT,
    p_delivery_latitude NUMERIC,
    p_delivery_longitude NUMERIC,
    p_items JSONB,
    p_idempotency_key TEXT,
    p_payment_method_requested TEXT DEFAULT 'cash',
    p_promo_code TEXT DEFAULT NULL,
    p_tracking_token TEXT DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_order_id UUID;
    v_order_number TEXT;
    v_subtotal_paise INT := 0;
    v_discount_paise INT := 0;
    v_total_paise INT := 0;
    v_item JSONB;
    v_qty INT;
    v_menu_item RECORD;
    v_combo RECORD;
    v_promo RECORD;
    v_unavailable_combo_item BOOLEAN;
    v_idempotency_exists BOOLEAN;
    v_clean_promo TEXT;
BEGIN
    SELECT EXISTS(SELECT 1 FROM orders WHERE idempotency_key = p_idempotency_key)
    INTO v_idempotency_exists;
    IF v_idempotency_exists THEN
        RETURN jsonb_build_object('success', false, 'error', 'Duplicate order submission', 'code', 'IDEMPOTENCY_CONFLICT');
    END IF;

    IF p_order_type NOT IN ('dine_in', 'takeaway', 'delivery') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid order type');
    END IF;
    IF p_order_mode NOT IN ('ASAP', 'Scheduled') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid order mode');
    END IF;
    IF p_payment_method_requested NOT IN ('cash', 'upi') THEN
        RETURN jsonb_build_object('success', false, 'error', 'Invalid payment method requested');
    END IF;

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_qty := (v_item->>'quantity')::int;
        IF v_qty IS NULL OR v_qty <= 0 OR v_qty > 50 THEN
            RETURN jsonb_build_object('success', false, 'error', 'Invalid item quantity');
        END IF;

        IF COALESCE((v_item->>'is_combo')::boolean, false) THEN
            SELECT * INTO v_combo FROM combos WHERE id = (v_item->>'item_id')::uuid AND is_active = true;
            IF NOT FOUND THEN
                RETURN jsonb_build_object('success', false, 'error', 'Invalid or inactive combo');
            END IF;

            SELECT EXISTS (
                SELECT 1
                FROM combo_items ci
                JOIN menu_items mi ON mi.id = ci.menu_item_id
                WHERE ci.combo_id = v_combo.id
                  AND (NOT mi.is_active OR NOT mi.availability OR (p_order_type = 'delivery' AND NOT mi.deliverable))
            ) INTO v_unavailable_combo_item;

            IF v_unavailable_combo_item THEN
                RETURN jsonb_build_object('success', false, 'error', 'One or more items in this combo are unavailable');
            END IF;

            v_subtotal_paise := v_subtotal_paise + (v_combo.combo_price_paise * v_qty);
        ELSE
            SELECT * INTO v_menu_item FROM menu_items WHERE id = (v_item->>'item_id')::uuid AND is_active = true;
            IF NOT FOUND THEN
                RETURN jsonb_build_object('success', false, 'error', 'Invalid or unavailable menu item');
            END IF;
            IF NOT v_menu_item.availability THEN
                RETURN jsonb_build_object('success', false, 'error', 'Item not available: ' || v_menu_item.name);
            END IF;
            IF p_order_type = 'delivery' AND NOT v_menu_item.deliverable THEN
                RETURN jsonb_build_object('success', false, 'error', 'Item not deliverable: ' || v_menu_item.name);
            END IF;
            v_subtotal_paise := v_subtotal_paise + (
                CASE WHEN p_order_type = 'delivery' THEN v_menu_item.delivery_price_paise ELSE v_menu_item.dine_price_paise END
                * v_qty
            );
        END IF;
    END LOOP;

    IF p_order_type = 'delivery' AND v_subtotal_paise < 20000 THEN
        RETURN jsonb_build_object('success', false, 'error', 'Minimum order ₹200 for delivery');
    END IF;

    -- Optional server-side promo validation
    v_clean_promo := NULLIF(UPPER(TRIM(COALESCE(p_promo_code, ''))), '');
    IF v_clean_promo IS NOT NULL THEN
        SELECT * INTO v_promo
        FROM promotions
        WHERE code = v_clean_promo
          AND is_active = true
          AND valid_from <= now()
          AND valid_to >= now()
        FOR UPDATE;

        IF NOT FOUND THEN
            RETURN jsonb_build_object('success', false, 'error', 'Invalid or expired promotion code');
        END IF;

        IF v_promo.max_uses IS NOT NULL AND v_promo.used_count >= v_promo.max_uses THEN
            RETURN jsonb_build_object('success', false, 'error', 'Promotion usage limit reached');
        END IF;

        IF v_subtotal_paise < v_promo.min_order_paise THEN
            RETURN jsonb_build_object('success', false, 'error', 'Minimum order amount not met for this promotion');
        END IF;

        IF v_promo.discount_type = 'percent' THEN
            -- discount_value is stored in basis points (1000 = 10%)
            v_discount_paise := LEAST(v_subtotal_paise, (v_subtotal_paise * v_promo.discount_value) / 10000);
        ELSIF v_promo.discount_type = 'fixed' THEN
            v_discount_paise := LEAST(v_subtotal_paise, v_promo.discount_value);
        ELSE
            v_discount_paise := 0;
        END IF;

        UPDATE promotions
        SET used_count = used_count + 1
        WHERE id = v_promo.id;
    END IF;

    v_total_paise := GREATEST(0, v_subtotal_paise - v_discount_paise);

    INSERT INTO orders (
        idempotency_key, customer_name, phone, address,
        order_type, order_mode, scheduled_for,
        subtotal_paise, discount_paise, total_paise,
        special_instructions, delivery_latitude, delivery_longitude,
        status, payment_method_requested, payment_status, tracking_token
    ) VALUES (
        p_idempotency_key, p_customer_name, p_phone, NULLIF(TRIM(COALESCE(p_address, '')), ''),
        p_order_type, p_order_mode, p_scheduled_for,
        v_subtotal_paise, v_discount_paise, v_total_paise,
        NULLIF(TRIM(COALESCE(p_special_instructions, '')), ''), p_delivery_latitude, p_delivery_longitude,
        'pending', p_payment_method_requested, 'unpaid', p_tracking_token
    ) RETURNING id INTO v_order_id;

    v_order_number := 'ORD-' || UPPER(SUBSTR(REPLACE(v_order_id::text, '-', ''), 1, 8));

    FOR v_item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
        v_qty := (v_item->>'quantity')::int;
        IF COALESCE((v_item->>'is_combo')::boolean, false) THEN
            SELECT * INTO v_combo FROM combos WHERE id = (v_item->>'item_id')::uuid;
            INSERT INTO order_items (order_id, combo_id, name_snapshot, quantity, unit_price_paise, is_combo)
            VALUES (v_order_id, v_combo.id, v_combo.name, v_qty, v_combo.combo_price_paise, true);
        ELSE
            SELECT * INTO v_menu_item FROM menu_items WHERE id = (v_item->>'item_id')::uuid;
            INSERT INTO order_items (order_id, menu_item_id, name_snapshot, quantity, unit_price_paise, is_combo)
            VALUES (v_order_id, v_menu_item.id, v_menu_item.name, v_qty,
                CASE WHEN p_order_type = 'delivery' THEN v_menu_item.delivery_price_paise ELSE v_menu_item.dine_price_paise END, false);
        END IF;
    END LOOP;

    RETURN jsonb_build_object(
        'success', true,
        'order_id', v_order_id,
        'order_number', v_order_number,
        'subtotal_paise', v_subtotal_paise,
        'discount_paise', v_discount_paise,
        'total_paise', v_total_paise,
        'payment_method_requested', p_payment_method_requested,
        'payment_status', 'unpaid',
        'tracking_token', p_tracking_token
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'error', 'Order creation failed: ' || SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION create_order_server(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, NUMERIC, NUMERIC, JSONB, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION create_order_server(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, NUMERIC, NUMERIC, JSONB, TEXT, TEXT, TEXT, TEXT) FROM anon;
REVOKE ALL ON FUNCTION create_order_server(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, NUMERIC, NUMERIC, JSONB, TEXT, TEXT, TEXT, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION create_order_server(TEXT, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ, TEXT, NUMERIC, NUMERIC, JSONB, TEXT, TEXT, TEXT, TEXT) TO service_role;

