-- Migration 017: Phase 4H Operations (Expenses, Refunds RPC, Reviews Moderation, Cafe Settings)
-- Description: Additive columns and atomic refund RPC for Phase 4H live operations.

-- 1. Expenses: soft-delete, title, payment_method, updated_by
ALTER TABLE expenses
    ADD COLUMN IF NOT EXISTS title TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS payment_method TEXT NOT NULL DEFAULT 'cash'
        CHECK (payment_method IN ('cash', 'upi', 'card', 'bank_transfer', 'other')),
    ADD COLUMN IF NOT EXISTS updated_by UUID,
    ADD COLUMN IF NOT EXISTS is_deleted BOOLEAN NOT NULL DEFAULT false;

-- 2. Reviews: moderation status, owner reply, audit trigger
ALTER TABLE reviews
    ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'published'
        CHECK (status IN ('published', 'flagged', 'hidden')),
    ADD COLUMN IF NOT EXISTS reply TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS moderated_by UUID,
    ADD COLUMN IF NOT EXISTS moderated_at TIMESTAMPTZ;

DROP TRIGGER IF EXISTS trg_reviews_audit ON reviews;
CREATE TRIGGER trg_reviews_audit
    AFTER INSERT OR UPDATE OR DELETE ON reviews
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- 3. Cafe Settings: business profile, delivery min order, billing tax, receipt text
ALTER TABLE cafe_settings
    ADD COLUMN IF NOT EXISTS cafe_name TEXT NOT NULL DEFAULT 'Prime Patties & Foods',
    ADD COLUMN IF NOT EXISTS phone TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS address TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS gstin TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS min_order_paise INT NOT NULL DEFAULT 20000,
    ADD COLUMN IF NOT EXISTS tax_percent NUMERIC(5,2) NOT NULL DEFAULT 5.00,
    ADD COLUMN IF NOT EXISTS upi_id TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS receipt_header TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS receipt_footer TEXT NOT NULL DEFAULT 'Thank you for visiting PPF Cafe!';

-- 4. Atomic Refund Recording RPC (manual Cash/UPI refund ledger)
CREATE OR REPLACE FUNCTION process_refund_server(
    p_bill_id UUID,
    p_amount_paise INT,
    p_reason TEXT,
    p_type TEXT DEFAULT 'full',
    p_processed_by UUID DEFAULT NULL
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_bill RECORD;
    v_paid_total INT := 0;
    v_refunded_so_far INT := 0;
    v_refundable INT := 0;
    v_refund_id UUID;
BEGIN
    IF p_amount_paise IS NULL OR p_amount_paise <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Refund amount must be positive');
    END IF;
    IF p_type NOT IN ('full', 'partial', 'void') THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Invalid refund type');
    END IF;

    SELECT * INTO v_bill FROM bills WHERE id = p_bill_id FOR UPDATE;
    IF NOT FOUND THEN
        RETURN jsonb_build_object('success', false, 'code', 'NOT_FOUND', 'error', 'Bill not found');
    END IF;
    IF v_bill.status IN ('void', 'refunded') THEN
        RETURN jsonb_build_object('success', false, 'code', 'CONFLICT', 'error', 'Bill is already ' || v_bill.status);
    END IF;

    SELECT COALESCE(SUM(amount_paise), 0) INTO v_paid_total
    FROM payments
    WHERE bill_id = p_bill_id AND status = 'completed';

    SELECT COALESCE(SUM(amount_paise), 0) INTO v_refunded_so_far
    FROM refunds
    WHERE bill_id = p_bill_id;

    v_refundable := GREATEST(0, v_paid_total - v_refunded_so_far);
    IF v_refundable <= 0 THEN
        RETURN jsonb_build_object('success', false, 'code', 'CONFLICT', 'error', 'No refundable paid balance remaining on this bill');
    END IF;
    IF p_amount_paise > v_refundable THEN
        RETURN jsonb_build_object('success', false, 'code', 'VALIDATION_ERROR', 'error', 'Refund amount exceeds paid balance (' || v_refundable || ' paise)');
    END IF;

    INSERT INTO refunds (bill_id, amount_paise, reason, type, processed_by, processed_at)
    VALUES (p_bill_id, p_amount_paise, TRIM(p_reason), p_type, p_processed_by, now())
    RETURNING id INTO v_refund_id;

    IF (v_refunded_so_far + p_amount_paise) >= v_paid_total THEN
        UPDATE bills SET status = 'refunded' WHERE id = p_bill_id;
        UPDATE payments SET status = 'refunded' WHERE bill_id = p_bill_id AND status = 'completed';
        IF v_bill.order_id IS NOT NULL THEN
            UPDATE orders SET payment_status = 'refunded' WHERE id = v_bill.order_id;
        END IF;
    END IF;

    RETURN jsonb_build_object(
        'success', true,
        'refund_id', v_refund_id,
        'bill_id', p_bill_id,
        'amount_paise', p_amount_paise,
        'remaining_refundable_paise', v_refundable - p_amount_paise
    );
EXCEPTION WHEN OTHERS THEN
    RETURN jsonb_build_object('success', false, 'code', 'INTERNAL_ERROR', 'error', 'Refund failed: ' || SQLERRM);
END;
$$;

REVOKE ALL ON FUNCTION process_refund_server(UUID, INT, TEXT, TEXT, UUID) FROM PUBLIC;
REVOKE ALL ON FUNCTION process_refund_server(UUID, INT, TEXT, TEXT, UUID) FROM anon;
REVOKE ALL ON FUNCTION process_refund_server(UUID, INT, TEXT, TEXT, UUID) FROM authenticated;
GRANT EXECUTE ON FUNCTION process_refund_server(UUID, INT, TEXT, TEXT, UUID) TO service_role;

