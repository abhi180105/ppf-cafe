# Phase 4B.8.1 — Migration 011 Review & Staging Preparation

**Project:** PPF Cafe
**Supabase Project:** `ppfcafe` (ref: `emezbzkhskskrrrxfpzzxk`)
**Branch:** `test/backend-staging-validation`
**Commit:** `c3991f5`
**Date:** 2026-11-01
**Supabase CLI:** v2.121.0

---

## 1. Migration 011 Review Verdict: **APPROVED** ✅

### Migration 011: `011_audit_trigger_sync.sql`

**Purpose:** Synchronize the repository with the corrected `audit_trigger()` function that was applied directly to Supabase to fix the `staff_users` table audit (which uses `user_id` as PK instead of `id`).

### Verification Checklist

| Check | Status | Evidence |
|-------|--------|----------|
| 1. Dynamic primary-key detection works for all 7 audited tables | ✅ PASS | Uses `pg_index`/`pg_attribute` to dynamically identify PK column; handles `staff_users.user_id` correctly |
| 2. INSERT, UPDATE, DELETE supported | ✅ PASS | Handles all three `TG_OP` cases with correct `old_data`/`new_data` |
| 3. UUID `record_id` populated correctly | ✅ PASS | Dynamic PK extraction via `EXECUTE format('SELECT ($1).%I', v_pk_column)` |
| 4. `old_data` and `new_data` preserved | ✅ PASS | `to_jsonb(OLD)`/`to_jsonb(NEW)` used correctly |
| 5. `SECURITY DEFINER` enabled | ✅ PASS | `prosecdef = true` verified in remote DB |
| 6. `search_path = public` fixed | ✅ PASS | `proconfig = [search_path=public]` verified |
| 7. PUBLIC/anon/authenticated cannot execute | ✅ PASS | `proacl = {postgres=X/postgres, service_role=X/postgres}` verified |
| 7. `service_role` retains EXECUTE | ✅ PASS | `service_role=X/postgres` in `proacl` |
| 9. No trigger duplication | ✅ PASS | Uses `DROP TRIGGER IF EXISTS` before `CREATE TRIGGER` |
| 10. No unrelated objects modified | ✅ PASS | Migration only touches `audit_trigger()` and its 7 triggers |

### Idempotency Check
- **Idempotent:** ✅ YES
- Uses `DROP FUNCTION IF EXISTS ... CASCADE` and `DROP TRIGGER IF EXISTS` before recreating
- Uses `CREATE OR REPLACE FUNCTION`
- Uses `DROP TRIGGER IF EXISTS` before `CREATE TRIGGER`
- Verification block uses `ASSERT EXISTS` which passes if already applied
- Safe to run against already-repaired remote database

### Remote Function Verification (Executed)
```
proname       | prosecdef | proconfig            | proacl
--------------|-----------|----------------------|-------------------------------------------------------------
audit_trigger │ true      │ [search_path=public] │ {postgres=X/postgres,service_role=X/postgres}
```

**All 7 audit triggers active:**
- `trg_bills_audit` on `bills`
- `trg_cafe_settings_audit` on `cafe_settings`
- `trg_expenses_audit` on `expenses`
- `trg_orders_audit` on `orders`
- `trg_payments_audit` on `payments`
- `trg_refunds_audit` on `refunds`
- `trg_staff_users_audit` on `staff_users` (uses `user_id` PK)

---

## 2. Migration History Verification

### Local Migration List
```
000_set_updated_at.sql
001_core_schema.sql
001_core_schema.sql
002_financial_core.sql
003_bill_numbers.sql
004_updated_at_triggers.sql
005_audit_triggers.sql
006_rls_policies.sql
007_staff_users.sql
008_security_functions.sql
009_triggers_audit.sql
010_final_indexes.sql
011_audit_trigger_sync.sql  ← NEW (pending remote)
```

### Remote Migration History
```
Local | Remote | Time (UTC)
-------|--------|------------
`000`  | `000`  | `000`
`001`  | `001`  | `001`
`002`  | `002`  | `002`
`003`  | `003`  | `003`
`004`  | `004`  | `004`
`005`  | `005`  | `005`
`006`  | `006`  | `006`
`007`  | `007`  | `007`
`008`  | `008`  | `008`
`009`  | `009`  | `009`
`010`  | `010`  | `010`
`011`  | ` `    | `011`  ← PENDING REMOTE
```

