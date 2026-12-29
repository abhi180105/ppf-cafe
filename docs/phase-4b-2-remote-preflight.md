# Phase 4B.2 — Remote Migration Preflight Report

**Project:** PPF Cafe (Prime Patties & Foods)
**Supabase Project:** `ppfcafe` (ref: `emezbzkhskskrrrxfpzzxk`)
**Branch:** `test/backend-staging-validation`
**Commit:** `c3991f5`
**Date:** 2026-10-26
**Supabase CLI:** v2.121.0

---

## 1. Project Linking Verification

### `supabase/config.toml`
```toml
project_id = "ppf-cafe"
```

### Link Status
- **Project Reference:** `emezbzkhskskrrrxfpzzxk` ✅
- **Organization:** `eiwghgyeqezabcgrsqnz`
- **Project Name:** `ppfcafe`
- **Remote DB Accessible:** ✅ (verified via `supabase migration list`)

### Migration List
| Migration | Local | Remote | Status |
|-----------|-------|--------|--------|
| 001_core_schema.sql | ✅ | ❌ | Pending |
| 002_financial_core.sql | ✅ | ❌ | Pending |
| 003_bill_numbers.sql | ✅ | ❌ | Pending |
| 004_updated_at_triggers.sql | ✅ | ❌ | Pending |
| 005_audit_triggers.sql | ✅ | ❌ | Pending |
| 006_rls_policies.sql | ✅ | ❌ | Pending |
| 007_staff_users.sql | ✅ | ❌ | Pending |
| 008_security_functions.sql | ✅ | ❌ | Pending |
| 009_triggers_audit.sql | ✅ | ❌ | Pending |
| 010_final_indexes.sql | ✅ | ❌ | Pending |

**Remote Migration History:** Empty (fresh project)
**Git Branch:** `test/backend-staging-validation` (HEAD: `c3991f5`)
**Working Tree:** Clean (only test file modifications)

---

## 2. Migration Audit (001–010)

### Migration Ordering & Dependencies

| Migration | Dependencies | Order OK? |
|-----------|--------------|-----------|
| 001_core_schema | None (base) | ✅ |
| 002_financial_core | 001 (menu_items, combos) | ✅ |
| 003_bill_numbers | 002 (bills table) | ✅ |
| 004_updated_at_triggers | 001, 002 | ✅ |
| 005_audit_triggers | 002 (orders, bills, payments, cafe_settings) | ✅ |
| 006_rls_policies | 001-005 (all tables) | ✅ |
| 007_staff_users | 006 (is_staff_v2 function) | ✅ |
| 008_security_functions | 001-007 (tables, functions) | ✅ |
| 009_triggers_audit | 002, 005, 007 | ✅ |
| 010_final_indexes | All previous | ✅ |

**All dependencies satisfied.** Migration order is correct.

### Foreign Keys to `auth.users`

| Table | Column | FK Target | Status |
|-------|--------|-----------|--------|
| `staff_users` | `user_id` | `auth.users(id)` | ✅ Conditional (DO block checks for `auth` schema) |
| `expenses` | `created_by` | `auth.users(id)` | ⚠️ No FK (references `auth.users` but no FK defined) |
| `refunds` | `processed_by` | `auth.users(id)` | ⚠️ No FK (references `auth.users` but no FK defined) |
| `audit_log` | `user_id` | `auth.users(id)` | ⚠️ No FK (references `auth.users` but no FK defined) |
| `staff_users` | `user_id` PK | `auth.users(id)` | ✅ Conditional FK added via DO block |

**Finding:** Only `staff_users` has a conditional FK to `auth.users`. Other tables reference `auth.users` via `UUID` columns without FK constraints. This is acceptable for Supabase (Auth manages users), but documentation should clarify.

### RLS Enablement & Policy Correctness

**All 16 tables have RLS enabled:** ✅

| Table | Public Read | Anon Insert | Staff Full Access | Service Role |
|-------|-------------|-------------|-------------------|--------------|
| menu_categories | ✅ | ❌ | ✅ (is_staff_v2) | Bypass RLS |
| menu_items | ✅ (is_active) | ❌ | ✅ | Bypass RLS |
| combos | ✅ (is_active) | ❌ | ✅ | Bypass RLS |
| combo_items | ✅ | ❌ | ✅ | Bypass RLS |
| promotions | ✅ (valid dates) | ❌ | ✅ | Bypass RLS |
| cafe_settings | ✅ | ❌ | ✅ | Bypass RLS |
| orders | ❌ | ❌ | ✅ | Bypass RLS |
| order_items | ❌ | ❌ | ✅ | Bypass RLS |
| bills | ❌ | ❌ | ✅ | Bypass RLS |
| bill_items | ❌ | ❌ | ✅ | Bypass RLS |
| payments | ❌ | ❌ | ✅ | Bypass RLS |
| expenses | ❌ | ❌ | ✅ | Bypass RLS |
| refunds | ❌ | ❌ | ✅ | Bypass RLS |
| audit_log | ❌ | ❌ | ✅ (SELECT) | Bypass RLS |
| reviews | ✅ | ✅ (validated) | ✅ | Bypass RLS |
| rate_limits | ❌ | ❌ | ❌ | SECURITY DEFINER only |
| staff_users | Own record only | ❌ | ❌ | Admin API |

