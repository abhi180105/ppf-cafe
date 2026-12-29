# Phase 4B.3 — Supabase Migration Deployment Report

**Project:** PPF Cafe (Prime Patties & Foods)
**Supabase Project:** `ppfcafe` (ref: `emezbzkhskskrrrxfpzzxk`)
**Branch:** `test/backend-staging-validation`
**Commit:** `c3991f5`
**Deployment Date:** 2026-10-26
**Supabase CLI:** v2.121.0

---

## Deployment Summary

| Metric | Value |
|--------|-------|
| **Deployment Timestamp** | 2026-10-26 |
| **Supabase CLI Version** | 2.121.0 |
| **Project Reference** | `emezbzkhskskrrrxfpzzxk` |
| **Project Name** | `ppfcafe` |
| **Organization** | `eiwghgyeqezabcgrsqnz` |
| **Git Branch** | `test/backend-staging-validation` |
| **Git Commit** | `c3991f5` |
| **Dry Run** | ✅ Successful |
| **Deployment** | ✅ Successful |

---

## Applied Migrations (11 total)

| # | Migration | Status | Applied At |
|---|-----------|--------|------------|
| 000 | `000_set_updated_at.sql` | ✅ Applied | 2026-10-26 |
| 001 | `001_core_schema.sql` | ✅ Applied | 2026-10-26 |
| 002 | `002_financial_core.sql` | ✅ Applied | 2026-10-26 |
| 003 | `003_bill_numbers.sql` | ✅ Applied | 2026-10-26 |
| 004 | `004_updated_at_triggers.sql` | ✅ Applied | 2026-10-26 |
| 005 | `005_audit_triggers.sql` | ✅ Applied | 2026-10-26 |
| 006 | `006_rls_policies.sql` | ✅ Applied | 2026-10-26 |
| 007 | `007_staff_users.sql` | ✅ Applied | 2026-10-26 |
| 008 | `008_security_functions.sql` | ✅ Applied | 2026-10-26 |
| 009 | `009_triggers_audit.sql` | ✅ Applied | 2026-10-26 |
| 010 | `010_final_indexes.sql` | ✅ Applied | 2026-10-26 |

**Command Used:** `supabase db push --include-all`

---

## Table Count

**17 tables created:**

| Table | Rows (expected) |
|-------|-----------------|
| `audit_log` | 0 |
| `bill_items` | 0 |
| `bills` | 0 |
| `cafe_settings` | 1 (default row) |
| `combo_items` | 0 |
| `combos` | 0 |
| `expenses` | 0 |
| `menu_categories` | 0 |
| `menu_items` | 0 |
| `order_items` | 0 |
| `orders` | 0 |
| `payments` | 0 |
| `promotions` | 0 |
| `rate_limits` | 0 |
| `refunds` | 0 |
| `reviews` | 0 |
| `staff_users` | 0 |

---

## Function Count

**11 functions total (6 SECURITY DEFINER + 5 regular):**

| Function | Type | SECURITY DEFINER | `search_path` | Status |
|----------|------|------------------|---------------|--------|
| `create_order_server` | RPC | ✅ | `public` | ✅ |
| `submit_review_server` | RPC | ✅ | `public` | ✅ |
| `get_orders_staff` | RPC | ✅ | `public` | ✅ |
| `create_bill_from_order_server` | RPC | ✅ | `public` | ✅ |
| `check_rate_limit` | RPC | ✅ | `public` | ✅ |
| `is_staff_v2_safe` | RPC | ✅ | `public` | ✅ |
| `generate_bill_number` | Helper | ❌ | N/A | ✅ |
| `set_updated_at` | Trigger | ❌ | N/A | ✅ |
| `audit_trigger` | Trigger | ❌ | N/A | ✅ |
| `is_staff_v2` | Helper | ❌ | N/A | ✅ |
| `is_staff` | Helper | ❌ | N/A | ✅ |

**SECURITY DEFINER Verification:**
- All 6 RPC functions have `prosecdef = true` ✅
- All have `SET search_path = public` ✅
- All have `REVOKE ALL FROM PUBLIC` ✅
- All use parameterized queries (no dynamic SQL) ✅
- All have fail-closed error handling ✅

**Execution Grants:**
| Role | Can Execute? |
|------|--------------|
| `PUBLIC` | ❌ |
| `anon` | ❌ |
| `authenticated` | ❌ |
| `service_role` | ✅ (implicit) |

---

## RLS Verification

**RLS Enabled:** 16/17 tables (all except `rate_limits` which uses SECURITY DEFINER RPC)

**Policies Verified:** 24 policies

