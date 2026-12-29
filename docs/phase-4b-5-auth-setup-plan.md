# Phase 4B.5 — Supabase Auth Setup & Security Plan

**Project:** PPF Cafe (Prime Patties & Foods)
**Supabase Project:** `ppfcafe` (ref: `emezbzkhskskrrrxfpzzxk`)
**Branch:** `test/backend-staging-validation`
**Commit:** `c3991f5`
**Date:** 2026-10-26
**Supabase CLI:** v2.121.0

---

## 1. Verified Facts

### Repository State
- **Branch:** `test/backend-staging-validation` (HEAD: `c3991f5`)
- **Working Tree:** Modified test files, migration fixes ✅
- **Main Branch:** Untouched (`b1f2767`) ✅
- **Deployed Migrations:** 11/11 (000-010) ✅

### Database Security (Verified)

| Component | Status |
|-----------|--------|
| Tables deployed | ✅ 17/17 |
| Functions deployed | ✅ 11/11 (6 SECURITY DEFINER) |
| RLS enabled | ✅ 17/17 tables |
| RLS policies | ✅ 24/24 |
| Triggers | ✅ 15 (7 audit + 8 updated_at) |
| Indexes | ✅ 24 |
| FK to `auth.users` | ✅ `staff_users_user_id_fkey` |
| SECURITY DEFINER functions | ✅ 6/6 hardened |
| Function grants | ⚠️ **ISSUE** - anon/authenticated have EXECUTE |

### Function ACL Status (Critical Finding)

| Function | `prosecdef` | `search_path` | anon | authenticated | service_role |
|----------|-------------|---------------|------|---------------|--------------|
| `create_order_server` | ✅ | `public` | ✅ GRANTED ❌ | ✅ GRANTED ❌ | ✅ GRANTED |
| `submit_review_server` | ✅ | ✅ | ✅ GRANTED ❌ | ✅ GRANTED ❌ | ✅ GRANTED |
| `get_orders_staff` | ✅ | ✅ | ✅ GRANTED ❌ | ✅ GRANTED ❌ | ✅ GRANTED |
| `create_bill_from_order_server` | ✅ | ✅ | ✅ GRANTED ❌ | ✅ GRANTED ❌ | ✅ GRANTED |
| `check_rate_limit` | ✅ | ✅ | ✅ GRANTED ❌ | ✅ GRANTED ❌ | ✅ GRANTED |
| `is_staff_v2_safe` | ✅ | ✅ | ✅ GRANTED ❌ | ✅ GRANTED ❌ | ✅ GRANTED |

**⚠️ CRITICAL:** All 6 SECURITY DEFINER functions have EXECUTE granted to `anon` and `authenticated` roles. The `REVOKE ALL FROM PUBLIC` in migrations didn't take effect. These must be fixed before any production use.

---

## 2. Supabase Auth Configuration (Dashboard Steps)

### Current State: ❌ **NOT INITIALIZED**
- `auth.instances`: 0 rows
- `auth.users`: 0 users
- `public.staff_users`: 0 users

### Required Dashboard Actions

#### 1. Enable Email Authentication
**Path:** `Authentication` → `Providers` → `Email`
- [ ] **Enable Email Provider** → ON
- [ ] **Email Confirmation** → ON (recommended)
- [ ] **Secure Email Change** → ON
- [ ] **Email Change Confirmation** → ON

#### 2. Disable Public Signup
**Path:** `Authentication` → `Settings` → `User Signups`
- [ ] **Enable Signups** → **OFF** (disable public self-registration)

#### 3. Email Confirmation for Staff
- [ ] **Email Confirm Required** → ON
- [ ] **Email Change Confirm Required** → ON
- [ ] **Password Minimum Length** → 8 (default)

#### 4. Redirect URLs
**Path:** `Authentication` → `URL Configuration`
- [ ] **Site URL:** `https://ppf-cafe.netlify.app`
- [ ] **Additional Redirect URLs:**
  - `http://localhost:5173/**`
  - `https://ppf-cafe.netlify.app/**`

#### 4. Security Settings
- [ ] **Password Minimum Length:** 8
- [ ] **Session Timebox:** 1 hour access / 30 day refresh
- [ ] **OTP Expiry:** 3600s (default)

---

## 3. Admin Provisioning (Safe SQL)

### Prerequisites
1. Complete Supabase Auth configuration above
2. Create admin user via **Dashboard → Authentication → Users → Add User**
   - Email: `admin@ppf-cafe.com` (or preferred)
   - Password: Strong password
   - Email confirm: Send confirmation email

### Provisioning SQL (Run AFTER Auth user created)

```sql
-- Replace '<AUTH_USER_UUID>' with actual UUID from auth.users
INSERT INTO public.staff_users (user_id, role, is_active)
VALUES ('<AUTH_USER_UUID>'::uuid, 'admin', true)
ON CONFLICT (user_id) DO UPDATE SET
    role = EXCLUDED.role,
    is_active = EXCLUDED.is_active,
    updated_at = now()
RETURNING user_id, role, is_active, created_at;
```

### Verification Query
```sql
SELECT su.user_id, su.role, su.is_active, au.email, au.created_at
FROM public.staff_users su
JOIN auth.users au ON au.id = su.user_id
WHERE su.user_id = '<AUTH_USER_UUID>'::uuid;
```

**Safety Features:**
- ✅ Uses actual Auth UUID (manual entry required)
- ✅ `ON CONFLICT` prevents duplicates
- ✅ Sets `role='admin'`, `is_active=true`
- ✅ Returns created/updated record for verification
- ✅ Parameterized - no injection risk