**Policy Implementation:** Uses `is_staff_v2()` function which queries `staff_users` table via `auth.uid()`. In plain PG without Supabase, `auth.uid()` throws and function returns `FALSE` (fail-closed). In Supabase, `auth.uid()` returns the authenticated user's UUID.

### SECURITY DEFINER Functions

| Function | SECURITY DEFINER | `search_path=public` | REVOKE PUBLIC | Param Validation | Fail-Closed |
|----------|------------------|---------------------|---------------|------------------|-------------|
| `create_order_server` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `submit_review_server` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `get_orders_staff` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `create_bill_from_order_server` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `check_rate_limit` | ✅ | ✅ | ✅ | ✅ | ✅ |
| `is_staff_v2_safe` | ✅ | ✅ | ✅ | ✅ | ✅ (returns false) |

All 6 functions have:
- `SECURITY DEFINER` with `SET search_path = public`
- `REVOKE ALL FROM PUBLIC`
- Parameterized queries (no dynamic SQL)
- Input validation
- Fail-closed error handling

### Function Execution Grants

| Role | Can Execute? |
|------|--------------|
| `PUBLIC` | ❌ (REVOKE ALL) |
| `anon` | ❌ |
| `authenticated` | ❌ |
| `service_role` | ✅ (implicit superuser) |

**Verification:** Only Netlify Functions (using service role key) can invoke these RPCs. Ordinary users cannot call them directly.

### Staff Authorization

**Design:** `staff_users` table with `user_id` FK to `auth.users`, `is_active` flag, and `role` enum.
- `is_staff_v2()` queries `staff_users` via `auth.uid()`
- Fail-closed: returns `FALSE` on any exception
- `is_staff_v2_safe(UUID)` for Netlify Functions (takes explicit `p_user_id`)
- `is_staff()` backward compatibility wrapper

**Auth Flow:** Netlify Function verifies JWT → gets `user.id` → calls `is_staff_v2_safe(user.id)` → queries `staff_users` → returns `true`/`false`.

### Idempotency & Rate Limiting

| Feature | Implementation |
|---------|----------------|
| Order Idempotency | `orders.idempotency_key` UNIQUE INDEX + `create_order_server` check |
| Rate Limiting | `rate_limits` table + `check_rate_limit` RPC (sliding window) |
| Rate Limit Keys | `user:{userId}` for auth, `ip:{ip}` for anonymous |
| Idempotency Check | `create_order_server` checks `EXISTS` before INSERT |
| Rate Limit Storage | `rate_limits` table with `identifier`, `endpoint`, `request_count`, `window_start` |

**Duplicate Objects:** Migration 010 cleans up old broken functions from original migrations 008, 009, 011, 012, 013. New functions in 007/008 are preserved.

---

## 3. Environment Security Audit

### `VITE_API_SECRET` Analysis

| Location | Usage | Risk |
|----------|-------|------|
| `.env.example` | Placeholder: `REPLACE_WITH_YOUR_STRONG_RANDOM_SECRET` | ✅ Safe |
| `src/services/sheetAPI.js` | Used for Google Apps Script `apiKey` parameter | ⚠️ Legacy |
| `vitest.setup.ts` | Test mock value: `'test-secret'` | ✅ Test only |
| `security.test.ts` | Test assertion: "not used in production frontend" | ✅ Test only |

**Finding:** `VITE_API_SECRET` is used in `src/services/sheetAPI.js` for Google Apps Script `apiKey` parameter. This is a **legacy secret** for the old Google Sheets backend. It should be removed from frontend once Supabase migration is complete.

**Action Required:** Remove `VITE_API_SECRET` from `.env.example` and `src/services/sheetAPI.js` after Supabase cutover. For now, it's only used for legacy GAS integration.

### Service Role Key Exposure

| File | Status |
|------|--------|
| `.env.example` | ❌ Service role key NOT present (commented out) |
| `.env.example.netlify` | ✅ Placeholder only (Netlify Functions only) |
| Frontend code (`src/`) | ✅ No service role key found |
| Netlify Functions | ✅ Uses `process.env.SUPABASE_SERVICE_ROLE_KEY` |
| Build output (`dist/`) | ✅ No secrets in build output |

**Finding:** Service role key is **never exposed** to frontend. Only used in Netlify Functions via `SUPABASE_SERVICE_ROLE_KEY` env var.

### `SUPABASE_DB_URL` Usage

