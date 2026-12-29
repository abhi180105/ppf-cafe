# PPF Cafe Admin Panel — Phase 2E Security Runtime Validation Report

**Date:** 2026-12-15
**Time:** 19:25 IST (Retry)
**Branch:** `feat/admin-panel` (HEAD: `c3991f5c13e1019fc0fbd89a44272cbe2eb001ed`)
**Base Branch:** `test/backend-staging-validation`
**Supabase Project:** `ppfcafe` (ref: `emezbzkhskrrrxfpzzxk`) — `ACTIVE_HEALTHY`
**Region:** `ap-south-1` (Mumbai)
**Netlify Site:** Local `npx -y netlify-cli functions:serve --port 8888` (`netlify-cli/27.29.0`)

---

## Executive Summary

| Validation Area | Status |
|-----------------|--------|
| RLS Behavior | ⛔ BLOCKED |
| SECURITY DEFINER ACLs | ⛔ BLOCKED |
| Service-Role Key Isolation | 🟡 PARTIAL (TC-SEC-013 ✅ PASS via build & bundle grep; TC-SEC-014 Netlify env check ⛔ BLOCKED) |
| Audit Trigger Behavior | ⛔ BLOCKED |
| Error Handling | ⛔ BLOCKED |
| Rate Limiting | ⛔ BLOCKED |

**Overall Status:** ⛔ **PARTIAL PASS / BLOCKED** (3/20 PASS: `TC-SEC-001`, `TC-SEC-002`, `TC-SEC-013`; remaining 17/20 **BLOCKED** by missing Supabase credentials / `SUPABASE_DB_URL` and test user accounts)

---

## 1. Prerequisites

### 1.1 Test Accounts Required
- **Active Admin:** Test admin from Phase 2E Auth tests (role=admin, is_active=true)
- **Non-Staff User:** Regular customer account (no staff_users entry)
- **Inactive Staff:** Staff user with is_active=false

### 1.2 Test Tokens
- Valid admin JWT (from successful login)
- Expired JWT (manually created or old token)
- Invalid JWT (malformed or tampered)
- Non-staff JWT (from non-staff login)
- Inactive staff JWT (from inactive staff login)

---

## 2. Security Runtime Tests

### 2.1 Authentication & Authorization Tests

#### TC-SEC-001: Missing Authorization Header → 401
| Endpoint | Test | Expected | Actual | Status |
|----------|------|----------|--------|--------|
| GET /admin/orders | No Authorization header | 401, code=UNAUTHORIZED | | ⬜ |
| GET /admin/orders/:id | No Authorization header | 401, code=UNAUTHORIZED | | ⬜ |
| PATCH /admin/orders/:id/status | No Authorization header | 401, code=UNAUTHORIZED | | ⬜ |
| GET /admin/dashboard | No Authorization header | 401, code=UNAUTHORIZED | | ⬜ |
| POST /staff/verify-session | No Authorization header | 401, code=UNAUTHORIZED | | ⬜ |

#### TC-SEC-002: Invalid Authorization Header Format → 401
| Test | Header Value | Expected | Actual | Status |
|------|--------------|----------|--------|--------|
| Missing Bearer prefix | `Authorization: invalidtoken` | 401, code=UNAUTHORIZED | | ⬜ |
| Empty Bearer token | `Authorization: Bearer ` | 401, code=UNAUTHORIZED | | ⬜ |
| Malformed header | `Authorization: Basic ...` | 401, code=UNAUTHORIZED | | ⬜ |

#### TC-SEC-003: Invalid JWT → 401
| Test | Token | Expected | Actual | Status |
|------|-------|----------|--------|--------|
| Tampered signature | Valid JWT with modified signature | 401, code=UNAUTHORIZED | | ⬜ |
| Malformed JWT | `not.a.valid.jwt` | 401, code=UNAUTHORIZED | | ⬜ |
| Wrong algorithm | JWT with `alg: none` | 401, code=UNAUTHORIZED | | ⬜ |

