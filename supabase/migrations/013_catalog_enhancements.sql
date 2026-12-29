-- Migration 013: Catalog Enhancements & Audit Triggers
-- Description: Additive columns for menu_categories (description, is_active) and audit_log triggers for catalog tables.

ALTER TABLE menu_categories
    ADD COLUMN IF NOT EXISTS description TEXT NOT NULL DEFAULT '',
    ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT true;

-- Ensure catalog mutations are recorded in public.audit_log via existing audit_trigger()
DROP TRIGGER IF EXISTS trg_menu_categories_audit ON menu_categories;
CREATE TRIGGER trg_menu_categories_audit
    AFTER INSERT OR UPDATE OR DELETE ON menu_categories
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

DROP TRIGGER IF EXISTS trg_menu_items_audit ON menu_items;
CREATE TRIGGER trg_menu_items_audit
    AFTER INSERT OR UPDATE OR DELETE ON menu_items
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

DROP TRIGGER IF EXISTS trg_combos_audit ON combos;
CREATE TRIGGER trg_combos_audit
    AFTER INSERT OR UPDATE OR DELETE ON combos
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

DROP TRIGGER IF EXISTS trg_promotions_audit ON promotions;
CREATE TRIGGER trg_promotions_audit
    AFTER INSERT OR UPDATE OR DELETE ON promotions
    FOR EACH ROW EXECUTE FUNCTION audit_trigger();