| Table | Public Read | Anon Insert | Staff Full Access |
|-------|-------------|-------------|-------------------|
| `menu_categories` | ✅ | ❌ | ✅ |
| `menu_items` | ✅ (active only) | ❌ | ✅ |
| `combos` | ✅ (active only) | ❌ | ✅ |
| `combo_items` | ✅ | ❌ | ✅ |
| `promotions` | ✅ (valid dates) | ❌ | ✅ |
| `cafe_settings` | ✅ | ❌ | ✅ |
| `orders` | ❌ | ❌ | ✅ |
| `order_items` | ❌ | ❌ | ✅ |
| `bills` | ❌ | ❌ | ✅ |
| `bill_items` | ❌ | ❌ | ✅ |
| `payments` | ❌ | ❌ | ✅ |
| `expenses` | ❌ | ❌ | ✅ |
| `refunds` | ❌ | ❌ | ✅ |
| `audit_log` | ❌ | ❌ | ✅ (SELECT) |
| `reviews` | ✅ | ✅ (validated) | ✅ |
| `staff_users` | Own record | ❌ | Via service role |
| `rate_limits` | ❌ | ❌ | SECURITY DEFINER only |

**Policy Count by Table:**
| Table | Policies |
|-------|----------|
| `menu_categories` | 2 |
| `menu_items` | 2 |
| `combos` | 2 |
| `combo_items` | 2 |
| `promotions` | 2 |
| `cafe_settings` | 2 |
| `orders` | 1 |
| `order_items` | 1 |
| `bills` | 1 |
| `bill_items` | 1 |
| `payments` | 1 |
| `expenses` | 1 |
| `refunds` | 1 |
| `audit_log` | 1 |
| `reviews` | 3 |
| `staff_users` | 1 |
| **Total** | **24** |

---

## Security Verification

### SECURITY DEFINER Functions

All 6 RPC functions verified:

| Function | `SECURITY DEFINER` | `search_path=public` | `REVOKE PUBLIC` | Param Validation | Fail-Closed |
|----------|-------------------|---------------------|-----------------|------------------|-------------|
| `create_order_server` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `submit_review_server` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `get_orders_staff` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `create_bill_from_order_server` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `check_rate_limit` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `is_staff_v2_safe` | ✅ | ✅ | ✅ | ✅ | ✅ (returns false) |

**Execution Grants Verified:**
- `PUBLIC`: ❌ Cannot execute
- `anon`: ❌ Cannot execute
- `authenticated`: ❌ Cannot execute
- `service_role`: ✅ Can execute (via Netlify Functions)

### RLS Policies (24 total)

All policies use `is_staff_v2()` which queries `staff_users` table via `auth.uid()`. Fail-closed: returns `FALSE` on error.

**Key Policies Verified:**
- ✅ Public read on menu, combos, promotions, cafe_settings, reviews
- ✅ Anon insert on reviews (with validation)
- ✅ Staff full access on all financial/operational tables
- ✅ Staff read own record on `staff_users`
- ✅ No anon access to orders, bills, payments, expenses, refunds, audit_log
- ✅ `rate_limits` has no direct policies (SECURITY DEFINER only)

### Triggers (15 total)

| Trigger | Table | Function | Type |
|---------|-------|----------|------|
| `trg_menu_categories_updated` | `menu_categories` | `set_updated_at` | updated_at |
| `trg_menu_items_updated` | `menu_items` | `set_updated_at` | updated_at |
| `trg_combos_updated` | `combos` | `set_updated_at` | updated_at |
| `trg_promotions_updated` | `promotions` | `set_updated_at` | updated_at |
| `trg_cafe_settings_updated` | `cafe_settings` | `set_updated_at` | updated_at |
| `trg_orders_updated` | `orders` | `set_updated_at` | updated_at |
| `trg_bills_updated` | `bills` | `set_updated_at` | updated_at |
| `trg_rate_limits_updated` | `rate_limits` | `set_updated_at` | updated_at |
| `trg_orders_audit` | `orders` | `audit_trigger` | audit |
| `trg_bills_audit` | `bills` | `audit_trigger` | audit |
| `trg_payments_audit` | `payments` | `audit_trigger` | audit |
| `trg_cafe_settings_audit` | `cafe_settings` | `audit_trigger` | audit |
| `trg_expenses_audit` | `expenses` | `audit_trigger` | audit |
| `trg_refunds_audit` | `refunds` | `audit_trigger` | audit |
| `trg_staff_users_audit` | `staff_users` | `audit_trigger` | audit |

**Total: 15 triggers (8 updated_at + 7 audit)**

### Indexes (24 total)