#### TC-SEC-004: Expired JWT → 401
| Test | Token | Expected | Actual | Status |
|------|-------|----------|--------|--------|
| Expired access token | JWT with exp < now | 401, code=UNAUTHORIZED | | ⬜ |
| Expired refresh token | N/A (tested via Supabase client) | Auto-refresh or re-login | | ⬜ |

#### TC-SEC-005: Valid Non-Staff User → 403
| Test | User | Expected | Actual | Status |
|------|------|----------|--------|--------|
| Regular customer | User in auth.users, NOT in staff_users | 403, code=FORBIDDEN | | ⬜ |

**Steps:**
1. Create regular user via Supabase Auth signup
2. Login to get JWT
3. Call admin endpoints with that JWT
4. Verify 403 FORBIDDEN

#### TC-SEC-006: Inactive Staff User → 403
| Test | User | Expected | Actual | Status |
|------|------|----------|--------|--------|
| Inactive staff | User in staff_users with is_active=false | 403, code=FORBIDDEN | | ⬜ |

**Steps:**
1. Create test staff user in Supabase Dashboard
2. Insert into staff_users with is_active=false
3. Login to get JWT
4. Call admin endpoints with that JWT
5. Verify 403 FORBIDDEN

#### TC-SEC-007: Valid Active Admin → 200
| Test | User | Expected | Actual | Status |
|------|------|----------|--------|--------|
| Active admin | Test admin (role=admin, is_active=true) | 200 OK | | ⬜ |

### 2.2 RLS Behavior Tests

#### TC-SEC-008: Public Read Access (anon role)
| Table | Policy | Test | Expected | Actual | Status |
|-------|--------|------|----------|--------|--------|
| menu_items | Public read active | GET /public/menu | 200 OK, only is_active=true | | ⬜ |
| combos | Public read active | GET /public/combos | 200 OK, only is_active=true | | ⬜ |
| promotions | Public read valid | GET /public/promos | 200 OK, valid date range | | ⬜ |
| cafe_settings | Public read | GET /public/settings | 200 OK | | ⬜ |
| reviews | Public read | GET /public/reviews | 200 OK | | ⬜ |

#### TC-SEC-009: Staff Write Access (service role bypasses RLS)
| Table | Policy | Test | Expected | Actual | Status |
|-------|--------|------|----------|--------|--------|
| menu_items | Staff full access | POST /admin/menu/items (service role) | 201 Created | | ⬜ |
| orders | Staff full access | PATCH /admin/orders/:id/status (service role) | 200 OK | | ⬜ |
| bills | Staff full access | POST /admin/bills (service role) | 201 Created | | ⬜ |

**Note:** Netlify Functions use service role key which bypasses RLS entirely.

#### TC-SEC-010: Anon Cannot Write
| Table | Test | Expected | Actual | Status |
|-------|------|----------|--------|--------|
| orders | POST /public/place-order (anon) | 200 OK (validated via edge function) | | ⬜ |
| reviews | POST /public/submit-review (anon) | 200 OK (with validation) | | ⬜ |
| menu_items | Direct DB insert (anon) | 403/401 (RLS blocks) | | ⬜ |

### 2.3 SECURITY DEFINER Function ACLs

#### TC-SEC-011: Function Execute Permissions
**Verify SECURITY DEFINER functions are only executable by service role**

| Function | PUBLIC | anon | authenticated | service_role | Status |
|----------|--------|------|---------------|--------------|--------|
| create_order_server | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |
| submit_review_server | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |
| get_orders_staff | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |
| create_bill_from_order_server | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |
| check_rate_limit | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |
| is_staff_v2_safe | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |
| update_order_status_safe | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |
| get_order_details_admin | REVOKED | REVOKED | REVOKED | GRANTED (via SECURITY DEFINER) | ⬜ |

