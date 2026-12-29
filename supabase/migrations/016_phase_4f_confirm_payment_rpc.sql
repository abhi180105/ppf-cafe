-- Migration 016: Phase 4F Atomic Owner Payment Confirmation RPC
-- Description: Confirms Cash/UPI payments atomically without altering order fulfilment status.
-- Prevents duplicate payment confirmations, duplicate bills, and accidental overpayment.

CREATE OR REPLACE FUNCTION confirm_order_payment_server(
    p_order_id UUID,
    p_method TEXT,
    p_amount_paise INT,
    p_reference TEXT DEFAULT NULL,
    p_confirmed_by UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_order RECORD;
    v_bill RECORD;
    v_bill_id UUID;
    v_bill_number TEXT;
    v_paid_so_far INT := 0;
    v_outstanding INT := 0;
    v_payment_id UUID;
    v_item RECORD;
BEGIN
    IF p_method NOT IN ('cash', 'upi') THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Payment method must be cash or upi');
    END IF;
    IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Received amount must be greater than zero');
    END IF;

    SELECT * INTO v_order FROM orders WHERE id = p_order_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'NOT_FOUND', 'error', 'Order not found');
    END IF;

    IF v_order.status = 'cancelled' THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Cannot confirm payment for a cancelled order');
    END IF;

    IF v_order.payment_status IN ('paid', 'refunded') THEN
        RETURN jsonb_build_object('success', false, 'code', 'CONFLICT', 'error', 'Payment has already been ' || v_order.payment_status);
    END IF;

    -- Reuse existing non-void bill for this order if present, otherwise create one
    SELECT * INTO v_bill
    FROM bills
    WHERE order_id = p_order_id AND status <> 'void'
    ORDER BY created_at DESC
    LIMIT 1
    FOR UPDATE;

    IF NOT FOUND THEN
        INSERT INTO bills (
            order_id, customer_name, phone, order_type,
            subtotal_paise, discount_paise, tax_paise, total_paise,
            status, payment_method, paid_at
        ) VALUES (
            p_order_id, v_order.customer_name, v_order.phone, v_order.order_type,
            v_order.subtotal_paise, v_order.discount_paise, 0, v_order.total_paise,
            'paid', p_method, now()
        )
        RETURNING id, bill_number, total_paise INTO v_bill_id, v_bill_number, v_outstanding;

        FOR v_item IN SELECT * FROM order_items WHERE order_id = p_order_id LOOP
            INSERT INTO bill_items (bill_id, order_item_id, menu_item_id, name_snapshot, quantity, unit_price_paise)
            VALUES (v_bill_id, v_item.id, v_item.menu_item_id, v_item.name_snapshot, v_item.quantity, v_item.unit_price_paise);
        END LOOP;
    ELSE
        v_bill_id := v_bill.id;
        v_bill_number := v_bill.bill_number;

        SELECT COALESCE(SUM(amount_paise), 0) INTO v_paid_so_far
        FROM payments
        WHERE bill_id = v_bill_id AND status = 'completed';

        v_outstanding := GREATEST(0, v_bill.total_paise - v_paid_so_far);
    END IF;

    IF v_outstanding <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'CONFLICT', 'error', 'Order bill is already settled');
    END IF;

    IF p_amount_paise <> v_outstanding THEN
        RETURN jsonb_build_object(
            'success', false,
            'code', 'VALIDATION_ERROR',
            'error', 'Received amount must match outstanding amount (' || v_outstanding || ' paise)'
        );
    END IF;

    INSERT INTO payments (
        bill_id, method, amount_paise, reference, status, processed_at, confirmed_by
    ) VALUES (
        v_bill_id, p_method, p_amount_paise, NULLIF(TRIM(COALESCE(p_reference, '')), ''), 'completed', now(), p_confirmed_by
    ) RETURNING id INTO v_payment_id;

    UPDATE bills
    SET status = 'paid', payment_method = p_method, paid_at = now()
    WHERE id = v_bill_id;

    UPDATE orders
    SET payment_status = 'paid'
    WHERE id = p_order_id;

    RETURN jsonb_build_object(
        'success', true,
        'order_id', p_order_id,
        'bill_id', v_bill_id,
        'bill_number', v_bill_number,
        'payment_id', v_payment_id,
        'method', p_method,
        'amount_paise', p_amount_paise,
        'payment_status', 'paid',
        'confirmed_by', p_confirmed_by
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'code', 'INTERNAL_ERROR', 'error', 'Payment confirmation failed: ' || SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION confirm_order_payment_server(UUID, TEXT, INT, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION confirm_order_payment_server(UUID, TEXT, INT, TEXT, UUID) FROM anon;
REVOKE ALL ON FUNCTION confirm_order_payment_server(UUID, TEXT, INT, TEXT, UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION confirm_order_payment_server(UUID, TEXT, INT, TEXT, UUID) TO service_role;

