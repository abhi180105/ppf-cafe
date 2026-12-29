-- Migration 011: Synchronize Audit Trigger with Corrected Implementation
-- Created: 2026-11-01
-- Description: Synchronizes the audit_trigger function with the corrected implementation
-- that was applied directly to Supabase. This migration brings the repository
-- in sync with the production database.
-- 
-- The corrected audit_trigger was applied directly to Supabase via SQL Editor
-- to fix the staff_users table audit (which uses user_id as PK instead of id).
-- This migration brings the repository in sync with that correction.

-- ============================================================
-- CORRECTED AUDIT TRIGGER FUNCTION
-- ============================================================
-- Drops the old function and creates the corrected version

-- Drop existing function first to avoid conflicts
DROP FUNCTION IF EXISTS audit_trigger() CASCADE;

-- Corrected audit trigger function with dynamic PK detection
CREATE OR REPLACE FUNCTION audit_trigger()
RETURNS TRIGGER LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
    v_user_id UUID;
    v_session_id TEXT;
    v_record_data JSONB;
    v_record_id UUID;
    v_pk_column TEXT;
BEGIN
    -- Safely extract user_id from JWT
    BEGIN
        v_user_id := auth.uid();
    EXCEPTION WHEN OTHERS THEN
        v_user_id := NULL;
    END;

    -- Safely extract session_id from JWT claims
    BEGIN
        v_session_id :=
            current_setting('request.jwt.claims', true)::json
            ->> 'session_id';
    EXCEPTION WHEN OTHERS THEN
        v_session_id := NULL;
    END;

    -- Select the appropriate row for the operation
    IF TG_OP = 'DELETE' THEN
        v_record_data := to_jsonb(OLD);
    ELSE
        v_record_data := to_jsonb(NEW);
    END IF;

    -- Dynamically identify the table's primary-key column
    SELECT a.attname
    INTO v_pk_column
    FROM pg_index i
    JOIN pg_attribute a
        ON a.attrelid = i.indrelid
       AND a.attnum = i.indkey[0]
    WHERE i.indrelid = TG_RELID
      AND i.indisprimary
      AND i.indnatts = 1;
            
    IF v_pk_column IS NULL THEN
        RAISE EXCEPTION 'Audit trigger: could not determine primary key column for table %', TG_TABLE_NAME;
    END IF;

    -- Extract the primary key value using the dynamically identified column
    IF TG_OP = 'DELETE' THEN
        EXECUTE format('SELECT ($1).%I', v_pk_column)
        USING OLD
        INTO v_record_id;
    ELSE
        EXECUTE format('SELECT ($1).%I', v_pk_column)
        USING NEW
        INTO v_record_id;
    END IF;

    IF v_record_id IS NULL THEN
        RAISE EXCEPTION
            'Audit trigger: primary key % is NULL for table %',
            v_pk_column, TG_TABLE_NAME;
    END IF;

    -- Write audit entry
    IF TG_OP = 'INSERT' THEN
        INSERT INTO public.audit_log (
            table_name, record_id, action,
            new_data, user_id, session_id
        )
        VALUES (
            TG_TABLE_NAME, v_record_id, 'INSERT',
            to_jsonb(NEW), v_user_id, v_session_id
        );

    ELSIF TG_OP = 'UPDATE' THEN
        INSERT INTO public.audit_log (
            table_name, record_id, action,
            old_data, new_data, user_id, session_id
        )
        VALUES (
            TG_TABLE_NAME, v_record_id, 'UPDATE',
            to_jsonb(OLD), to_jsonb(NEW),
            v_user_id, v_session_id
        );

    ELSIF TG_OP = 'DELETE' THEN
        INSERT INTO public.audit_log (
            table_name, record_id, action,
            old_data, user_id, session_id
        )
        VALUES (
            TG_TABLE_NAME, v_record_id, 'DELETE',
            to_jsonb(OLD), v_user_id, v_session_id
        );
    END IF;

    IF TG_OP = 'DELETE' THEN
        RETURN OLD;
    END IF;

    RETURN NEW;
END;
$$;

