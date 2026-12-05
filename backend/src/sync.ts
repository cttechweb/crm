/**
 * Lightweight Cross-User Synchronization Version Registry for cool-tech-crm-api
 *
 * Stores monotonic integer counters per CRM domain in the existing `system_settings` table
 * (`category = 'sync_version'`) so clients can detect any remote mutation across all users
 * with a single tiny GET /api/sync/state call and refetch only modified datasets.
 */

import { Hono } from 'hono';
import type { Env, AppVariables } from './types.ts';
import { authMiddleware } from './auth.ts';

export type SyncDomain =
  | 'leads'
  | 'customers'
  | 'opportunities'
  | 'quotations'
  | 'orders'
  | 'invoices'
  | 'proformas'
  | 'receipts'
  | 'deliveryNotes'
  | 'suppliers'
  | 'inventory'
  | 'purchaseOrders'
  | 'stockTransfers'
  | 'msrf'
  | 'tasks'
  | 'campaigns'
  | 'customerGroups'
  | 'rbac'
  | 'catalog'
  | 'users'
  | 'notifications'
  | 'retailerApps'
  | 'settings';

const SYNC_KEY_PREFIX = 'crm_sync_v_';

function uniqueDomains(domains: SyncDomain[]): SyncDomain[] {
  return Array.from(new Set(domains));
}

/**
 * Resolves all CRM sync domains affected by a successful 2xx mutating API request.
 */
export function resolveSyncDomainsForPath(path: string): SyncDomain[] {
  const clean = path.toLowerCase();
  if (clean.startsWith('/api/chat') || clean.startsWith('/api/sync') || clean.startsWith('/api/auth')) {
    return [];
  }
  if (clean.startsWith('/api/leads')) {
    return ['leads', 'customers', 'opportunities', 'notifications'];
  }
  if (clean.startsWith('/api/customers')) {
    return ['customers'];
  }
  if (clean.startsWith('/api/customer-groups')) {
    return ['customerGroups', 'customers'];
  }
  if (clean.startsWith('/api/opportunities')) {
    return ['opportunities', 'leads'];
  }
  if (clean.startsWith('/api/quotations')) {
    return ['quotations', 'opportunities', 'notifications'];
  }
  if (clean.startsWith('/api/orders') || clean.startsWith('/api/sales-orders')) {
    return ['orders', 'quotations', 'customers', 'notifications'];
  }
  if (clean.startsWith('/api/invoices')) {
    return ['invoices', 'orders'];
  }
  if (clean.startsWith('/api/proformas')) {
    return ['proformas', 'quotations'];
  }
  if (clean.startsWith('/api/receipts')) {
    return ['receipts', 'invoices'];
  }
  if (clean.startsWith('/api/delivery-notes')) {
    return ['deliveryNotes', 'orders'];
  }
  if (clean.startsWith('/api/suppliers')) {
    return ['suppliers'];
  }
  if (clean.startsWith('/api/inventory') || clean.startsWith('/api/stock-in')) {
    return ['inventory', 'catalog', 'msrf'];
  }
  if (clean.startsWith('/api/stock-transfers')) {
    return ['stockTransfers', 'inventory'];
  }
  if (
    clean.startsWith('/api/purchase-orders') ||
    clean.startsWith('/api/supplier-invoices') ||
    clean.startsWith('/api/purchase-invoices') ||
    clean.startsWith('/api/supplier-payments') ||
    clean.startsWith('/api/purchase-payments')
  ) {
    return ['purchaseOrders', 'msrf', 'suppliers', 'inventory', 'notifications'];
  }
  if (clean.startsWith('/api/msrf')) {
    return ['msrf', 'purchaseOrders', 'inventory', 'notifications'];
  }
  if (clean.startsWith('/api/purchase-quotes') || clean.startsWith('/api/delegations')) {
    return ['msrf', 'purchaseOrders', 'notifications'];
  }
  if (clean.startsWith('/api/tasks') || clean.startsWith('/api/worker')) {
    return ['tasks', 'notifications'];
  }
  if (clean.startsWith('/api/users')) {
    return ['users'];
  }
  if (clean.startsWith('/api/campaigns')) {
    return ['campaigns'];
  }
  if (clean.startsWith('/api/rbac')) {
    return ['rbac'];
  }
  if (clean.startsWith('/api/crm-catalog')) {
    return ['catalog', 'inventory'];
  }
  if (clean.startsWith('/api/retailer-applications')) {
    return ['retailerApps', 'customers', 'notifications'];
  }
  if (clean.startsWith('/api/notifications')) {
    return ['notifications'];
  }
  if (
    clean.startsWith('/api/settings') ||
    clean.startsWith('/api/targets') ||
    clean.startsWith('/api/opportunity-stages') ||
    clean.startsWith('/api/opportunity-lost-reasons') ||
    clean.startsWith('/api/app-configs')
  ) {
    return ['settings', 'users'];
  }
  if (clean.startsWith('/api/v1/events') || clean.startsWith('/api/events')) {
    return ['retailerApps', 'quotations', 'customers', 'notifications'];
  }
  return [];
}

/**
 * Atomically increments domain sync counters in D1. Safe no-op on error so isolated tests remain unaffected.
 */
export async function bumpSyncDomains(db: D1Database, domains: SyncDomain[]): Promise<void> {
  const unique = uniqueDomains(domains);
  if (unique.length === 0) return;
  const now = new Date().toISOString();

  for (const domain of unique) {
    try {
      const key = `${SYNC_KEY_PREFIX}${domain}`;
      await db
        .prepare(
          `INSERT INTO system_settings (key, value, category, updated_by, updated_by_id, created_at, updated_at)
           VALUES (?, '1', 'sync_version', 'system', 'system', ?, ?)
           ON CONFLICT(key) DO UPDATE SET
             value = CAST(COALESCE(NULLIF(value, ''), '0') AS INTEGER) + 1,
             updated_at = excluded.updated_at`
        )
        .bind(key, now, now)
        .run();
    } catch {
      // Non-blocking: isolated DB fixtures without system_settings skip version bump
    }
  }
}

export async function bumpSyncDomainsForPath(db: D1Database, path: string): Promise<void> {
  const domains = resolveSyncDomainsForPath(path);
  if (domains.length > 0) {
    await bumpSyncDomains(db, domains);
  }
}

export const syncApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();
syncApp.use('*', authMiddleware);

syncApp.get('/state', async (c) => {
  const versions: Record<string, number> = {};
  try {
    const res = await c.env.DB.prepare(
      "SELECT key, value FROM system_settings WHERE category = 'sync_version'"
    ).all<{ key: string; value: string }>();

    for (const row of res.results || []) {
      if (row.key && row.key.startsWith(SYNC_KEY_PREFIX)) {
        const domain = row.key.slice(SYNC_KEY_PREFIX.length);
        versions[domain] = Number(row.value) || 0;
      }
    }
  } catch {
    // Non-blocking fallback
  }

  return c.json({
    success: true,
    versions,
    serverTime: new Date().toISOString(),
  });
});