**Verification Query:**
```sql
SELECT 
  p.proname,
  has_function_privilege('anon', p.oid, 'EXECUTE') as anon_can_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') as auth_can_execute
FROM pg_proc p
JOIN pg_namespace n ON p.pronamespace = n.oid
WHERE n.nspname = 'public'
AND p.proname IN (
  'create_order_server', 'submit_review_server', 'get_orders_staff',
  'create_bill_from_order_server', 'check_rate_limit', 'is_staff_v2_safe',
  'update_order_status_safe', 'get_order_details_admin'
)
ORDER BY p.proname;
```

#### TC-SEC-012: search_path Fixed in SECURITY DEFINER Functions
| Function | search_path Set | Status |
|----------|-----------------|--------|
| create_order_server | `SET search_path = public` | ⬜ |
| submit_review_server | `SET search_path = public` | ⬜ |
| get_orders_staff | `SET search_path = public` | ⬜ |
| create_bill_from_order_server | `SET search_path = public` | ⬜ |
| check_rate_limit | `SET search_path = public` | ⬜ |
| is_staff_v2_safe | `SET search_path = public` | ⬜ |
| update_order_status_safe | `SET search_path = public` | ⬜ |
| get_order_details_admin | `SET search_path = public` | ⬜ |

**Verification Query:**
```sql
SELECT proname, prosecdef, proconfig
FROM pg_proc p
JOIN pg_namespace n ON p.pronamespace = n.oid
WHERE n.nspname = 'public'
AND p.proname IN (
  'create_order_server', 'submit_review_server', 'get_orders_staff',
  'create_bill_from_order_server', 'check_rate_limit', 'is_staff_v2_safe',
  'update_order_status_safe', 'get_order_details_admin'
);
-- prosecdef = true means SECURITY DEFINER
-- proconfig should contain 'search_path=public'
```

### 2.4 Service-Role Key Isolation

#### TC-SEC-013: Service Role Key Not in Frontend
| Check | Expected | Actual | Status |
|-------|----------|--------|--------|
| VITE_SUPABASE_SERVICE_ROLE_KEY in .env | NOT PRESENT | Verified: `.env` contains only `VITE_SHEET_API_URL`, `VITE_WHATSAPP_NUMBER`, `VITE_APP_NAME`, `VITE_DEFAULT_OPEN_TIME`, `VITE_DEFAULT_CLOSE_TIME`, `VITE_THEME`, `VITE_DEV_NAME`, `VITE_DEV_EMAIL`, `VITE_API_SECRET` | ✅ PASS |
| SUPABASE_SERVICE_ROLE_KEY in frontend bundle | NOT PRESENT | Verified: `npm run build` (`vite build`) + `grep -rnE "SERVICE_ROLE\|service_role" src/ dist/` returned 0 matches | ✅ PASS |
| Service role key only in Netlify env vars | PRESENT | Not verifiable locally (no Netlify CLI / dashboard access in session) | ⛔ BLOCKED |

#### TC-SEC-014: Service Role Key Usage
| Location | Usage | Expected | Actual | Status |
|----------|-------|----------|--------|--------|
| Netlify Functions | `getSupabaseAdmin()` | Creates client with service role key | | ⬜ |
| Frontend (supabase.ts) | `createClient(anonKey)` | Creates client with anon key only | | ⬜ |
| Admin API (adminApi.ts) | Uses user's access_token | No service role key | | ⬜ |

### 2.5 Audit Trigger Behavior

#### TC-SEC-015: Audit Log on Order Mutations
| Action | Table | Expected Audit Entry | Actual | Status |
|--------|-------|----------------------|--------|--------|
| PATCH order status (valid) | orders | INSERT with action=UPDATE, old_data, new_data | | ⬜ |
| POST create bill | bills | INSERT with action=INSERT | | ⬜ |
| POST create payment | payments | INSERT with action=INSERT | | ⬜ |
| POST create expense | expenses | INSERT with action=INSERT | | ⬜ |
| PATCH update expense | expenses | INSERT with action=UPDATE | | ⬜ |