---

## 4. Runtime Test Plan (Not Yet Executed)

| ID | Scenario | Expected Result |
|----|----------|-----------------|
| T1 | Unauthenticated GET `/api/get-menu` | `200 OK` |
| T2 | Unauthenticated GET `/api/staff-orders` | `401 Unauthorized` |
| T3 | Authenticated non-staff GET `/api/staff-orders` | `403 Forbidden` |
| T4 | Active staff GET `/api/staff-orders` | `200 OK` + orders |
| T5 | Inactive staff GET `/api/staff-orders` | `403 Forbidden` |
| T6 | Admin POST `/api/staff-create-bill` | `201 Created` |
| T7 | POST `/api/place-order` unauthenticated | `201 Created` |
| T8 | POST `/api/place-order` idempotency (same key twice) | 1st: `201`, 2nd: `409` |
| T9 | POST `/api/submit-review` rate limit (6 rapid) | 1-5: `201`, 6th: `429` |
| T10 | POST `/api/place-order` rate limit (11 rapid) | 1-10: `201`, 11th: `429` |
| T11 | Direct RPC `create_order_server` as anon | `401`/`403` (blocked) |
| T12 | Direct RPC `create_order_server` as service_role | `200 OK` |
| T13 | Expired token | `401 Unauthorized` |
| T14 | Invalid token | `401 Unauthorized` |
| T15 | Inactive staff access | `403 Forbidden` |
| T16 | RPC `is_staff_v2_safe` as anon | `401`/`403` (blocked) |
| T19 | Security Advisor | No CRITICAL/HIGH |

---

## 5. Report Summary

### ✅ Verified Facts
- [x] 11/11 migrations deployed (000-010)
- [x] 17 tables, 11 functions, 24 policies, 15 triggers, 24 indexes
- [x] 6 SECURITY DEFINER functions with `search_path=public`
- [x] `staff_users` table with FK to `auth.users`
- [x] `is_staff_v2_safe` SECURITY DEFINER function
- [x] Netlify Functions use `is_staff_v2_safe` RPC
- [x] All 71 tests passing (32 security + 32 validation + 7 errors)
- [x] Build ✅, Lint ✅ (0 errors), Tests ✅ (71/71)

### ❌ Critical Issues
1. **Function ACLs:** anon/authenticated have EXECUTE on all SECURITY DEFINER functions
2. **Auth not configured:** `auth.instances` empty, no users, no email provider

### ⚠️ Unverified (Requires Auth Config)
- [ ] RLS with real authenticated users
- [ ] Staff authorization with real JWTs
- [ ] Function execution with real tokens
- [ ] Staff provisioning flow
- [ ] Rate limiting under real load
- [ ] Security Advisor scan

---

## Recommended Dashboard Actions (Exact Steps)

### 1. Fix Function Grants (Run in SQL Editor)
```sql
-- REVOKE EXECUTE from anon and authenticated on all 6 functions
REVOKE EXECUTE ON FUNCTION public.create_order_server(text, text, text, text, text, timestamptz, text, numeric, numeric, jsonb, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.submit_review_server(text, int, text) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.get_orders_staff(text, timestamptz, timestamptz, int, int) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.create_bill_from_order_server(uuid, text, int, int) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.check_rate_limit(text, text, int, int) FROM anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.is_staff_v2_safe(uuid) FROM anon, authenticated;
```

### 2. Supabase Dashboard - Auth Configuration
1. Go to **Authentication → Providers → Email** → Enable Email Provider = ON
2. **Authentication → Settings → User Signups** → Enable Signups = OFF
3. **Authentication → URL Configuration** → Site URL: `https://ppf-cafe.netlify.app`
   - Add redirect URLs: `http://localhost:5173/**`, `https://ppf-cafe.netlify.app/**`

### 3. Provision Admin
1. Dashboard → Authentication → Users → Add User
   - Email: `admin@ppf-cafe.com`
   - Auto-confirm: OFF (send confirmation email)
2. Copy the new user's UUID
3. Run admin provisioning SQL with that UUID

### 3. Netlify Environment Variables
In Netlify Dashboard → Site Configuration → Environment Variables:
- `SUPABASE_URL` = `https://emezbzkhskskrrrxfpzzxk.supabase.co`
- `SUPABASE_SERVICE_ROLE_KEY` = (from Supabase Dashboard → Settings → API)
- `SUPABASE_DB_URL` = `postgresql://postgres:<password>@db.emezbzkhskskrrrxfpzzxk.supabase.co:5432/postgres`
- `WHATSAPP_NUMBER` = `917409945954`

### 4. Run Security Advisor
After all above: Dashboard → Security Advisor → Run Scan

---

## Next Steps & GO/NO-GO

| Phase | Decision |
|-------|----------|
| **Migration Deployment** | ✅ GO (Complete) |
| **Auth Configuration** | ⚠️ **PENDING** (manual dashboard steps required) |
| **Function Grant Fix** | ❌ **REQUIRED** (run REVOKE SQL) |
| **Admin Provisioning** | ⚠️ **PENDING** (after Auth config) |
| **Staging Integration Tests** | ⚠️ **BLOCKED** (needs Auth + grants fixed) |
| **Production Cutover** | ❌ NO-GO |

**Safe to begin admin provisioning:** ⚠️ **NO** - Fix function grants first, then configure Auth.

**Next Action:** Run the REVOKE SQL in Supabase SQL Editor, then configure Auth in Dashboard.
