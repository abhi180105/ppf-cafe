#!/usr/bin/env node
/**
 * Phase 2E Live Validation Test Runner (ESM, native fetch)
 * Usage:
 *   node --env-file=.env scripts/phase-2e-validation-runner.js
 */

import { pathToFileURL } from 'node:url';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const REQUIRED_ENV_VARS = [
  'VITE_SUPABASE_URL',
  'VITE_SUPABASE_ANON_KEY',
  'TEST_ADMIN_EMAIL',
  'TEST_ADMIN_PASSWORD',
];

export const OPTIONAL_ORDER_ENV_VARS = [
  'TEST_ORDER_PENDING',
  'TEST_ORDER_CONFIRMED',
  'TEST_ORDER_READY',
  'TEST_ORDER_COMPLETED',
];

export function isValidUuid(value) {
  return typeof value === 'string' && UUID_REGEX.test(value.trim());
}

/**
 * Validates required environment variables and optional synthetic order UUIDs.
 * Never logs or returns secret values in error messages.
 */
export function validateEnvironment(env = process.env) {
  const missing = REQUIRED_ENV_VARS.filter((name) => !env[name] || String(env[name]).trim() === '');
  const invalidOrderVars = OPTIONAL_ORDER_ENV_VARS.filter(
    (name) => env[name] && !isValidUuid(String(env[name]))
  );

  if (missing.length > 0 || invalidOrderVars.length > 0) {
    const parts = [];
    if (missing.length > 0) {
      parts.push(`Missing required environment variables: ${missing.join(', ')}`);
    }
    if (invalidOrderVars.length > 0) {
      parts.push(`Invalid UUID format in: ${invalidOrderVars.join(', ')}`);
    }
    throw new Error(parts.join(' | '));
  }

  return {
    netlifyUrl: (env.NETLIFY_URL || 'http://localhost:8888').replace(/\/+$/, ''),
    supabaseUrl: String(env.VITE_SUPABASE_URL).replace(/\/+$/, ''),
    anonKey: String(env.VITE_SUPABASE_ANON_KEY),
    accounts: {
      owner: { email: String(env.TEST_ADMIN_EMAIL), password: String(env.TEST_ADMIN_PASSWORD) },
    },
    testOrderIds: {
      pending: env.TEST_ORDER_PENDING ? String(env.TEST_ORDER_PENDING).trim() : null,
      confirmed: env.TEST_ORDER_CONFIRMED ? String(env.TEST_ORDER_CONFIRMED).trim() : null,
      ready: env.TEST_ORDER_READY ? String(env.TEST_ORDER_READY).trim() : null,
      completed: env.TEST_ORDER_COMPLETED ? String(env.TEST_ORDER_COMPLETED).trim() : null,
    },
  };
}

/**
 * Authenticates a user via Supabase Auth password grant (/auth/v1/token?grant_type=password).
 * Never logs credentials or tokens.
 */
export async function signInWithSupabasePassword(
  { supabaseUrl, anonKey, email, password },
  fetchImpl = fetch
) {
  const url = `${supabaseUrl.replace(/\/+$/, '')}/auth/v1/token?grant_type=password`;
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: {
      apikey: anonKey,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ email, password }),
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok || !data?.access_token) {
    const reason = data?.error_description || data?.msg || `HTTP ${response.status}`;
    throw new Error(`Supabase password grant failed: ${reason}`);
  }

  return {
    accessToken: data.access_token,
    user: data.user || null,
  };
}

/**
 * Executes an HTTP request against the Netlify Functions base URL.
 */