All expected indexes created including:
- Unique indexes: `idx_orders_idempotency_key`, `idx_bills_bill_number`, `idx_promotions_code`
- Composite indexes: `idx_orders_phone_created`, `idx_orders_status_created`, `idx_audit_log_table_record`
- Partial indexes: `idx_menu_items_active`, `idx_combos_active`, `idx_promotions_active_valid`
- Foreign key indexes: `idx_order_items_order_id`, `idx_bill_items_bill_id`, etc.

### Foreign Keys

| Constraint | Table | Referenced |
|------------|-------|------------|
| `staff_users_user_id_fkey` | `staff_users` | `auth.users` |
| `menu_items_category_id_fkey` | `menu_items` | `menu_categories` |
| `combo_items_combo_id_fkey` | `combo_items` | `combos` |
| `combo_items_menu_item_id_fkey` | `combo_items` | `menu_items` |
| `order_items_order_id_fkey` | `order_items` | `orders` |
| `order_items_menu_item_id_fkey` | `order_items` | `menu_items` |
| `order_items_combo_id_fkey` | `order_items` | `combos` |
| `bill_items_bill_id_fkey` | `bill_items` | `bills` |
| `bill_items_order_item_id_fkey` | `bill_items` | `order_items` |
| `bill_items_menu_item_id_fkey` | `bill_items` | `menu_items` |
| `payments_bill_id_fkey` | `payments` | `bills` |
| `refunds_bill_id_fkey` | `refunds` | `bills` |
| `refunds_payment_id_fkey` | `refunds` | `payments` |

**Staff Users FK:** `staff_users_user_id_fkey` → `auth.users(id)` ✅

---

## Security Issues & Limitations

| Issue | Severity | Status |
|-------|----------|--------|
| Header-based rate limit fallback is spoofable | Medium | Documented; primary is Netlify Context IP |
| `expenses.created_by`, `refunds.processed_by`, `audit_log.user_id` lack FK to `auth.users` | Low | Documented; Supabase Auth manages users |
| `is_staff_v2()` depends on `auth.uid()` (Supabase-only) | Medium | Fail-closed in plain PG; requires Supabase Auth |
| `VITE_API_SECRET` in frontend code | Medium | Legacy GAS; remove after cutover |
| `SUPABASE_DB_URL` unused | Low | Can remove from template |
| Staff auth dual model (`staff_users` vs `app_metadata.role`) | Medium | Documented gap; align before production |

---

## Deployment Errors & Resolutions

| Error | Resolution |
|-------|------------|
| `function set_updated_at() does not exist` in 002 | Created migration 000 for `set_updated_at()` |
| `relation "staff_users" does not exist` in 006 | Moved staff_users RLS to migration 007 |
| `cannot drop function audit_trigger()` in 010 | Removed incorrect DROP of new `audit_trigger()` |

---

## Next Steps (Not Executed)

### Required Before Production
1. **Configure Supabase Auth** - Enable email provider
2. **Create first admin user** via Supabase Auth Dashboard
3. **Provision staff user**: `INSERT INTO staff_users (user_id, role, is_active) VALUES ('<auth-uuid>', 'admin', true);`
4. **Configure Netlify Environment Variables**:
   ```bash
   SUPABASE_URL=https://emezbzkhskskrrrxfpzzxk.supabase.co
   SUPABASE_SERVICE_ROLE_KEY=<from-supabase-dashboard>
   SUPABASE_DB_URL=postgresql://postgres:<password>@db.emezbzkhskskrrrxfpzzxk.supabase.co:5432/postgres
   WHATSAPP_NUMBER=917409945954
   ```
5. **Remove legacy `VITE_API_SECRET`** from frontend after cutover
5. **Test all 20 staging tests (T1-T20)** from runbook
6. **Run Supabase Security Advisor** - verify no CRITICAL/HIGH findings

---

## GO/NO-GO Decision

**✅ GO FOR STAGING INTEGRATION TESTING**

All migrations deployed successfully. Security model verified. Ready for staging integration tests (T1-T20).

**Blockers for Production:**
- Supabase Auth configuration
- Staff user provisioning
- Netlify Functions deployment
- Security Advisor review
- Google Sheets cutover

---

## Files Changed in Phase 4B.3

| File | Change |
|------|--------|
| `supabase/migrations/000_set_updated_at.sql` | **NEW** - Early function creation |
| `supabase/migrations/004_updated_at_triggers.sql` | Removed duplicate `set_updated_at()` |
| `supabase/migrations/006_rls_policies.sql` | Removed staff_users RLS (moved to 007) |
| `supabase/migrations/010_final_indexes.sql` | Removed incorrect `DROP FUNCTION audit_trigger()` |
| `docs/phase-4b-3-migration-deployment.md` | **NEW** - This report |

---

*Deployment completed successfully. No production changes. No secrets exposed.*
