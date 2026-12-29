# PPF Cafe Admin Panel — Phase 1 Code Review

**Date:** 2026-01-11
**Branch:** feat/admin-panel (HEAD: c3991f5)
**Base Branch:** test/backend-staging-validation (c3991f5)
**Reviewer:** Security-Focused Code Review

---

## 1. Overall Verdict: APPROVED WITH CONDITIONS

The Phase 1 foundation is structurally sound and follows security best practices. However, several critical integration gaps exist between the frontend admin panel and the backend Netlify Functions that must be resolved before the admin panel is functional. Additionally, unrelated local modifications in the working directory need to be addressed.

---

## 2. Critical Security Findings

### SECURE: Authorization Uses Authoritative Source
- Location: netlify/functions/staff/verify-session.ts:23, netlify/functions/_shared/supabase.ts:39-47
- Staff verification uses is_staff_v2_safe RPC which checks the staff_users table — not JWT claims
- This aligns with DB RLS policies and the architecture audit recommendation
- isStaffLegacy (JWT-based) is correctly deprecated

### SECURE: JWT Validation on Backend
- Location: netlify/functions/staff/verify-session.ts:19-20
- getUserFromToken uses service-role Supabase client to validate JWT signature and expiry
- Returns 401 for invalid/expired tokens

### SECURE: Fail-Closed on Database Errors
- Location: netlify/functions/_shared/supabase.ts:42-45
- isStaff returns false on any database error
- No privilege escalation possible via error conditions

### SECURE: Frontend Never Trusts Local Role
- Location: src/admin/hooks/useAuth.tsx:34-72
- refreshStaffStatus() calls /staff/verify-session on every auth state change
- isStaff state derived exclusively from backend response
- No localStorage role reads

### CONDITIONAL: Token Storage Mismatch
- Location: src/admin/services/adminApi.ts:11 vs src/admin/hooks/useAuth.tsx
- adminFetch() reads localStorage.getItem(admin_token) but Supabase client stores session in its own managed storage
- The admin_token key is never set by the current auth flow
- Impact: All adminApi calls will send Authorization: Bearer undefined → 401 → redirect to login loop
- Fix Required: Either (a) store Supabase access token as admin_token on login/refresh, or (b) read token from Supabase session in adminFetch