-- ============================================================
-- RE-APPLY ALL AUDIT TRIGGERS
-- ============================================================
-- Drop and recreate all audit triggers to ensure they use the corrected function

-- orders
DROP TRIGGER IF EXISTS trg_orders_audit ON orders;
CREATE TRIGGER trg_orders_audit AFTER INSERT OR UPDATE OR DELETE ON orders
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- bills
DROP TRIGGER IF EXISTS trg_bills_audit ON bills;
CREATE TRIGGER trg_bills_audit AFTER INSERT OR UPDATE OR DELETE ON bills
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- payments
DROP TRIGGER IF EXISTS trg_payments_audit ON payments;
CREATE TRIGGER trg_payments_audit AFTER INSERT OR UPDATE OR DELETE ON payments
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- cafe_settings
DROP TRIGGER IF EXISTS trg_cafe_settings_audit ON cafe_settings;
CREATE TRIGGER trg_cafe_settings_audit AFTER INSERT OR UPDATE OR DELETE ON cafe_settings
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- expenses
DROP TRIGGER IF EXISTS trg_expenses_audit ON expenses;
CREATE TRIGGER trg_expenses_audit AFTER INSERT OR UPDATE OR DELETE ON expenses
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- refunds
DROP TRIGGER IF EXISTS trg_refunds_audit ON refunds;
CREATE TRIGGER trg_refunds_audit AFTER INSERT OR UPDATE OR DELETE ON refunds
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- staff_users (uses user_id as PK)
DROP TRIGGER IF EXISTS trg_staff_users_audit ON staff_users;
CREATE TRIGGER trg_staff_users_audit AFTER INSERT OR UPDATE OR DELETE ON staff_users
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

-- ============================================================
-- PERMISSIONS
-- ============================================================
-- Ensure the audit trigger function is only executable by service_role and postgres
REVOKE ALL ON FUNCTION audit_trigger() FROM PUBLIC;
REVOKE ALL ON FUNCTION audit_trigger() FROM anon;
REVOKE ALL ON FUNCTION audit_trigger() FROM authenticated;
GRANT EXECUTE ON FUNCTION audit_trigger() TO service_role;
GRANT ALL ON FUNCTION audit_trigger() TO postgres;

-- ============================================================
-- VERIFICATION
-- ============================================================
-- Verify function exists and has correct properties
DO $$
BEGIN
    -- Verify function exists and is SECURITY DEFINER
    ASSERT EXISTS (
        SELECT 1 FROM pg_proc 
        WHERE proname = 'audit_trigger' 
        AND prosecdef = true
        AND proconfig @> ARRAY['search_path=public']
    ), 'audit_trigger: missing or not SECURITY DEFINER or missing search_path';

    -- Verify triggers exist on all 7 audited tables
    ASSERT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_orders_audit'
    ), 'Missing trg_orders_audit';
    ASSERT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_bills_audit'
    ), 'Missing trg_bills_audit';
    ASSERT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_payments_audit'
    ), 'Missing trg_payments_audit';
    ASSERT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_cafe_settings_audit'
    ), 'Missing trg_cafe_settings_audit';
    ASSERT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_expenses_audit'
    ), 'Missing trg_expenses_audit';
    ASSERT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_refunds_audit'
    ), 'Missing trg_refunds_audit';
    ASSERT EXISTS (
        SELECT 1 FROM pg_trigger WHERE tgname = 'trg_staff_users_audit'
    ), 'Missing trg_staff_users_audit';

    -- Verify EXECUTE permissions
    ASSERT NOT has_function_privilege('anon', 'audit_trigger()', 'EXECUTE'),
        'anon should not have EXECUTE on audit_trigger';
    ASSERT NOT has_function_privilege('authenticated', 'audit_trigger()', 'EXECUTE'),
        'authenticated should not have EXECUTE on audit_trigger';
    ASSERT has_function_privilege('service_role', 'audit_trigger()', 'EXECUTE'),
        'service_role should have EXECUTE on audit_trigger';

    RAISE NOTICE 'Audit trigger synchronization verification passed!'; 
END $$;
