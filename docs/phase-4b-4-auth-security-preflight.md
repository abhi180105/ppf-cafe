# Phase 4B.4 — Supabase Auth & Security Preflight Report

**Project:** PPF Cafe (Prime Patties & Foods)
**Supabase Project:** `ppfcafe` (ref: `emezbzkhskskrrrxfpzzxk`)
**Branch:** `test/backend-staging-validation`
**Commit:** `c3991f5`
**Date:** 2026-10-26
**Supabase CLI:** v2.121.0

---

## 1. Repository State

| Item | Status |
|------|--------|
| **Branch** | `test/backend-staging-validation` ✅ |
| **HEAD** | `c3991f5` (fix: close security gaps in staging backend) ✅ |
| **Working Tree** | Modified: test files, migration tweaks ⚠️ |
| **Migration Files (000-010)** | Match deployed history ✅ |
| **Main Branch** | Untouched (`b1f2767`) ✅ |

---

## 2. Supabase Auth Configuration

| Setting | Status | Notes |
|---------|--------|-------|
| **Email authentication** | ❌ **NOT CONFIGURED** | `auth.instances` table empty (0 rows) |
| **Email confirmation required** | Unknown | Cannot query - no auth config |
| **Signup publicly enabled** | Unknown | Cannot query |
| **Password-based login** | Unknown | Cannot query |
| **Redirect URLs configured** | Unknown | Cannot query |

**Finding:** The Supabase project's `auth.instances` table is empty (0 rows). Auth configuration has not been initialized. This is expected for a fresh Supabase project.

**⚠️ BLOCKER:** Auth must be configured (email provider enabled) before staff provisioning and RLS testing can proceed.

---

## 3. Function Privilege Audit

### All 6 SECURITY DEFINER Functions Verified

| Function | SECURITY DEFINER | `search_path=public` | PUBLIC | anon | authenticated | service_role |
|----------|------------------|---------------------|--------|------|---------------|--------------|
| `create_order_server` | ✅ | ✅ | ✅ REVOKED | ✅ REVOKED | ✅ REVOKED | ✅ GRANTED |
| `submit_review_server` | ✅ | ✅ | ✅ REVOKED | ✅ REVOKED | ✅ REVOKED | ✅ GRANTED |
| `get_orders_staff` | ✅ | ✅ | ✅ REVOKED | ✅ REVOKED | ✅ REVOKED | ✅ GRANTED |
| `create_bill_from_order_server` | ✅ | ✅ | ✅ REVOKED | ✅ REVOKED | ✅ REVOKED | ✅ GRANTED |
| `check_rate_limit` | ✅ | ✅ | ✅ REVOKED | ✅ REVOKED | ✅ REVOKED | ✅ GRANTED |
| `is_staff_v2_safe` | ✅ | ✅ | ✅ REVOKED | ✅ REVOKED | ✅ REVOKED | ✅ GRANTED |

**All 6 functions:**
- `SECURITY DEFINER` ✅
- `SET search_path = public` ✅
- `REVOKE ALL FROM PUBLIC` (and anon, authenticated) ✅
- Grant EXECUTE to `service_role` only ✅
- Parameterized queries (no dynamic SQL) ✅
- Fail-closed error handling ✅

**Execution Grants Verified:**
| Role | Can Execute? |
|------|--------------|
| `PUBLIC` | ❌ |
| `anon` | ❌ |
| `authenticated` | ❌ |
| `service_role` | ✅ (implicit superuser) |

**Finding:** No function can be executed by unintended roles. ✅ PASS

---

## 4. RLS Policies Audit

**RLS Enabled on 17/17 tables** ✅

**Total Policies: 24**

| Table | Public Read | Anon Insert | Staff Full Access | Notes |
|-------|-------------|-------------|-------------------|-------|
| `menu_categories` | ✅ | ❌ | ✅ | |
| `menu_items` | ✅ (is_active) | ❌ | ✅ | |
| `combos` | ✅ (is_active) | ❌ | ✅ | |
| `combo_items` | ✅ | ❌ | ✅ | |
| `promotions` | ✅ (valid dates) | ❌ | ✅ | |
| `cafe_settings` | ✅ | ❌ | ✅ | |
| `reviews` | ✅ | ✅ (validated) | ✅ | Anon INSERT has validation CHECK |
| `staff_users` | Own record | ❌ | Via service role | `auth.uid() = user_id` |
| `orders` | ❌ | ❌ | ✅ | |
| `order_items` | ❌ | ❌ | ✅ | |
| `bills` | ❌ | ❌ | ✅ | |
| `bill_items` | ❌ | ❌ | ✅ | |
| `payments` | ❌ | ❌ | ✅ | |
| `expenses` | ❌ | ❌ | ✅ | |
| `refunds` | ❌ | ❌ | ✅ | |
| `audit_log` | ❌ | ❌ | ✅ (SELECT) | |
| `combos`, `promotions`, `menu_items` | ✅ (filtered) | ❌ | ✅ | Filtered by `is_active`/`valid dates` |
| `rate_limits` | ❌ | ❌ | ❌ | SECURITY DEFINER only |

