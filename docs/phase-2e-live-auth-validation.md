# PPF Cafe Admin Panel — Phase 2E Live Authentication Validation Report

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
| Test Admin Provisioning | ⛔ BLOCKED |
| Email/Password Login | ⛔ BLOCKED |
| JWT Issuance | ⛔ BLOCKED |
| JWT Verification | ⛔ BLOCKED |
| Session Persistence | ⛔ BLOCKED |
| Token Refresh | ⛔ BLOCKED |
| Logout | ⛔ BLOCKED |
| Invalid Password Handling | ⛔ BLOCKED |
| Expired Token Handling | ⛔ BLOCKED |

**Overall Status:** ⛔ **BLOCKED** (0/8 executed; Netlify Functions routing is now fixed and verified, but live auth tests remain blocked by missing Supabase/test credentials)

### Blocking Prerequisites Observed (2026-12-15 Routing Repair)
1. **Missing Supabase & Test Credentials in Environment:** `.env` contains only legacy Google Sheets/WhatsApp variables; `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, and `TEST_ADMIN_EMAIL` / `TEST_ADMIN_PASSWORD` are not set in `.env` or shell environment.
   *(Note: Netlify Functions routing for `/.netlify/functions/staff/verify-session` is now fixed via `netlify/functions/staff/index.ts` and verified returning `401 UNAUTHORIZED` for unauthenticated requests.)*

---

## 1. Test Admin Provisioning Verification

### 1.1 Supabase Dashboard Verification

**Action Required:** Developer to manually verify in Supabase Dashboard

| Check | Expected | Actual | Status |
|-------|----------|--------|--------|
| Test admin exists in `auth.users` | Yes | | ⬜ |
| Test admin exists in `public.staff_users` | Yes | | ⬜ |
| `staff_users.role` = `admin` | `admin` | | ⬜ |
| `staff_users.is_active` = `true` | `true` | | ⬜ |
| `is_staff_v2_safe(test_admin_uuid)` returns `true` | `true` | | ⬜ |

### 1.2 SQL Verification Queries

Run these queries in Supabase SQL Editor to verify provisioning:

```sql
-- Check auth.users
SELECT id, email, created_at, email_confirmed_at
FROM auth.users
WHERE email = '[TEST_ADMIN_EMAIL]';

-- Check staff_users
SELECT user_id, role, is_active, created_at, updated_at
FROM public.staff_users
WHERE user_id = '[TEST_ADMIN_UUID]';