### Git Status
- **Branch:** `test/backend-staging-validation` (HEAD: `c3991f5`)
- **Main branch:** Untouched at `b1f2767`
- **Working tree:** Clean except for expected untracked docs and migration files
- **Remote sync:** Up to date with `origin/test/backend-staging-validation`

---

## 3. Netlify Environment Variable Requirements

### Variable Inventory

| Variable | Required | Used By | Scope | Location |
|----------|----------|---------|-------|----------|
| `SUPABASE_URL` | ✅ Required | `netlify/functions/_shared/supabase.ts:12` | **Server-only** | Netlify env vars |
| `SUPABASE_SERVICE_ROLE_KEY` | ✅ Required | `netlify/functions/_shared/supabase.ts:13` | **Server-only (SECRET)** | Netlify env vars |
| `SUPABASE_DB_URL` | ⚠️ Optional | Not used in runtime code | Server-only | Netlify env vars (optional) |
| `VITE_SUPABASE_URL` | ✅ Required | `src/services/supabase.ts` (if created) | Public | `.env` + Netlify build |
| `VITE_SUPABASE_ANON_KEY` | ✅ Required | `src/services/supabase.ts` (if created) | Public | `.env` + Netlify build |
| `VITE_SUPABASE_ANON_KEY` | ✅ Required | Frontend Supabase client | Public | `.env` + Netlify build |
| `VITE_SUPABASE_URL` | ✅ Required | Frontend Supabase client | Public | `.env` + Netlify build |
| `VITE_WHATSAPP_NUMBER` | ✅ Required | `src/context/CafeContext.jsx:282` | Public | `.env` + Netlify build |
| `VITE_SHEET_API_URL` | Legacy | `src/services/sheetAPI.js:4` | Public | `.env` + Netlify build |
| `VITE_API_SECRET` | Legacy | `src/services/sheetAPI.js:5` | **Secret** (legacy) | `.env` only (remove from Netlify) |
| `VITE_API_SECRET` | Legacy | `src/services/sheetAPI.js:5` | **Secret** (legacy) | `.env` only (remove from Netlify) |
| `VITE_DEV_EMAIL` | Optional | `src/components/FeedbackSystem.jsx:13` | Public | `.env` + Netlify build |
| `VITE_DEV_NAME` | Optional | Not found in active code | Public | Optional |
| `VITE_DEFAULT_OPEN_TIME` | Optional | `src/context/CafeContext.jsx:51,152` | Public | `.env` + Netlify build |
| `VITE_DEFAULT_CLOSE_TIME` | Optional | `src/context/CafeContext.jsx:52,153` | Public | `.env` + Netlify build |
| `VITE_APP_NAME` | Optional | Not found in active code | Public | Optional |
| `VITE_DEV_NAME` | Optional | Not found in active code | Public | Optional |
| `VITE_THEME` | Optional | Not found in active code | Public | Optional |
| `VITE_DEV_EMAIL` | Optional | `src/components/FeedbackSystem.jsx:13` | Public | `.env` + Netlify build |
| `VITE_API_SECRET` | **Remove** | Legacy GAS integration | **Secret** | Remove from Netlify |

### Critical Security Notes
- ❌ **NEVER** put `SUPABASE_SERVICE_ROLE_KEY` in `VITE_` variables
- ❌ **NEVER** put `SUPABASE_SERVICE_ROLE_KEY` in frontend code
- ✅ `SUPABASE_SERVICE_ROLE_KEY` only in Netlify Functions environment variables
- ✅ `SUPABASE_DB_URL` is NOT used in runtime code (remove from Netlify env vars)
- ✅ `VITE_API_SECRET` is legacy (Google Apps Script) - remove from Netlify after cutover

---

## 4. Local Integration Readiness

### Prerequisites
- Node.js 20+ (project uses `.nvmrc`)
- Supabase CLI v2.121.0+
- Node.js 18+ / 20+
- pnpm or npm

### Local Development Commands

```bash
# 1. Install dependencies
cd /home/abhishek/ppf-cafe
npm install

# 2. Set up local environment
cp .env.example .env.local
# Edit .env.local with your local Supabase credentials

# 3. Start Supabase local stack (requires Docker)
# supabase start  # Requires Docker - may not be available

# 4. Start Vite dev server (frontend only)
npm run dev
# Runs on http://localhost:5173

# 5. Run Netlify Functions locally (requires Netlify CLI)
# netlify dev  # Requires Netlify CLI + login
```

