# PPF Cafe Admin Panel — Phase 2E Live Order Workflow Validation Report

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
| GET /admin/orders (list) | ⛔ BLOCKED |
| GET /admin/orders (pagination) | ⛔ BLOCKED |
| GET /admin/orders (search) | ⛔ BLOCKED |
| GET /admin/orders (filters) | ⛔ BLOCKED |
| GET /admin/orders/:id (details) | ⛔ BLOCKED |
| PATCH /admin/orders/:id/status (valid transitions) | ⛔ BLOCKED |
| PATCH /admin/orders/:id/status (invalid transitions) | ⛔ BLOCKED |
| PATCH /admin/orders/:id/status (optimistic locking 409) | ⛔ BLOCKED |
| GET /admin/dashboard | ⛔ BLOCKED |
| Audit log creation | ⛔ BLOCKED |

**Overall Status:** ⛔ **BLOCKED** (0/51 live test cases executed; Netlify Functions routing for `/.netlify/functions/admin/*` is now fixed and verified, but order workflow tests remain blocked by missing admin JWT/credentials)

### Blocking Prerequisites Observed (2026-12-15 Routing Repair)
1. **Missing Admin JWT & Synthetic Test Order IDs:** `TEST_ADMIN_*`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` are not configured in `.env` or shell environment.
   *(Note: Netlify Functions routing for `/.netlify/functions/admin/*` is now fixed via `netlify/functions/admin/index.ts` and verified returning `401 UNAUTHORIZED` for unauthenticated requests.)*

---

## 1. Prerequisites

### 1.1 Test Data Setup (Synthetic Orders Only — Requires Explicit Approval)

> **Environment Warning:** Only a single Supabase project (`ppfcafe`, `emezbzkhskrrrxfpzzxk`, labeled `PRODUCTION` in Supabase Dashboard) is currently configured. Do **not** run synthetic inserts without explicit approval. Currently `orders` has `0` rows.

```sql
-- Insert 2 unambiguously tagged synthetic test orders (NO real customer data)
INSERT INTO public.orders (
  id, source_id, customer_name, phone, address, order_type, order_mode,
  subtotal_paise, discount_paise, total_paise, status, special_instructions,
  idempotency_key, confirmed_at
)
VALUES
  (
    '11111111-1111-4111-8111-111111111101',
    'SYNTHETIC_PHASE2E_PENDING_001',
    '[SYNTHETIC] Phase 2E Pending Test',
    '0000000001',
    NULL,
    'dine_in',
    'ASAP',
    10000,
    0,
    10000,
    'pending',
    'Synthetic Phase 2E test order - safe to delete',
    'synthetic-phase2e-pending-001',
    NULL
  ),
  (
    '11111111-1111-4111-8111-111111111102',
    'SYNTHETIC_PHASE2E_CONFIRMED_002',
    '[SYNTHETIC] Phase 2E Confirmed Test',
    '0000000002',
    NULL,
    'takeaway',
    'ASAP',
    15000,
    0,
    15000,
    'confirmed',
    'Synthetic Phase 2E test order - safe to delete',
    'synthetic-phase2e-confirmed-002',
    now()
  )
ON CONFLICT (source_id) DO NOTHING;
```

**Cleanup SQL (run after Phase 2E validation completes):**
```sql
DELETE FROM public.orders
WHERE source_id IN ('SYNTHETIC_PHASE2E_PENDING_001', 'SYNTHETIC_PHASE2E_CONFIRMED_002')
  AND customer_name LIKE '[SYNTHETIC]%';
```

### 1.2 Authentication
- Valid admin JWT token obtained from Phase 2E Auth tests
- Token must be included in `Authorization: Bearer <token>` header

---

## 2. Live Order API Tests

### 2.1 GET /admin/orders - Basic List

**Endpoint:** `GET /.netlify/functions/admin/orders`
**Headers:** `Authorization: Bearer <admin_token>`

| Test Case | Query Params | Expected | Actual | Status |
|-----------|--------------|----------|--------|--------|
| TC-ORD-001 | (none) | 200 OK, orders array, total count | | ⬜ |
| TC-ORD-002 | `limit=5` | 200 OK, max 5 orders | | ⬜ |
| TC-ORD-003 | `limit=20, offset=0` | 200 OK, first page | | ⬜ |
| TC-ORD-004 | `limit=20, offset=20` | 200 OK, second page | | ⬜ |
| TC-ORD-005 | `limit=100` (max) | 200 OK, max 100 orders | | ⬜ |
| TC-ORD-006 | `limit=201` (over max) | 400 Validation Error | | ⬜ |

**Response Structure Verification:**
```json
{
  "success": true,
  "data": {
    "orders": [...],
    "total": 42,
    "limit": 20,
    "offset": 0
  },
  "correlationId": "req_..."
}
```

### 2.2 GET /admin/orders - Search & Filters

| Test Case | Query Params | Expected | Actual | Status |
|-----------|--------------|----------|--------|--------|
| TC-ORD-007 | `search=Test` | 200 OK, filtered by customer name/phone/order ID | | ⬜ |
| TC-ORD-008 | `search=9876543210` | 200 OK, filtered by phone | | ⬜ |
| TC-ORD-009 | `search=ORDER_ID` | 200 OK, filtered by order ID | | ⬜ |
| TC-ORD-010 | `status=pending` | 200 OK, only pending orders | | ⬜ |
| TC-ORD-011 | `status=confirmed` | 200 OK, only confirmed orders | | ⬜ |
| TC-ORD-012 | `status=completed` | 200 OK, only completed orders | | ⬜ |
| TC-ORD-013 | `status=cancelled` | 200 OK, only cancelled orders | | ⬜ |
| TC-ORD-014 | `from=2026-01-01T00:00:00Z` | 200 OK, orders after date | | ⬜ |
| TC-ORD-015 | `to=2026-12-31T23:59:59Z` | 200 OK, orders before date | | ⬜ |
| TC-ORD-016 | `from=...&to=...` | 200 OK, date range | | ⬜ |
| TC-ORD-017 | `sort_by=created_at&sort_order=desc` | 200 OK, newest first | | ⬜ |
| TC-ORD-018 | `sort_by=created_at&sort_order=asc` | 200 OK, oldest first | | ⬜ |
| TC-ORD-019 | `sort_by=total_paise&sort_order=desc` | 200 OK, highest total first | | ⬜ |
| TC-ORD-020 | `sort_by=status&sort_order=asc` | 200 OK, sorted by status | | ⬜ |

### 2.3 GET /admin/orders/:id - Order Details

**Endpoint:** `GET /.netlify/functions/admin/orders/:id`
**Headers:** `Authorization: Bearer <admin_token>`

| Test Case | Order ID | Expected | Actual | Status |
|-----------|----------|----------|--------|--------|
| TC-ORD-021 | Valid pending order UUID | 200 OK, full order + items + bill (null) + payments ([]) | | ⬜ |
| TC-ORD-022 | Valid confirmed order UUID | 200 OK, full order + items | | ⬜ |
| TC-ORD-023 | Valid completed order with bill | 200 OK, order + items + bill + payments | | ⬜ |
| TC-ORD-024 | Non-existent UUID | 404 Not Found | | ⬜ |
| TC-ORD-025 | Invalid UUID format | 400 Validation Error | | ⬜ |

**Response Structure Verification:**
```json
{
  "success": true,
  "data": {
    "order": {
      "id": "...",
      "customer_name": "...",
      "phone": "...",
      "items": [...],
      "bill": {...} | null,
      "payments": [...]
    }
  },
  "correlationId": "req_..."
}
```

### 2.4 PATCH /admin/orders/:id/status - Valid Transitions

**Endpoint:** `PATCH /.netlify/functions/admin/orders/:id/status`
**Headers:** `Authorization: Bearer <admin_token>`, `Content-Type: application/json`
**Body:** `{ "status": "<new_status>" }`

**Valid Transitions:**
- `pending` → `confirmed`, `cancelled`
- `confirmed` → `preparing`, `cancelled`
- `preparing` → `ready`, `cancelled`
- `ready` → `completed`, `cancelled`
- `completed` → (none - terminal)
- `cancelled` → (none - terminal)

| Test Case | Current Status | New Status | Expected | Actual | Status |
|-----------|----------------|------------|----------|--------|--------|
| TC-ORD-026 | pending | confirmed | 200 OK, status updated | | ⬜ |
| TC-ORD-027 | pending | cancelled | 200 OK, status updated | | ⬜ |
| TC-ORD-028 | confirmed | preparing | 200 OK, status updated | | ⬜ |
| TC-ORD-029 | confirmed | cancelled | 200 OK, status updated | | ⬜ |
| TC-ORD-030 | preparing | ready | 200 OK, status updated | | ⬜ |
| TC-ORD-031 | preparing | cancelled | 200 OK, status updated | | ⬜ |
| TC-ORD-032 | ready | completed | 200 OK, status updated, completed_at set | | ⬜ |
| TC-ORD-033 | ready | cancelled | 200 OK, status updated | | ⬜ |

**Verify completed_at timestamp:**
```sql
-- After TC-ORD-032 (ready -> completed)
SELECT completed_at FROM orders WHERE id = '[ORDER_ID]';
-- Should be set to current timestamp
```

### 2.5 PATCH /admin/orders/:id/status - Invalid Transitions

| Test Case | Current Status | New Status | Expected | Actual | Status |
|-----------|----------------|------------|----------|--------|--------|
| TC-ORD-034 | pending | preparing | 400 Validation Error | | ⬜ |
| TC-ORD-035 | pending | ready | 400 Validation Error | | ⬜ |
| TC-ORD-036 | pending | completed | 400 Validation Error | | ⬜ |
| TC-ORD-037 | confirmed | completed | 400 Validation Error | | ⬜ |
| TC-ORD-038 | confirmed | ready | 400 Validation Error | | ⬜ |
| TC-ORD-039 | preparing | completed | 400 Validation Error | | ⬜ |
| TC-ORD-040 | completed | cancelled | 400 Validation Error | | ⬜ |
| TC-ORD-041 | completed | pending | 400 Validation Error | | ⬜ |
| TC-ORD-042 | cancelled | pending | 400 Validation Error | | ⬜ |
| TC-ORD-043 | cancelled | confirmed | 400 Validation Error | | ⬜ |
| TC-ORD-044 | (any) | invalid_status | 400 Validation Error | | ⬜ |

### 2.6 PATCH /admin/orders/:id/status - Optimistic Locking (409 Conflict)

**Test:** Concurrent modification detection

| Test Case | Setup | Expected | Actual | Status |
|-----------|-------|----------|--------|--------|
| TC-ORD-045 | 1. Fetch order (status=pending)<br>2. Update status to confirmed via SQL directly<br>3. Try PATCH with old status=pending | 409 Conflict, "Order was modified by another request" | | ⬜ |

**Steps to reproduce:**
```bash
# 1. Get order ID and current status (pending)
# 2. In Supabase SQL Editor, run:
UPDATE orders SET status = 'confirmed', updated_at = now() WHERE id = '[ORDER_ID]';
# 3. Immediately try PATCH with old status:
curl -X PATCH "https://[NETLIFY_SITE]/.netlify/functions/admin/orders/[ORDER_ID]/status" \
  -H "Authorization: Bearer [TOKEN]" \
  -H "Content-Type: application/json" \
  -d '{"status": "confirmed"}'
# Expected: 409 Conflict
```

### 2.7 GET /admin/dashboard

**Endpoint:** `GET /.netlify/functions/admin/dashboard`
**Headers:** `Authorization: Bearer <admin_token>`

| Test Case | Query Params | Expected | Actual | Status |
|-----------|--------------|----------|--------|--------|
| TC-ORD-046 | (none) | 200 OK, today's metrics | | ⬜ |
| TC-ORD-047 | `timezone=Asia/Kolkata` | 200 OK, metrics in IST | | ⬜ |
| TC-ORD-048 | `from=2026-01-01T00:00:00Z&to=2026-01-31T23:59:59Z` | 200 OK, monthly metrics | | ⬜ |

**Response Structure Verification:**
```json
{
  "success": true,
  "data": {
    "todayOrders": 5,
    "todayRevenue": 250000,
    "avgOrderValue": 50000,
    "pendingOrders": 2,
    "completedOrders": 10,
    "activeStaff": 3,
    "menuItems": 25,
    "timezone": "Asia/Kolkata",
    "dateRange": { "from": "...", "to": "..." }
  },
  "correlationId": "req_..."
}
```

---

## 3. Audit Log Verification

### 3.1 Audit Trigger Behavior

| Test Case | Action | Expected Audit Entry | Actual | Status |
|-----------|--------|----------------------|--------|--------|
| TC-AUD-001 | PATCH order status (valid) | INSERT in audit_log with table=orders, action=UPDATE, old_data, new_data | | ⬜ |
| TC-AUD-002 | PATCH order status (409 conflict) | No audit entry (transaction rolled back) | | ⬜ |
| TC-AUD-003 | PATCH order status (400 invalid) | No audit entry (validation failed before DB) | | ⬜ |

**Verify audit log:**
```sql
SELECT * FROM audit_log
WHERE table_name = 'orders'
ORDER BY created_at DESC
LIMIT 10;
```

---

## 4. Test Execution Log

> **Execution Note (2026-12-15 19:05 IST):** All 51 live workflow test cases (`TC-ORD-001` through `TC-ORD-048` and `TC-AUD-001` through `TC-AUD-003`) are **BLOCKED** because:
> 1. Supabase project `ppfcafe` (`emezbzkhskrrrxfpzzxk`) is `INACTIVE` (`HTTP 000`).
> 2. No `NETLIFY_URL` or local `netlify` CLI runtime is available.
> 3. No admin JWT or synthetic test order UUIDs can be provisioned while staging DB is paused.

| Test Case | Date/Time | Executed By | Result | Notes |
|-----------|-----------|-------------|--------|-------|
| TC-ORD-001 .. TC-ORD-048 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Requires active Supabase staging DB, Netlify Functions runtime, valid admin JWT, and synthetic test orders |
| TC-AUD-001 .. TC-AUD-003 | 2026-12-15 19:05 IST | Antigravity | ⛔ BLOCKED | Requires live order status mutations and SQL query access to `audit_log` |

---

## 5. Issues Found

| Issue ID | Test Case | Severity | Description | Status |
|----------|-----------|----------|-------------|--------|
| ORD-001 | TC-ORD-001..048 | Critical | `netlify-cli` `functions:serve` returned `HTTP 404` for nested paths `/.netlify/functions/admin/orders`, `order-details`, `order-status`, `dashboard` | ✅ Fixed (`admin/index.ts` + `router.ts`) |
| ORD-002 | TC-ORD-001..048, TC-AUD-001..003 | High | Staging Supabase/admin env vars (`SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TEST_ADMIN_*`) are not configured | ⛔ Open |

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