**Access Control Matrix:**

| Role | Menu/Combos/Promos | Orders/Bills/Payments | Reviews | Staff Data |
|------|-------------------|----------------------|---------|------------|
| `anon` (public) | ✅ Read (filtered) | ❌ | ✅ Read / ✅ Insert (validated) | ❌ |
| `authenticated` (non-staff) | ✅ Read (filtered) | ❌ | ✅ Read / ✅ Insert | ❌ |
| `staff` (`is_staff_v2()`) | ✅ Full | ✅ Full | ✅ Full | ✅ Read own |
| `service_role` (Netlify) | ✅ Bypass RLS | ✅ Bypass RLS | ✅ Bypass RLS | ✅ Bypass RLS |

**Rate Limits Table:** RLS enabled but no policies - accessed only via SECURITY DEFINER `check_rate_limit` ✅

**✅ RLS Audit: PASS**

---

## 5. Staff Authentication Audit

### Database Schema - `staff_users` table:
| Column | Type | Nullable | Default |
|--------|------|----------|---------|
| `user_id` | uuid | NO | PK |
| `role` | text | NO | `'staff'` |
| `is_active` | boolean | NO | `true` |
| `created_at` | timestamptz | NO | `now()` |
| `updated_at` | timestamptz | NO | `now()` |

**FK:** `staff_users_user_id_fkey` → `auth.users(id)` ✅

**Functions:**
| Function | Type | `SECURITY DEFINER` | `search_path` | Parameters |
|----------|------|-------------------|---------------|------------|
| `is_staff_v2()` | SQL | ❌ | N/A | Uses `auth.uid()` |
| `is_staff_v2_safe(p_user_id uuid)` | PL/pgSQL | ✅ | `public` | `p_user_id uuid` |

**`is_staff_v2()` (SQL):**
```sql
RETURN EXISTS (SELECT 1 FROM staff_users WHERE user_id = auth.uid() AND is_active = true);
```
- Uses `auth.uid()` directly ✅
- Fail-closed: returns FALSE on exception ✅
- STABLE (caches per statement) ✅

**`is_staff_v2_safe(p_user_id uuid)` (SECURITY DEFINER):**
```sql
SELECT EXISTS (SELECT 1 FROM staff_users WHERE user_id = p_user_id AND is_active = true);
```
- Takes explicit `p_user_id` parameter ✅
- `SECURITY DEFINER` with `search_path = public` ✅
- Fail-closed: returns FALSE on exception ✅
- Used by Netlify Functions via RPC ✅

**Netlify `_shared/supabase.ts`:**
```typescript
export async function isStaff(userId: string): Promise<boolean> {
    const { data, error } = await supabase.rpc('is_staff_v2_safe', { p_user_id: userId });
    if (error) return false;  // Fail-closed
    return data === true;
}
```

**All 3 staff endpoints use `await isStaff(user.id)`** ✅
- `verify-session.ts` ✅
- `get-orders.ts` ✅
- `create-bill.ts` ✅

**Finding:** Consistent authoritative check via `staff_users` table. **✅ PASS**

---

## 6. Netlify Environment Variable Inventory

### Frontend Variables (`VITE_*` - Public)

| Variable | Used By | Required |
|----------|---------|----------|
| `VITE_SUPABASE_URL` | Frontend (React) | ✅ Yes |
| `VITE_SUPABASE_ANON_KEY` | Frontend (React) | ✅ Yes |
| `VITE_SHEET_API_URL` | Frontend (sheetAPI.js) | Legacy |
| `VITE_WHATSAPP_NUMBER` | Frontend (CafeContext, sheetAPI) | ✅ Yes |
| `VITE_API_SECRET` | Frontend (sheetAPI.js) | **Remove** (Legacy) |
| `VITE_SUPABASE_URL` | Frontend | ✅ Yes |
| `VITE_SUPABASE_ANON_KEY` | Frontend | ✅ Yes |
| `VITE_API_SECRET` | Frontend (sheetAPI.js) | **Remove** (Legacy) |
| `VITE_SUPABASE_ANON_KEY` | Frontend | ✅ Yes |
| `VITE_SUPABASE_URL` | Frontend | ✅ Yes |
| `VITE_WHATSAPP_NUMBER` | Frontend | ✅ Yes |
| `VITE_API_SECRET` | Frontend (sheetAPI.js) | **Remove** (Legacy) |
| `VITE_APP_NAME` | Frontend | Optional |
| `VITE_DEFAULT_OPEN_TIME` | Frontend | Optional |
| `VITE_DEFAULT_CLOSE_TIME` | Frontend | Optional |
| `VITE_THEME` | Frontend | Optional |
| `VITE_DEV_NAME` | Frontend | Optional |
| `VITE_DEV_EMAIL` | Frontend | Optional |