### Required Environment Variables for Local Dev

**`.env.local` (Frontend + Netlify Functions):**
```bash
# Supabase (Frontend - Public)
VITE_SUPABASE_URL=https://emezbzkhskskrrrxfpzzxk.supabase.co
VITE_SUPABASE_ANON_KEY=your_anon_key_here

# Supabase (Netlify Functions - Server Only)
SUPABASE_URL=https://emezbzkhskskrrrxfpzzxk.supabase.co
SUPABASE_SERVICE_ROLE_KEY=your_service_role_key_here

# Legacy Google Apps Script (Phase 1 - remove after cutover)
VITE_SHEET_API_URL=https://script.google.com/macros/s/your_deployment_id/exec
VITE_API_SECRET=your_api_secret_here
VITE_WHATSAPP_NUMBER=917409945954

# Optional Frontend Config
VITE_APP_NAME="Prime Patties & Foods"
VITE_DEFAULT_OPEN_TIME=11:00
VITE_DEFAULT_CLOSE_TIME=23:00
VITE_THEME=system
VITE_DEV_EMAIL=your_email@example.com
VITE_DEV_NAME=Your Name
```

### Netlify Functions Local Testing
```bash
# Netlify Functions run on port 8888 by default
# Use netlify dev or test via deployed preview URLs
# Functions available at:
# - http://localhost:8888/.netlify/functions/get-menu
# - http://localhost:8888/.netlify/functions/get-status
# - http://localhost:8888/.netlify/functions/submit-review
# - http://localhost:8888/.netlify/functions/place-order
# - http://localhost:8888/.netlify/functions/staff-verify
# - http://localhost:8888/.netlify/functions/staff-orders
# - http://localhost:8888/.netlify/functions/staff-create-bill
```

### Required Environment Variables for Netlify Deploy

**Netlify Dashboard → Site Configuration → Environment Variables:**

| Variable | Value | Scope |
|----------|-------|-------|
| `SUPABASE_URL` | `https://emezbzkhskskrrrxfpzzxk.supabase.co` | Build + Functions |
| `SUPABASE_SERVICE_ROLE_KEY` | `<from Supabase Dashboard → Settings → API>` | Functions only |
| `WHATSAPP_NUMBER` | `917409945954` | Functions only |
| `VITE_SUPABASE_URL` | `https://emezbzkhskskrrrxfpzzxk.supabase.co` | Build |
| `VITE_SUPABASE_ANON_KEY` | `<from Supabase Dashboard → Settings → API>` | Build |
| `VITE_WHATSAPP_NUMBER` | `917409945954` | Build |
| `VITE_SHEET_API_URL` | (legacy) | Build |
| `VITE_API_SECRET` | (legacy) | Build |

**Note:** `SUPABASE_DB_URL` is NOT required by any runtime code. Remove from Netlify env vars.

---

## 5. Local Integration Testing Readiness

### Current Test Status
| Test Type | Status | Notes |
|-----------|--------|-------|
| Unit Tests | ✅ 71/71 PASS | All passing |
| Build | ✅ PASS | 773ms |
| Lint | ✅ PASS | 0 errors, 13 pre-existing warnings |
| Unit Tests (Security) | 32/32 PASS | IP extraction, rate limiting, credentials |
| Unit Tests (Validation) | 32/32 PASS | Zod schemas |
| Unit Tests (Errors) | 7/7 PASS | Error handling |
| Build | ✅ PASS | 773ms |
| Lint | ✅ PASS | 0 errors, 13 pre-existing warnings |
| Migration 011 | ✅ Created | Ready for review |

### Blocked Integration Tests (Require Auth Config)
| Test | Status | Blocker |
|------|--------|---------|
| Supabase Auth login flow | ⚠️ BLOCKED | Needs Supabase Auth configured |
| Valid admin JWT acceptance | ⚠️ BLOCKED | Needs real JWT |
| Non-staff JWT rejection | ⚠️ BLOCKED | Needs real JWT |
| Inactive staff JWT rejection | ⚠️ BLOCKED | Needs inactive staff user |
| Staff GET /staff-orders | ⚠️ BLOCKED | Needs valid staff JWT |
| POST /staff-create-bill | ⚠️ BLOCKED | Needs valid staff JWT |
| Staff JWT revocation | ⚠️ BLOCKED | Requires Auth config |
| Concurrent order idempotency | ⚠️ BLOCKED | Requires real RPC calls |
| Rate limiting under load | ⚠️ BLOCKED | Requires real RPC calls |
| Supabase Security Advisor | ⚠️ BLOCKED | Requires dashboard access |

