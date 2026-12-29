# Phase 4B.7 — Admin Provisioning Preflight Plan

**Project:** PPF Cafe (Prime Patties & Foods)
**Supabase Project:** `ppfcafe` (ref: `emezbzkhskskrrrxfpzzxk`)
**Branch:** `test/backend-staging-validation`
**Commit:** `c3991f5`
**Date:** 2026-10-26
**Supabase CLI:** v2.121.0
**Region:** ap-south-1 (Mumbai)

---

## 1. Repository State Verification

| Item | Status |
|------|--------|
| **Branch** | `test/backend-staging-validation` ✅ |
| **HEAD** | `c3991f5` (fix: close security gaps in staging backend) ✅ |
| **Main Branch** | Untouched (`b1f2767`) ✅ |
| **Migrations Applied** | 11/11 (000-010) ✅ |
| **Working Tree** | Modified test files, migration tweaks (as expected) |

---

## 2. Supabase Project Link Verification

| Item | Status |
|------|--------|
| **Project Ref** | `emezbzkhskskrrrxfpzzxk` ✅ |
| **Project Name** | `ppfcafe` ✅ |
| **Organization** | `eiwghgyeqezabcgrsqnz` ✅ |
| **Remote DB Accessible** | ✅ |
| **Migrations Applied** | 11/11 (000-010) ✅ |
| **Auth Users** | 0 (empty - pending configuration) |
| **Staff Users** | 0 (empty - pending provisioning) |

---

## 2. Staff Users Table Schema

| Column | Type | Nullable | Default | Constraints |
|--------|------|----------|---------|-------------|
| `user_id` | uuid | NO | (none) | PRIMARY KEY |
| `role` | text | NO | `'staff'` | CHECK (`role` IN ('admin','manager','staff')) |
| `is_active` | boolean | NO | `true` | |
| `created_at` | timestamptz | NO | `now()` | |
| `updated_at` | timestamptz | NO | `now()` | |

**Constraints:**
- **PK:** `staff_users_pkey` on `user_id`
- **FK:** `staff_users_user_id_fkey` → `auth.users(id)` ON DELETE CASCADE ✅
- **Check:** `staff_users_role_check` ensures role in ('admin','manager','staff')

---

## 3. `is_staff_v2_safe()` Function Analysis

**Function Signature:**
```sql
is_staff_v2_safe(p_user_id uuid) RETURNS boolean
```

**Function Definition:**
```sql
CREATE OR REPLACE FUNCTION public.is_staff_v2_safe(p_user_id uuid)
RETURNS boolean
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public'
AS $function$
DECLARE
    v_is_staff BOOLEAN := false;
BEGIN
    BEGIN
        SELECT EXISTS (
            SELECT 1 FROM staff_users
            WHERE user_id = p_user_id
            AND is_active = true
        ) INTO v_is_staff;
    EXCEPTION WHEN OTHERS THEN
        v_is_staff := false;
    END;
    RETURN v_is_staff;
END;
$function$;
```

**Key Security Properties:**
| Property | Status |
|----------|--------|
| `SECURITY DEFINER` | ✅ Yes |
| `search_path` | `public` ✅ |
| `prosecdef` | ✅ true |
| Parameter | Explicit `p_user_id uuid` (no `auth.uid()` dependency) |
| Authorization Check | Queries `staff_users` where `is_active = true` |
| Fail-closed | ✅ Returns `false` on any exception |
| Execution Grants | `service_role` only (anon/authenticated revoked) ✅ |
| Trigger Context | Called via `supabase.rpc('is_staff_v2_safe', { p_user_id })` |

**Behavior:**
- Returns `true` if `user_id` exists in `staff_users` with `is_active = true`
- Returns `false` for non-existent users, inactive users, or any error
- Called via `supabase.rpc()` from Netlify Functions using service-role client

---

## 4. Netlify Staff Authentication Middleware Verification

### Files Inspected:
- `/netlify/functions/_shared/supabase.ts` - Central auth module
- `/netlify/functions/staff/get-orders.ts` - Staff orders endpoint
- `/netlify/functions/staff/create-bill.ts` - Staff bill creation endpoint

### Authentication Flow (All Staff Endpoints):

```typescript
// 1. Extract Bearer token from Authorization header
const token = authHeader.slice(7);

// 2. Verify JWT via Supabase Auth (service-role client)
const { user, error } = await getUserFromToken(token);
if (authError || !user) return 401 Unauthorized;

// 3. Authoritative staff check via RPC (uses staff_users table)
if (!await isStaff(user.id)) return 403 Forbidden;
```

**Verification Results:**
| Check | Status |
|-------|--------|
| JWT verified via `supabase.auth.getUser()` | ✅ |
| Staff check uses `is_staff_v2_safe()` RPC | ✅ |
| Calls `staff_users` table (authoritative) | ✅ |
| Fail-closed on error | ✅ |
| Called in `get-orders.ts` | ✅ (line 23) |
| Called in `create-bill.ts` | ✅ (line 23) |
| Deprecated `isStaffLegacy()` not used | ✅ |

**Finding:** All staff endpoints consistently use the authoritative `staff_users` table via `is_staff_v2_safe()` RPC. No legacy JWT-based `app_metadata.role` check is used in production code paths. ✅

---