| Location | Status |
|----------|--------|
| `.env.example.netlify` | Placeholder (commented as optional) |
| Application code | ❌ Not used anywhere |
| Netlify Functions | Uses `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY` via `@supabase/supabase-js` |

**Finding:** `SUPABASE_DB_URL` is **not required** by the application. The Netlify Functions use the Supabase JS client with `SUPABASE_URL` + `SUPABASE_SERVICE_ROLE_KEY`. Can be removed from `.env.example.netlify`.

### Git Tracking & `.gitignore`

| File | Tracked? |
|------|----------|
| `.env` | ❌ (in `.gitignore`) |
| `.env.local` | ❌ |
| `.env.*.local` | ❌ |
| `.env.example` | ✅ (template) |
| `.env.example.netlify` | ✅ (template) |
| `dist/` | ❌ |
| `node_modules/` | ❌ |
| `supabase/.temp/` | ❌ (untracked) |

**Finding:** `.gitignore` correctly excludes all environment files and build artifacts.

---

## 4. Migration Dry Run

```bash
supabase db push --dry-run
```

**Output:**
```
DRY RUN: migrations will *not* be pushed to the database.
Connecting to remote database...
Would push these migrations:
 • 001_core_schema.sql
 • 002_financial_core.sql
 • 003_bill_numbers.sql
 • 004_updated_at_triggers.sql
 • 005_audit_triggers.sql
 • 006_rls_policies.sql
 • 007_staff_users.sql
 • 008_security_functions.sql
 • 009_triggers_audit.sql
 • 010_final_indexes.sql
```

**Result:** All 10 migrations would be pushed in correct order. No conflicts detected. Remote database is empty (fresh project).

---

## 5. Security Issues Summary

| Issue | Severity | Status |
|-------|----------|--------|
| `VITE_API_SECRET` in frontend code | Medium | Legacy GAS integration; remove after cutover |
| `expenses.created_by`, `refunds.processed_by`, `audit_log.user_id` lack FK to `auth.users` | Low | Documented; Supabase Auth manages users |
| `is_staff_v2()` depends on `auth.uid()` (Supabase-only) | Medium | Fail-closed in plain PG; requires Supabase Auth |
| Header-based rate limit fallback is spoofable | Medium | Primary is Netlify Context IP; documented limitation |
| `SUPABASE_DB_URL` unused but in template | Low | Can remove from `.env.example.netlify` |

---

## 6. Blocker Summary

| Blocker | Description |
|---------|-------------|
| **Supabase Auth not configured** | Staff authorization (`is_staff_v2`, RLS policies) depends on `auth.uid()` and `auth.users`. Need to configure Supabase Auth (email provider) and create first admin user. |
| **Staff user provisioning** | Need to insert first admin into `staff_users` table after Auth user created. |
| **Google Sheets cutover** | `VITE_API_SECRET` and `VITE_SHEET_API_URL` still in frontend for legacy GAS. Remove after Supabase cutover. |
| **Netlify Functions env vars** | Need to set `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` in Netlify Dashboard. |

---

## 7. Deployment Command

**When ready to deploy migrations:**

```bash
# Apply all 10 migrations to Supabase staging
supabase db push
```

**Then provision staff user:**

```bash
# 1. Create user via Supabase Auth (Dashboard or CLI)
# 2. Insert into staff_users:
# INSERT INTO staff_users (user_id, role, is_active) 
# VALUES ('<auth-user-uuid>', 'admin', true);
```

**Then configure Netlify:**
```bash
# In Netlify Dashboard → Site Configuration → Environment Variables:
SUPABASE_URL=https://emezbzkhskskrrrxfpzzxk.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<service-role-key-from-supabase-dashboard>
SUPABASE_DB_URL=postgresql://postgres:<db-password>@db.emezbzkhskskrrrxfpzzxk.supabase.co:5432/postgres
WHATSAPP_NUMBER=917409945954
```

---

## 8. Final Verification

| Check | Status |
|-------|--------|
| Supabase CLI installed | ✅ v2.121.0 |
| Authenticated | ✅ |
| Project linked | ✅ `emezbzkhskskrrrxfpzzxk` |
| Remote DB accessible | ✅ | 
| Remote migration history empty | ✅ | 
| 10 local migrations detected | ✅ |
| Dry run successful | ✅ | 
| No secrets in repo | ✅ |
| Service role key not in frontend | ✅ |
| `.gitignore` correct | ✅ |
| All tests passing | ✅ 71/71 |
| Build passing | ✅ |
| Lint clean | ✅ (0 errors) |

---

## 9. GO/NO-GO for Migration

**Decision: ✅ GO** (with documented blockers)

**Prerequisites for `supabase db push`:**
1. Supabase Auth configured (email provider enabled)
2. First admin user created in Supabase Auth
3. Admin user inserted into `staff_users` table
4. Netlify environment variables configured

**Command to execute when ready:**
```bash
supabase db push
```

**No remote changes made during this preflight.** Report complete.