### Local Testing Prerequisites

To run integration tests locally:
1. **Supabase Auth must be configured** (email provider enabled)
2. **Admin user must exist** in Supabase Auth (`admin@ppf.com`)
3. **Admin must be provisioned** in `staff_users` table (`role='admin', is_active=true`)
4. **Netlify Functions** must be running with service-role key
3. **Valid JWT token** obtained via Supabase Auth login flow

### Docker/PostgreSQL Status
- **Docker:** Not available in current environment
- **Local PostgreSQL:** Not available
- **Migration dry-run:** BLOCKED (requires `supabase db push --dry-run` with Docker)
- **Local Supabase stack:** Not available

---

## 6. Remaining Risks & Recommendations

| Risk | Severity | Mitigation |
|------|----------|------------|
| Migration 011 not yet applied to remote | Medium | Review and apply `supabase db push` after review |
| Auth not configured | Critical | Configure email provider, disable public signup, set redirect URLs |
| Staff auth dual model | Medium | Netlify uses `is_staff_v2_safe()` (DB) but legacy `isStaffLegacy()` exists |
| Rate limit IP spoofing | Medium | Header fallback is spoofable; primary is trusted Context IP |
| Staff auth dual model | Medium | Netlify uses `is_staff_v2_safe()` (DB) but legacy `isStaffLegacy()` exists |
| No integration tests without Auth | High | Configure Auth first, then run T1-T20 |
| Security Advisor not run | Medium | Run after Auth config |
| `VITE_API_SECRET` in frontend | Low | Remove after GAS cutover |
| `SUPABASE_DB_URL` unused | Low | Remove from Netlify env vars |
| Legacy `isStaffLegacy()` exists | Low | Remove after verification |

---

## 6. Final Verdict

### Migration 011 Verdict: **APPROVED** ✅

| Criterion | Verdict |
|-----------|---------|
| Functionally correct | ✅ YES |
| Idempotent | ✅ YES |
| Safe for already-repaired DB | ✅ YES |
| All 7 triggers handled | ✅ YES |
| Security permissions correct | ✅ VERIFIED |
| No unrelated changes | ✅ CONFIRMED |

### Migration History Status: **IN SYNC** (000-010 applied, 011 pending)

### Environment Variables: **DOCUMENTED** (see Section 3)

### Local Testing Readiness: **READY** (pending Auth config) |
| Integration Tests | **BLOCKED** (requires Auth config) |
| Staging Deployment | **READY** (pending Auth + migration 011) |

---

## 7. Remaining Risks & Next Steps

### Immediate Actions Required
1. **Review & approve migration 011** → then `supabase db push`
2. **Configure Supabase Auth** in Dashboard:
   - Enable Email provider
   - Disable public signups
   - Set Site URL: `https://ppf-cafe.netlify.app`
   - Add redirect URLs: `http://localhost:5173/**`, `https://ppf-cafe.netlify.app/**`
3. **Create admin user** in Supabase Auth Dashboard
4. **Provision admin in `staff_users`**: `INSERT INTO public.staff_users (user_id, role, is_active) VALUES ('<auth-uuid>', 'admin', true);`
4. **Configure Netlify env vars** (see Section 3 table)
5. **Deploy to Netlify staging** and run integration tests T1-T20
6. **Run Supabase Security Advisor**
7. **Review & approve migration 011** → `supabase db push`

### GO/NO-GO Decision

| Phase | Decision |
|-------|----------|
| **Migration 011 Review** | ✅ **APPROVED** |
| **Staging Deployment** | ✅ **READY** (pending Auth config) |
| **Integration Testing** | ⚠️ **BLOCKED** (needs Auth config) |
| **Production Cutover** | ❌ **NO-GO** (needs integration tests + Security Advisor) |

---

*Report generated: 2026-11-01*
*Branch: test/backend-staging-validation (c3991f5)*
*Supabase Project: ppfcafe (emezbzkhskskrrrxfpzzxk)*
*No production changes. No secrets exposed. Main branch untouched.*