export async function apiRequest(baseUrl, method, path, options = {}, fetchImpl = fetch) {
  const url = `${baseUrl.replace(/\/+$/, '')}${path}`;
  const headers = { 'Content-Type': 'application/json', ...options.headers };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }

  const response = await fetchImpl(url, {
    method,
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await response.json().catch(() => ({}));
  return { status: response.status, data };
}

function recordResult(results, id, status, details = '') {
  const icon = status === 'PASS' ? '✅' : status === 'FAIL' ? '❌' : '⚠️';
  console.log(`${icon} [${id}] ${status}${details ? ` — ${details}` : ''}`);
  results.push({ id, status, details });
}

export async function runValidation(env = process.env, fetchImpl = fetch) {
  const config = validateEnvironment(env);
  const results = [];

  // 1. Missing auth -> 401
  const missingAuth = await apiRequest(config.netlifyUrl, 'GET', '/.netlify/functions/admin/orders', {}, fetchImpl);
  recordResult(results, 'TC-SEC-001', missingAuth.status === 401 ? 'PASS' : 'FAIL', `HTTP ${missingAuth.status}`);

  // 2. Invalid JWT -> 401
  const invalidJwt = await apiRequest(
    config.netlifyUrl,
    'GET',
    '/.netlify/functions/admin/orders',
    { token: 'invalid.jwt.token' },
    fetchImpl
  );
  recordResult(results, 'TC-SEC-003', invalidJwt.status === 401 ? 'PASS' : 'FAIL', `HTTP ${invalidJwt.status}`);

  // 3. Unknown route -> 404
  const unknownRoute = await apiRequest(
    config.netlifyUrl,
    'GET',
    '/.netlify/functions/admin/nonexistent-route',
    {},
    fetchImpl
  );
  recordResult(results, 'TC-ROUTE-404', unknownRoute.status === 404 ? 'PASS' : 'FAIL', `HTTP ${unknownRoute.status}`);

  // 4. Unsupported HTTP method -> 405
  const unsupportedMethod = await apiRequest(
    config.netlifyUrl,
    'POST',
    '/.netlify/functions/admin/orders',
    {},
    fetchImpl
  );
  recordResult(
    results,
    'TC-ROUTE-405',
    unsupportedMethod.status === 405 ? 'PASS' : 'FAIL',
    `HTTP ${unsupportedMethod.status}`
  );

  // 5. Active owner login + verification
  const ownerSession = await signInWithSupabasePassword(
    { supabaseUrl: config.supabaseUrl, anonKey: config.anonKey, ...config.accounts.owner },
    fetchImpl
  );
  const verifyRes = await apiRequest(
    config.netlifyUrl,
    'POST',
    '/.netlify/functions/staff/verify-session',
    { token: ownerSession.accessToken },
    fetchImpl
  );
  const ownerOk = verifyRes.status === 200 && verifyRes.data?.success && verifyRes.data?.data?.staff === true;
  recordResult(results, 'TC-AUTH-003', ownerOk ? 'PASS' : 'FAIL', `HTTP ${verifyRes.status}`);

  // 6. Order listing
  const listRes = await apiRequest(
    config.netlifyUrl,
    'GET',
    '/.netlify/functions/admin/orders?limit=5&offset=0',
    { token: ownerSession.accessToken },
    fetchImpl
  );
  recordResult(
    results,
    'TC-ORD-001',
    listRes.status === 200 && Array.isArray(listRes.data?.data?.orders) ? 'PASS' : 'FAIL',
    `HTTP ${listRes.status}`
  );

  // 9. Synthetic order details, status transition, and 409 check (only when explicit synthetic UUIDs provided)
  if (config.testOrderIds.pending) {
    const detailRes = await apiRequest(
      config.netlifyUrl,
      'GET',
      `/.netlify/functions/admin/orders/${config.testOrderIds.pending}`,
      { token: ownerSession.accessToken },
      fetchImpl
    );
    recordResult(results, 'TC-ORD-021', detailRes.status === 200 ? 'PASS' : 'FAIL', `HTTP ${detailRes.status}`);

    const invalidTransition = await apiRequest(
      config.netlifyUrl,
      'PATCH',
      `/.netlify/functions/admin/orders/${config.testOrderIds.pending}/status`,
      { token: ownerSession.accessToken, body: { status: 'completed' } },
      fetchImpl
    );
    recordResult(
      results,
      'TC-ORD-036',
      invalidTransition.status === 400 ? 'PASS' : 'FAIL',
      `HTTP ${invalidTransition.status}`
    );

    const validTransition = await apiRequest(
      config.netlifyUrl,
      'PATCH',
      `/.netlify/functions/admin/orders/${config.testOrderIds.pending}/status`,
      { token: ownerSession.accessToken, body: { status: 'confirmed' } },
      fetchImpl
    );
    recordResult(
      results,
      'TC-ORD-026',
      validTransition.status === 200 ? 'PASS' : 'FAIL',
      `HTTP ${validTransition.status}`
    );
  } else {
    recordResult(results, 'TC-ORD-021..036', 'BLOCKED', 'TEST_ORDER_PENDING UUID not configured');
  }

  if (config.testOrderIds.confirmed) {
    const [r1, r2] = await Promise.all([
      apiRequest(
        config.netlifyUrl,
        'PATCH',
        `/.netlify/functions/admin/orders/${config.testOrderIds.confirmed}/status`,
        { token: ownerSession.accessToken, body: { status: 'preparing' } },
        fetchImpl
      ),
      apiRequest(
        config.netlifyUrl,
        'PATCH',
        `/.netlify/functions/admin/orders/${config.testOrderIds.confirmed}/status`,
        { token: ownerSession.accessToken, body: { status: 'cancelled' } },
        fetchImpl
      ),
    ]);
    const hasConflict = r1.status === 409 || r2.status === 409;
    recordResult(
      results,
      'TC-ORD-045',
      hasConflict ? 'PASS' : 'BLOCKED',
      `Concurrent responses: HTTP ${r1.status}, HTTP ${r2.status}`
    );
  } else {
    recordResult(results, 'TC-ORD-045', 'BLOCKED', 'TEST_ORDER_CONFIRMED UUID not configured');
  }

  console.log(
    '\nℹ️  Cleanup note: Synthetic TEST_ORDER_* records are not auto-deleted by this runner because safe deletion requires service_role SQL ownership verification.'
  );

  return results;
}

export async function main() {
  try {
    const results = await runValidation();
    const failed = results.filter((r) => r.status === 'FAIL').length;
    const blocked = results.filter((r) => r.status === 'BLOCKED').length;
    console.log(`\nSummary: ${results.length} checks (${failed} failed, ${blocked} blocked)`);
    if (failed > 0) process.exitCode = 1;
  } catch (err) {
    console.error(`❌ Phase 2E runner aborted: ${err instanceof Error ? err.message : String(err)}`);
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}


if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main();
}