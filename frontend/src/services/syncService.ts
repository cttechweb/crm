/**
 * Unified Cross-Tab and Cross-User Synchronization Bus
 *
 * - Fetches lightweight version stamps from GET /api/sync/state
 * - Coordinates same-browser multi-tab instant updates via BroadcastChannel
 * - Maps backend sync domains to frontend DOM update events for standalone views
 */

import { apiClient } from '@/lib/apiClient';

export interface SyncStateResponse {
  success: boolean;
  versions: Record<string, number>;
  serverTime: string;
}

const CHANNEL_NAME = 'cooltech_crm_sync_v1';
const TAB_ID =
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `tab_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;

let sharedChannel: BroadcastChannel | null = null;

function getBroadcastChannel(): BroadcastChannel | null {
  if (typeof window === 'undefined' || typeof BroadcastChannel === 'undefined') return null;
  if (!sharedChannel) {
    try {
      sharedChannel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      return null;
    }
  }
  return sharedChannel;
}

export const DOMAIN_TO_EVENTS: Record<string, string[]> = {
  leads: ['crm_leads_updated', 'crm_activities_updated'],
  customers: ['crm_customers_updated', 'crm_contacts_updated'],
  customerGroups: ['crm_customer_groups_updated', 'crm_customers_updated'],
  opportunities: ['crm_opportunities_updated'],
  quotations: ['crm_quotations_updated', 'crm_quotation_updated'],
  orders: ['crm_sales_updated', 'crm_orders_updated'],
  invoices: ['crm_invoices_updated', 'crm_sales_updated'],
  proformas: ['crm_proformas_updated', 'crm_proforma_invoices_updated'],
  receipts: ['crm_receipts_updated'],
  deliveryNotes: ['crm_delivery_notes_updated'],
  suppliers: ['crm_suppliers_updated'],
  inventory: ['crm_stocks_updated', 'crm_refresh_inventory_now', 'crm_products_updated'],
  purchaseOrders: ['crm_purchase_orders_updated'],
  stockTransfers: ['crm_stock_transfers_updated'],
  msrf: ['crm_msrf_updated'],
  tasks: ['crm_tasks_updated', 'crm_data_updated'],
  campaigns: ['crm_campaigns_updated'],
  rbac: ['crm_rbac_updated'],
  catalog: ['crm_products_updated', 'crm_refresh_inventory_now'],
  users: ['crm_users_updated', 'crm_admins_updated', 'crm_profiles_updated'],
  notifications: ['crm_notification_updated'],
  retailerApps: ['crm_retailer_app_updated'],
  settings: ['crm_departments_updated', 'crm_settings_updated'],
};

/**
 * Emits a CRM update event on the current window and notifies sibling tabs via BroadcastChannel.
 */
export function broadcastCrmEvent(eventName: string, detail?: any): void {
  if (typeof window === 'undefined' || !eventName) return;
  try {
    window.dispatchEvent(detail !== undefined ? new CustomEvent(eventName, { detail }) : new Event(eventName));
  } catch {
    window.dispatchEvent(new Event(eventName));
  }

  const ch = getBroadcastChannel();
  if (ch) {
    try {
      ch.postMessage({ type: 'crm_event', eventName, detail, senderId: TAB_ID });
    } catch {
      // Ignore postMessage serialization issues
    }
  }
}

/**
 * Subscribes to cross-tab BroadcastChannel events emitted by other browser tabs.
 */
export function subscribeCrossTabSync(onEvent: (eventName: string, detail?: any) => void): () => void {
  const ch = getBroadcastChannel();
  if (!ch) return () => {};

  const handler = (msg: MessageEvent) => {
    const data = msg?.data;
    if (!data || data.senderId === TAB_ID) return;
    if (data.type === 'crm_event' && typeof data.eventName === 'string') {
      onEvent(data.eventName, data.detail);
    }
  };

  ch.addEventListener('message', handler);
  return () => {
    ch.removeEventListener('message', handler);
  };
}

export const syncApiService = {
  async getState(): Promise<SyncStateResponse> {
    return await apiClient.get<SyncStateResponse>('/api/sync/state', {
      timeoutMs: 10000,
    });
  },
};
