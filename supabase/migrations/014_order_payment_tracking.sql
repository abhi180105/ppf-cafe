-- Migration 014: Order Payment & Tracking Fields
-- Description: Additive fields for manual Cash/UPI payment confirmation and guest order tracking.
-- Payment status remains strictly independent from order fulfilment status.

ALTER TABLE orders
    ADD COLUMN IF NOT EXISTS payment_method_requested TEXT CHECK (payment_method_requested IN ('cash', 'upi')),
    ADD COLUMN IF NOT EXISTS payment_status TEXT NOT NULL DEFAULT 'unpaid'
        CHECK (payment_status IN ('unpaid', 'pending_confirmation', 'paid', 'refunded')),
    ADD COLUMN IF NOT EXISTS tracking_token TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_orders_tracking_token
    ON orders(tracking_token)
    WHERE tracking_token IS NOT NULL;

ALTER TABLE payments
    ADD COLUMN IF NOT EXISTS confirmed_by UUID;