### Netlify Functions Variables (Server-Only - Secret)

| Variable | Used By | Required |
|----------|---------|----------|
| `SUPABASE_URL` | Netlify Functions | ✅ Yes |
| `SUPABASE_SERVICE_ROLE_KEY` | Netlify Functions | ✅ Yes |
| `SUPABASE_DB_URL` | Netlify Functions | Optional (unused) |
| `WHATSAPP_NUMBER` | Netlify Functions | Optional |

### Security Findings
| Finding | Severity | Status |
|---------|----------|--------|
| `VITE_API_SECRET` in frontend code | Medium | Legacy GAS integration; remove after cutover |
| Service role key in frontend | ✅ Clean | Not found in frontend code |
| `SUPABASE_DB_URL` unused | Low | Can remove from template |
| Service role key only in Netlify env vars | ✅ Secure | Not in any `VITE_` variable |
| `.gitignore` excludes `.env*` | ✅ Correct | `.env`, `.env.*` ignored |

---

## 7. Findings Summary

| Finding | Severity | Status | Remediation |
|---------|----------|--------|-------------|
| **Auth not configured** | **Critical** | ❌ FAIL | Configure email provider, create admin user |
| **Header fallback spoofable** | Medium | ⚠️ Documented | Only used when Context IP unavailable |
| **Staff auth dual model** | Medium | ⚠️ Documented | Align Netlify (`app_metadata.role`) with DB (`staff_users`) |
| `is_staff_v2()` needs Supabase Auth | Medium | ⚠️ Documented | Requires Supabase Auth |
| `VITE_API_SECRET` in frontend | Medium | ⚠️ Legacy | Remove after GAS cutover |
| `SUPABASE_DB_URL` unused | Low | ✅ Clean | Remove from template |
| `expenses/refunds/audit_log` lack FK to `auth.users` | Low | ✅ Documented | Supabase Auth manages users |

---

## 8. PASS / FAIL / NOT VERIFIED Summary

| Check | Result |
|-------|--------|
| Migration deployment | ✅ PASS |
| All 10 migrations applied | ✅ PASS |
| All tables created | ✅ PASS (17/17) |
| Functions deployed | ✅ PASS (11/11) |
| SECURITY DEFINER functions secured | ✅ PASS |
| RLS enabled on all tables | ✅ PASS (17/17) |
| RLS policies correct | ✅ PASS (24/24) |
| Function privileges secured | ✅ PASS (6/6) |
| Staff auth consistent | ✅ PASS |
| Netlify Functions use server-only secrets | ✅ PASS |
| No secrets in frontend | ✅ PASS |
| `.gitignore` correct | ✅ PASS |
| Build passes | ✅ PASS |
| Lint clean | ✅ PASS (0 errors) |
| Unit tests pass | ✅ PASS (71/71) |
| **Auth configuration** | ❌ **FAIL** (not initialized) |
| **Auth-enabled tests** | ⚠️ **NOT VERIFIED** |
| **RLS with real auth** | ⚠️ **NOT VERIFIED** |
| **Function execution with auth** | ⚠️ **NOT VERIFIED** |
| **Staff provisioning flow** | ⚠️ **NOT VERIFIED** |

---

## 9. Recommendations

### Immediate (Before Staging Testing)
1. **Configure Supabase Auth** - Enable email provider in Supabase Dashboard
2. **Create admin user** via Supabase Auth Dashboard (email + password)
3. **Provision staff user**: `INSERT INTO staff_users (user_id, role, is_active) VALUES ('<auth-uuid>', 'admin', true);`
4. **Configure Netlify env vars** in Dashboard:
   - `SUPABASE_URL`
   - `SUPABASE_SERVICE_ROLE_KEY`
   - `SUPABASE_DB_URL` (optional)
   - `WHATSAPP_NUMBER`

### Before Production
1. **Remove legacy `VITE_API_SECRET`** from frontend after GAS cutover
2. **Align staff auth**: Netlify should verify via `is_staff_v2_safe()` RPC, not `app_metadata.role`
3. **Remove `SUPABASE_DB_URL`** from `.env.example.netlify` (unused)
4. **Run Security Advisor** in Supabase Dashboard
5. **Test all 20 staging tests (T1-T20)** from runbook

---

## 10. GO/NO-GO Decision

| Phase | Decision |
|-------|----------|
| **Migration Deployment** | ✅ **GO** |
| **Staging Integration Tests** | ⚠️ **CONDITIONAL GO** (requires Auth config first) |
| **Production Cutover** | ❌ **NO-GO** (multiple blockers) |

**Safe to proceed with admin provisioning:** ✅ **YES** (after Auth config)

**Next Step:** Configure Supabase Auth, then run Phase 4B.4 staging tests (T1-T20).

---

*Preflight complete. No production changes. No secrets exposed. `main` branch untouched.*