**Verify audit log structure:**
```sql
SELECT 
  table_name,
  action,
  old_data,
  new_data,
  user_id,
  created_at
FROM audit_log
ORDER BY created_at DESC
LIMIT 20;
```

#### TC-SEC-016: Audit Trigger on Staff Changes
| Action | Table | Expected Audit Entry | Actual | Status |
|--------|-------|----------------------|--------|--------|
| INSERT staff_users | staff_users | INSERT with new_data | | ⬜ |
| UPDATE staff_users | staff_users | UPDATE with old_data, new_data | | ⬜ |
| DELETE staff_users | staff_users | DELETE with old_data | | ⬜ |

### 2.6 Error Handling

#### TC-SEC-017: Error Response Format
| Scenario | Endpoint | Expected Format | Actual | Status |
|----------|----------|-----------------|--------|--------|
| Validation error | Any (invalid params) | `{success:false, error:{code:VALIDATION_ERROR, message, details, statusCode:400}}` | | ⬜ |
| Unauthorized | Any (invalid token) | `{success:false, error:{code:UNAUTHORIZED, message, statusCode:401}}` | | ⬜ |
| Forbidden | Any (non-staff) | `{success:false, error:{code:FORBIDDEN, message, statusCode:403}}` | | ⬜ |
| Not found | GET /admin/orders/:id (invalid) | `{success:false, error:{code:NOT_FOUND, message, statusCode:404}}` | | ⬜ |
| Conflict | PATCH status (409) | `{success:false, error:{code:CONFLICT, message, statusCode:409}}` | | ⬜ |
| Internal error | DB error | `{success:false, error:{code:INTERNAL_ERROR, message, statusCode:500}}` | | ⬜ |

#### TC-SEC-018: No Sensitive Data in Error Responses
| Test | Check | Expected | Actual | Status |
|------|-------|----------|--------|--------|
| DB error in response | Check error.message | No SQL, no stack traces, no internal details | | ⬜ |
| Validation error | Check error.details | Only field paths and messages | | ⬜ |

### 2.7 Rate Limiting

#### TC-SEC-019: check_rate_limit Function
| Test | Identifier | Expected | Actual | Status |
|------|------------|----------|--------|--------|
| Under limit | `ip:192.168.1.1` | `allowed: true, remaining: N-1` | | ⬜ |
| At limit | `ip:192.168.1.1` (N requests) | `allowed: true, remaining: 0` | | ⬜ |
| Over limit | `ip:192.168.1.1` (N+1 requests) | `allowed: false, remaining: 0, error: Rate limit exceeded` | | ⬜ |
| Window reset | Wait for window to expire | `allowed: true, remaining: N` | | ⬜ |

**Test via SQL:**
```sql
-- Test rate limit function directly
SELECT check_rate_limit('test_ip_1', 'test_endpoint', 5, 1);
-- Run 5 times, then 6th should fail
```

#### TC-SEC-020: Rate Limit Integration in Functions
| Function | Rate Limit Applied | Expected | Actual | Status |
|----------|-------------------|----------|--------|--------|
| create_order_server | Per IP + user | 429 when exceeded | | ⬜ |
| submit_review_server | Per IP | 429 when exceeded | | ⬜ |

---

## 3. Real vs Mocked Test Classification

| Test ID | Type | Description |
|---------|------|-------------|
| TC-SEC-001 to TC-SEC-007 | **REAL RUNTIME** | Live HTTP calls to deployed Netlify Functions |
| TC-SEC-008 to TC-SEC-010 | **REAL RUNTIME** | Live HTTP calls with anon/service role |
| TC-SEC-011 to TC-SEC-012 | **REAL RUNTIME** | SQL queries against live Supabase |
| TC-SEC-013 to TC-SEC-014 | **CODE REVIEW** | Verified via source code inspection |
| TC-SEC-015 to TC-SEC-016 | **REAL RUNTIME** | SQL verification after live mutations |
| TC-SEC-017 to TC-SEC-018 | **REAL RUNTIME** | Live HTTP calls checking response format |
| TC-SEC-019 to TC-SEC-020 | **REAL RUNTIME** | SQL + HTTP calls |