-- Verify is_staff_v2_safe function
SELECT public.is_staff_v2_safe('[TEST_ADMIN_UUID]'::uuid) as is_staff;
```

### 1.3 Test Admin Details

| Property | Value |
|----------|-------|
| Email | `[TEST_ADMIN_EMAIL]` |
| User ID (UUID) | `[TEST_ADMIN_UUID]` |
| Role | `admin` |
| Is Active | `true` |
| Created At | `[TIMESTAMP]` |

---

## 2. Live Authentication Tests

### 2.1 Test Environment Setup

**Prerequisites:**
- Netlify dev server running: `netlify dev` (or deployed staging URL)
- Supabase project accessible
- Test admin credentials available locally (NOT logged in this report)

**Environment Variables Required (local .env for netlify dev):**
```bash
VITE_SUPABASE_URL=https://emezbzkhskrrrxfpzzxk.supabase.co
VITE_SUPABASE_ANON_KEY=[ANON_KEY_FROM_NETLIFY_ENV]
SUPABASE_URL=https://emezbzkhskrrrxfpzzxk.supabase.co
SUPABASE_SERVICE_ROLE_KEY=[SERVICE_ROLE_KEY_FROM_NETLIFY_ENV]
```

### 2.2 Test Cases

#### TC-AUTH-001: Email/Password Login
**Endpoint:** `POST /.netlify/functions/staff/login` (via Supabase Auth)
**Method:** Supabase `signInWithPassword()`

| Step | Action | Expected Result | Actual Result | Status |
|------|--------|-----------------|---------------|--------|
| 1 | Call `supabase.auth.signInWithPassword({ email: '[TEST_ADMIN_EMAIL]', password: '[PASSWORD]' })` | Returns session with access_token, refresh_token, user | | ⬜ |
| 2 | Verify `session.user.id` matches `[TEST_ADMIN_UUID]` | UUID matches | | ⬜ |
| 3 | Verify `session.user.email` matches `[TEST_ADMIN_EMAIL]` | Email matches | | ⬜ |
| 4 | Verify `session.access_token` is a valid JWT | JWT decodes successfully | | ⬜ |

**JWT Payload Verification:**
```javascript
// Decode and verify (DO NOT LOG TOKEN)
const payload = JSON.parse(atob(session.access_token.split('.')[1]));
console.log('sub:', payload.sub);
console.log('email:', payload.email);
console.log('role:', payload.app_metadata?.role);
console.log('exp:', new Date(payload.exp * 1000));
```

#### TC-AUTH-002: JWT Issuance Verification
**Verify the issued JWT contains correct claims**

| Check | Expected | Actual | Status |
|-------|----------|--------|--------|
| `sub` claim = user UUID | `[TEST_ADMIN_UUID]` | | ⬜ |
| `email` claim = user email | `[TEST_ADMIN_EMAIL]` | | ⬜ |
| `aud` claim = `authenticated` | `authenticated` | | ⬜ |
| `exp` claim > `iat` + 3600 | Token valid for ~1 hour | | ⬜ |
| `app_metadata.provider` = `email` | `email` | | ⬜ |

#### TC-AUTH-003: JWT Verification (Server-Side)
**Endpoint:** `POST /.netlify/functions/staff/verify-session`
**Headers:** `Authorization: Bearer <access_token>`

| Step | Action | Expected Result | Actual Result | Status |
|------|--------|-----------------|---------------|--------|
| 1 | POST to `/staff/verify-session` with valid token | 200 OK, `{ success: true, data: { staff: true, user: {...} } }` | | ⬜ |
| 2 | Verify `data.user.id` matches `[TEST_ADMIN_UUID]` | UUID matches | | ⬜ |
| 3 | Verify `data.staff` = `true` | `true` | | ⬜ |

#### TC-AUTH-004: Session Persistence (Page Refresh)
**Test:** Browser page refresh maintains session

| Step | Action | Expected Result | Actual Result | Status |
|------|--------|-----------------|---------------|--------|
| 1 | Login successfully | Session established | | ⬜ |
| 2 | Refresh browser page (F5) | Session restored from localStorage | | ⬜ |
| 3 | Verify `supabase.auth.getSession()` returns valid session | Session returned | | ⬜ |
| 4 | Verify `staff/verify-session` still returns 200 | 200 OK, staff: true | | ⬜ |

#### TC-AUTH-005: Token Auto-Refresh
**Test:** Access token refresh before expiry

| Step | Action | Expected Result | Actual Result | Status |
|------|--------|-----------------|---------------|--------|
| 1 | Login and wait for token near expiry (or manually set short expiry for test) | Token expires soon | | ⬜ |
| 2 | Make API call with near-expiry token | Supabase client auto-refreshes | | ⬜ |
| 3 | Verify new access_token works with `staff/verify-session` | 200 OK with new token | | ⬜ |
| 4 | Verify refresh_token rotated (new refresh_token issued) | New refresh_token in session | | ⬜ |

**Note:** Test by setting `JWT_EXPIRY` short in Supabase Auth settings temporarily, or mock time.

#### TC-AUTH-006: Logout
**Endpoint:** `supabase.auth.signOut()`

| Step | Action | Expected Result | Actual Result | Status |
|------|--------|-----------------|---------------|--------|
| 1 | Call `supabase.auth.signOut()` | No error | | ⬜ |
| 2 | Verify `supabase.auth.getSession()` returns `null` | `null` | | ⬜ |
| 3 | Verify `staff/verify-session` with old token returns 401 | 401 Unauthorized | | ⬜ |
| 4 | Verify redirect to `/admin/login` | Navigation occurs | | ⬜ |

#### TC-AUTH-007: Invalid Password Handling
**Test:** Wrong password rejection

| Step | Action | Expected Result | Actual Result | Status |
|------|--------|-----------------|---------------|--------|
| 1 | Call `signInWithPassword` with correct email, wrong password | Error: "Invalid login credentials" | | ⬜ |
| 2 | Verify no session created | `session` is `null` | | ⬜ |
| 3 | Verify error message doesn't reveal user existence | Generic error message | | ⬜ |

#### TC-AUTH-008: Expired Token Handling
**Test:** Expired JWT rejection

| Step | Action | Expected Result | Actual Result | Status |
|------|--------|-----------------|---------------|--------|
| 1 | Obtain valid token, manually expire it (or use old token) | Token expired | | ⬜ |
| 2 | Call `staff/verify-session` with expired token | 401 Unauthorized | | ⬜ |
| 3 | Verify error code = `UNAUTHORIZED` | `UNAUTHORIZED` | | ⬜ |
| 4 | Verify frontend redirects to login on 401 | Redirect to `/admin/login` | | ⬜ |

---

## 3. Test Execution Log

| Test Case | Date/Time | Executed By | Result | Notes |
|-----------|-----------|-------------|--------|-------|
| TC-AUTH-001 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Supabase project `ppfcafe` is `INACTIVE` (`HTTP 000`); no `TEST_ADMIN_*` or `NETLIFY_URL` configured |
| TC-AUTH-002 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Depends on TC-AUTH-001 |
| TC-AUTH-003 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Depends on TC-AUTH-001 and Netlify Functions runtime |
| TC-AUTH-004 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Depends on TC-AUTH-001 and `VITE_SUPABASE_*` env vars |
| TC-AUTH-005 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Depends on TC-AUTH-001 |
| TC-AUTH-006 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Depends on TC-AUTH-001 |
| TC-AUTH-007 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Supabase project `ppfcafe` is `INACTIVE` (`HTTP 000`) |
| TC-AUTH-008 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Netlify Functions runtime not available (`netlify` CLI missing, no `NETLIFY_URL`) |

---

## 4. Issues Found

| Issue ID | Test Case | Severity | Description | Status |
|----------|-----------|----------|-------------|--------|
| AUTH-001 | TC-AUTH-001..008 | High | Missing staging runtime env vars (`VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TEST_ADMIN_*`) | ⛔ Open |
| AUTH-002 | TC-AUTH-003, TC-AUTH-008 | Critical | `netlify-cli` `functions:serve` returned `HTTP 404` for nested path `/.netlify/functions/staff/verify-session` | ✅ Fixed (`staff/index.ts` + `router.ts`) |

---

## 5. Sign-Off

| Role | Name | Signature | Date |
|------|------|-----------|------|
| Developer | | | |
| Reviewer | | | |

---

*Report updated: 2026-12-15 19:05 IST*
*Branch: `feat/admin-panel` (HEAD: `c3991f5c13e1019fc0fbd89a44272cbe2eb001ed`)*
*Supabase Project: `ppfcafe` (ref: `emezbzkhskrrrxfpzzxk` — `INACTIVE`)*