## 3. Admin Provisioning SQL (Parameterized)

### Prerequisites
1. Supabase Auth configured (email provider enabled)
2. Admin user created in Supabase Auth Dashboard -> Authentication -> Users -> Add User
3. Note the generated `auth.users.id` (UUID)

### Provisioning SQL (Run AFTER Auth User Created)

```sql
-- Phase 4B.7: Provision Admin Staff User
-- Replace '<AUTH_USER_UUID>' with the actual UUID from auth.users
-- Run in Supabase Dashboard -> SQL Editor

INSERT INTO public.staff_users (user_id, role, is_active)
VALUES ('<AUTH_USER_UUID>'::uuid, 'admin', true)
ON CONFLICT (user_id) DO UPDATE SET
    role = EXCLUDED.role,
    is_active = EXCLUDED.is_active,
    updated_at = now()
RETURNING user_id, role, is_active, created_at;
```

**Safety Features:**
- ✅ Uses actual Auth UUID (must be provided manually - no auto-generation)
- ✅ `ON CONFLICT` prevents duplicates
- ✅ `ON CONFLICT DO UPDATE` safely handles re-provisioning
- ✅ Sets `role='admin'`, `is_active=true` explicitly
- ✅ Returns created/updated record for verification
- ✅ FK to `auth.users(id)` ensures user exists in Auth
- ✅ No passwords/tokens in SQL

**Verification Query (Run After Provisioning):**
```sql
SELECT 
    su.user_id,
    su.role,
    su.is_active,
    su.created_at,
    su.updated_at,
    au.email,
    au.created_at as auth_created_at
FROM public.staff_users su
JOIN auth.users au ON au.id = su.user_id
WHERE su.user_id = '<AUTH_USER_UUID>'::uuid;
```

---

## 4. Verification Queries (Read-Only)

### Verify Staff User Exists
```sql
SELECT * FROM public.staff_users WHERE user_id = '<AUTH_USER_UUID>'::uuid;
```

### Verify FK Constraint Exists
```sql
SELECT conname, contype, conrelid::regclass, confrelid::regclass
FROM pg_constraint
WHERE conrelid = 'public.staff_users'::regclass;
```

### Verify Function Grants
```sql
SELECT 
    proname,
    has_function_privilege('service_role', oid, 'EXECUTE') as svc_exec,
    has_function_privilege('anon', oid, 'EXECUTE') as anon_exec,
    has_function_privilege('authenticated', oid, 'EXECUTE') as auth_exec
FROM pg_proc
WHERE proname = 'is_staff_v2_safe';
```

### Verify RLS on staff_users
```sql
SELECT tablename, rowsecurity FROM pg_tables WHERE tablename = 'staff_users';
```

---

## 5. Provisioning Checklist

| Step | Action | Status |
|------|--------|--------|
| 1. Configure Supabase Auth (Email provider) | Dashboard -> Auth -> Providers | ⏳ |
| 2. Create admin user in Auth | Dashboard -> Auth -> Users -> Add User | ⏳ |
| 3. Copy Auth user UUID | Copy from user details | ⏳ |
| 4. Run provisioning SQL | SQL Editor with actual UUID | ⏳ |
| 4. Verify with verification query | SQL Editor | ⏳ |
| 5. Test staff endpoints | Netlify Functions + JWT | ⏳ |

---

## 5. Safety Checklist

| Safety Rule | Compliance |
|-------------|------------|
| No Auth user created/modified by this plan | ✅ |
| No INSERT/UPDATE/DELETE executed | ✅ |
| No passwords/tokens printed | ✅ |
| No schema/migration changes | ✅ |
| Parameterized SQL with explicit UUID | ✅ |
| Duplicate handling via ON CONFLICT | ✅ |
| FK to auth.users enforced | ✅ |
| Read-only verification queries provided | ✅ |

---

## 6. Provisioning Safe to Proceed: ✅ YES

**Conditions Met:**
- ✅ `staff_users` table exists with correct schema and FK to `auth.users`
- ✅ `is_staff_v2_safe()` function exists, SECURITY DEFINER, fail-closed
- ✅ Netlify middleware uses authoritative `staff_users` table check
- ✅ Parameterized provisioning SQL with ON CONFLICT handling
- ✅ Read-only verification queries provided
- ✅ No secrets/passwords in plan
- ✅ No execution of provisioning SQL (requires manual approval)

**Blocker:** Supabase Auth must be configured first (email provider enabled, first admin user created in Auth Dashboard).

---

## 6. Next Steps (Manual, After Auth Configuration)

1. **Supabase Dashboard -> Authentication -> Providers** -> Enable Email
2. **Supabase Dashboard -> Authentication -> Users -> Add User** -> Create admin user
3. **Copy Auth User UUID** from user details
4. **Supabase Dashboard -> SQL Editor** -> Run provisioning SQL with actual UUID
4. **Run verification queries** to confirm
5. **Configure Netlify env vars** (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `WHATSAPP_NUMBER`)
6. **Test staff endpoints** with staff JWT

---

*Report generated: 2026-10-26*
*Branch: test/backend-staging-validation (c3991f5)*
*Supabase Project: ppfcafe (emezbzkhskskrrrxfpzzxk)*
*No production changes. No secrets exposed. No provisioning executed.*