---

## 4. Test Execution Log

| Test Case | Date/Time | Executed By | Type | Result | Notes |
|-----------|-----------|-------------|------|--------|-------|
| TC-SEC-001 | 2026-12-15 19:33 IST | Antigravity | REAL | ✅ PASS | All 5 endpoints (`GET /admin/orders`, `GET /admin/orders/:id`, `PATCH /admin/orders/:id/status`, `GET /admin/dashboard`, `POST /staff/verify-session`) returned `HTTP 401` `UNAUTHORIZED` when missing `Authorization` header |
| TC-SEC-002 | 2026-12-15 19:33 IST | Antigravity | REAL | ✅ PASS | `Authorization: invalidtoken`, `Bearer `, and `Basic ...` all returned `HTTP 401` `UNAUTHORIZED` |
| TC-SEC-003 .. TC-SEC-010 | 2026-12-15 19:33 IST | Antigravity | REAL | ⛔ BLOCKED | Single-owner `TEST_ADMIN_EMAIL` / `TEST_ADMIN_PASSWORD` not yet configured in `.env` (multi-staff `NON_STAFF_*` / `INACTIVE_STAFF_*` removed under single-owner model) |
| TC-SEC-011 .. TC-SEC-012 | 2026-12-15 19:33 IST | Antigravity | REAL | ⛔ BLOCKED | `ppfcafe` is `ACTIVE_HEALTHY`, but `SUPABASE_DB_URL` / `psql` or Docker (for `supabase db dump`) is unavailable to run SQL privilege queries |
| TC-SEC-013 | 2026-12-15 19:33 IST | Antigravity | BUILD + GREP | ✅ PASS (Frontend/Bundle) | `npm run build` + `grep -rnE "SERVICE_ROLE\|service_role" src/ dist/` = 0 matches; `.env` has no `VITE_SUPABASE_SERVICE_ROLE_KEY` |
| TC-SEC-014 | 2026-12-15 19:33 IST | Antigravity | CODE REVIEW | ⛔ BLOCKED (Runtime) | Frontend `supabase.ts` uses anon key; Netlify env var presence not verifiable locally |
| TC-SEC-015 .. TC-SEC-020 | 2026-12-15 19:33 IST | Antigravity | REAL | ⛔ BLOCKED | Requires `SUPABASE_*` env vars, test credentials, and `SUPABASE_DB_URL` |

---

## 5. Issues Found

| Issue ID | Test Case | Severity | Description | Status |
|----------|-----------|----------|-------------|--------|
| SEC-001 | TC-SEC-001, TC-SEC-002 | Critical | `netlify-cli` `functions:serve` returned `HTTP 404` for nested functions & bare `ApiResponse` returned `500`; `netlify.toml` `[headers]` syntax warning | ✅ Fixed (`router.ts`, `*/index.ts`, `[[headers]]`) |
| SEC-002 | TC-SEC-003..012, 015..020 | High | Missing `.env` staging variables (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `SUPABASE_DB_URL`, test user credentials) | ⛔ Open |

---

## 6. Sign-Off

| Role | Name | Signature | Date |
|------|------|-----------|------|
| Developer | | | |
| Reviewer | | | |

---

*Report updated: 2026-12-15 19:05 IST*
*Branch: `feat/admin-panel` (HEAD: `c3991f5c13e1019fc0fbd89a44272cbe2eb001ed`)*
*Supabase Project: `ppfcafe` (ref: `emezbzkhskrrrxfpzzxk` — `INACTIVE`)*