### CONDITIONAL: Missing Backend Endpoints
- Location: src/admin/services/adminApi.ts:38-93
- Frontend defines 40+ API endpoints under /.netlify/functions/admin/*
- Only /staff/verify-session exists in Netlify Functions
- /admin/login, /admin/verify-session, /admin/dashboard, /admin/orders, etc. do not exist
- Impact: Dashboard and all admin features will fail with 404/500
- Note: This is expected for Phase 1 (placeholder), but should be documented

### CONDITIONAL: Unrelated Local Modifications
- Files: netlify/functions/_shared/security.test.ts, netlify/functions/public/place-order.ts, netlify/functions/public/submit-review.ts, supabase/migrations/004_updated_at_triggers.sql, supabase/migrations/006_rls_policies.sql, supabase/migrations/010_final_indexes.sql
- These files show local modifications not staged for commit
- Risk: Unclear if these are intentional changes or artifacts
- Action: Verify and either commit, stash, or discard before merge

---

## 3. Functional Findings

### Login Flow
- Location: src/admin/routes/Login.tsx, src/admin/hooks/useAuth.tsx:102-105
- Uses supabase.auth.signInWithPassword() correctly
- Form validation, loading states, error handling present
- Redirects to intended route after login (location.state.from)

### Session Restoration
- Location: src/admin/hooks/useAuth.tsx:74-100
- supabase.auth.getSession() on mount
- onAuthStateChange subscription for real-time updates
- Calls refreshStaffStatus() after session restored

### Auth State Changes Handled
- Location: src/admin/hooks/useAuth.tsx:87-97
- onAuthStateChange callback updates user/session/staff state
- Sign-out event clears staffUser and isStaff
- No race conditions observed (single state update per event)

### Logout Clears Session
- Location: src/admin/hooks/useAuth.tsx:107-111
- Calls supabase.auth.signOut()
- Clears staffUser and isStaff locally
- UI redirects to login via window.location.href in AdminLayout.tsx:44

### Expired Session Handling
- Location: src/admin/services/adminApi.ts:27-32
- adminFetch intercepts 401 responses
- Clears admin_token and admin_user from localStorage
- Redirects to /admin/login
- Throws error for upstream handling

### Loading States Prevent Flashing
- Location: src/admin/components/ProtectedRoute.tsx:12-18, src/admin/hooks/useAuth.tsx:32
- loading state initialized to true
- ProtectedRoute shows loading spinner while loading === true
- Content only renders after loading === false and authorization checks pass

### Dashboard Honest Empty State
- Location: src/admin/routes/Dashboard.tsx:49-67, 161-165
- Shows loading spinner while fetching
- Shows error state with retry button on failure
- Shows No recent orders. Orders will appear here once customers place them. when recentOrders is empty
- KPI cards default to 0 / 0.00 via nullish coalescing (??)
- No fabricated metrics

### Dashboard Will Error Initially
- Location: src/admin/routes/Dashboard.tsx:33
- Calls adminApi.getDashboardStats() /.netlify/functions/admin/dashboard
- Endpoint does not exist → will show error state
- This is acceptable for Phase 1 (placeholder), but should be noted

### Potential Race Condition in refreshStaffStatus
- Location: src/admin/hooks/useAuth.tsx:34-72
- refreshStaffStatus depends on [user] but is called from useEffect with [refreshStaffStatus]
- If user changes rapidly, multiple concurrent calls possible
- Mitigation: Consider adding abort controller or request deduplication

---

## 4. UI and Responsive Findings

### Responsive Admin Layout
- Location: src/admin/components/AdminLayout.tsx, AdminLayout.css
- Sidebar collapses to overlay on < 1024px
- Mobile menu toggle button appears
- Content area adjusts padding
- Dark mode toggle persists in localStorage

### Accessibility
- ARIA labels on navigation, buttons, form inputs
- Focus-visible outlines
- Semantic HTML (main, nav, header, aside)
- Role attributes on key elements

### Design Consistency
- CSS variables scoped to .admin-panel class
- No pollution of customer-facing theme
- Consistent spacing, radius, shadow tokens
- Lucide icons used consistently

### Inline Styles in ProtectedRoute
- Location: src/admin/components/ProtectedRoute.tsx:14-16, 26-33
- Uses inline styles for loading/access denied states
- Should use CSS classes for consistency and theming

---

## 5. Regression Findings

### Customer-Facing / Route Preserved
- Location: src/App.jsx:24-26
- Home component rendered at / with all props
- Navbar, BowlSidebar, SEO, CafeProvider all intact
- No changes to Home.jsx, Navbar.jsx, BowlSidebar.jsx, CafeContext.jsx

### Checkout Workflow Unchanged
- No modifications to CustomerForm.jsx, ScheduleSelector.jsx, OrderTypeTabs.jsx
- BowlContext and BowlSidebar untouched

### Google Sheets Integration Unchanged
- src/services/sheetAPI.js not modified
- CafeContext still uses sheetAPI for menu, combos, promos, reviews, status

### Existing Netlify Functions Unchanged (Except Unrelated Mods)
- Core functions (place-order, submit-review, create-bill, get-orders, staff/verify-session) not modified by admin panel code
- However: place-order.ts and submit-review.ts show local modifications

### Existing Migrations Unchanged (Except Unrelated Mods)
- No new migrations created
- However: Migration files 004, 006, 010 show local modifications

### React Router Added to Main App
- Location: src/App.jsx:3, 20-27
- Added BrowserRouter, Routes, Route
- Wraps CafeProvider — correct hierarchy
- Customer routes (/) and admin routes (/admin/*) properly separated
- Risk: Low — React Router v6 is stable, but verify no routing conflicts in customer SPA

---

## 6. Missing Tests

The following critical test scenarios are not covered by existing tests:

| Test Scenario | Priority | Notes |
|---------------|----------|-------|
| Non-staff user login → 403 from verify-session | Critical | Verify isStaff=false path |
| Inactive staff (is_active=false) → 403 | Critical | Verify staff_users.is_active check |
| Expired JWT → 401 from verify-session | Critical | Token expiry handling |
| Backend authorization failure (DB error) → fail closed | Critical | isStaff RPC error path |
| Session restoration after page refresh | High | getSession + onAuthStateChange |
| Direct access to /admin/dashboard without login | High | ProtectedRoute redirect |
| Direct access to /admin/orders without staff | High | ProtectedRoute 403 |
| Login with invalid credentials → error UI | Medium | Login.tsx error display |
| Login with valid credentials → redirect to intended route | Medium | location.state.from |
| Logout clears session and redirects | Medium | signOut + UI redirect |
| 401 from API → auto logout + redirect | Medium | adminFetch interceptor |
| Dark mode persistence across reloads | Low | localStorage + document.documentElement |
| Mobile sidebar toggle | Low | sidebarOpen state |

Recommendation: Add integration tests for admin auth flow using Vitest + React Testing Library + MSW (Mock Service Worker) to mock Netlify Functions.

---

## 7. Recommended Fixes (Prioritized by Severity)

### CRITICAL — Must Fix Before Admin Panel Functional

1. Fix token storage mismatch in adminFetch
   - File: src/admin/services/adminApi.ts:11
   - Fix: Read access token from Supabase session:
   const { data: { session } } = await supabase.auth.getSession();
   const token = session?.access_token;
   - Or store token as admin_token in signIn/onAuthStateChange

2. Implement /admin/login Netlify Function
   - File: netlify/functions/admin/login.ts (new)
   - Accept email/password, call Supabase Auth, return session
   - Or use Supabase Auth directly from frontend (current approach works if token issue fixed)

3. Implement /admin/verify-session Netlify Function
   - File: netlify/functions/admin/verify-session.ts (new)
   - Can reuse staff/verify-session logic
   - Required by adminApi.verifySession()

### HIGH — Fix Before Phase 2

4. Resolve Unrelated Local Modifications
   - Files: netlify/functions/_shared/security.test.ts, netlify/functions/public/place-order.ts, netlify/functions/public/submit-review.ts, supabase/migrations/004/006/010
   - Action: git diff each, determine intent, commit or discard

5. Add AbortController to refreshStaffStatus
   - File: src/admin/hooks/useAuth.tsx:34-72
   - Prevent race conditions on rapid auth state changes

6. Move Inline Styles to CSS Module
   - File: src/admin/components/ProtectedRoute.tsx
   - Create ProtectedRoute.css with .loading, .access-denied classes

### MEDIUM — Improve Quality

7. Add Error Boundary for Admin Panel
   - Wrap AdminApp or AdminLayout in error boundary
   - Prevent white screen on component crashes

8. Type-Safe API Response Handling
   - File: src/admin/services/adminApi.ts
   - Define ApiResponse<T> interface
   - Validate response shape before returning data

9. Add Unit Tests for Auth Hook
   - Test useAuth with mocked Supabase client
   - Cover login, logout, session restore, staff verification

### LOW — Polish

10. Add Loading Skeletons to Dashboard
    - Replace spinner with content-aware skeleton loaders

11. Document Missing Netlify Functions
    - Create docs/admin-api-endpoints.md listing all 40+ endpoints
    - Track implementation status per phase

---

## 8. Architecture Audit Alignment Check

| Audit Requirement | Status | Notes |
|-------------------|--------|-------|
| Supabase Auth email/password login | PASS | signInWithPassword used |
| Logout functionality | PASS | signOut clears state |
| Session persistence/restoration | PASS | persistSession: true + onAuthStateChange |
| Expired session handling | PASS | 401 interceptor in adminFetch |
| Protected admin routes | PASS | ProtectedRoute component |
| Redirect unauthenticated to login | PASS | Navigate to /admin/login |
| Don't trust frontend role info | PASS | Backend verify-session authoritative |
| Use existing verify-session function | PASS | Called at useAuth.tsx:47 |
| No service-role key in browser | PASS | Frontend uses anon key only |
| All privileged ops via Netlify Functions | PASS | adminApi routes to /.netlify/functions/admin/* |
| Handle 401/403/5xx correctly | PASS | 401 interceptor, 403 UI in ProtectedRoute |
| Don't weaken RLS | PASS | No RLS changes |
| No second auth system | PASS | Reuses Supabase Auth + staff_users |
| Responsive sidebar/header/content | PASS | AdminLayout with mobile breakpoint |
| Mobile-friendly navigation | PASS | Overlay sidebar on <1024px |
| Dashboard KPIs from real API | PARTIAL | Endpoint not implemented yet |
| Honest empty/unavailable states | PASS | Dashboard shows empty state text |
| No fabricated metrics | PASS | Defaults to 0/0.00 |

---

## 9. Conclusion

The Phase 1 implementation provides a solid, security-first foundation for the admin panel. The authentication and authorization architecture correctly follows the audit recommendations: Supabase Auth for authentication, staff_users table via is_staff_v2_safe RPC for authorization, service-role key confined to Netlify Functions, and no frontend-trusted role state.

However, the admin panel is not yet functional due to:
1. Token storage mismatch — adminFetch cannot find the auth token
2. Missing backend endpoints — All /admin/* Netlify Functions need implementation
3. Unrelated working directory changes — Need cleanup before merge

Recommendation: Address the CRITICAL fixes (1-3), resolve the unrelated modifications, then proceed to Phase 2 (Orders management) with the backend endpoint implementation.

Approval: APPROVED WITH CONDITIONS — Conditions are the CRITICAL fixes above.
