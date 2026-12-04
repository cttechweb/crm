/**
 * Lead Storage Migration Service (Deprecated Local Cache No-Op)
 *
 * All CRM lead operations read and write directly to Cloudflare D1 (/api/leads).
 * Exported symbols are preserved as safe no-ops for UI component compatibility.
 */

import type { CrmLead } from '@/types/enterprise-crm';

export const PRIMARY_STORAGE_KEY = 'cooltech_crm_leads';
export const FALLBACK_STORAGE_KEY = 'crm_leads_data';
export const SYNC_METADATA_KEY = 'cooltech_crm_leads_sync_meta';

export type LeadSyncStatus = 'synced' | 'pending' | 'failed' | 'invalid' | 'skipped_existing';

export interface LeadSyncItemResult {
  id: string;
  contactName: string;
  companyName: string;
  status: LeadSyncStatus;
  errorMessage?: string;
  verifiedAt?: string;
  sourceKey: string;
}

export interface LeadMigrationSummary {
  totalFound: number;
  synced: number;
  skippedExisting: number;
  failed: number;
  invalid: number;
  results: LeadSyncItemResult[];
}

export interface LeadSyncMetaRecord {
  status: LeadSyncStatus;
  lastAttemptAt: string;
  verifiedAt?: string;
  errorMessage?: string;
}

export type LeadSyncMetaMap = Record<string, LeadSyncMetaRecord>;

export function validateLeadRecord(lead: unknown): { valid: boolean; error?: string } {
  if (!lead || typeof lead !== 'object') {
    return { valid: false, error: 'Record is empty or not an object.' };
  }
  return { valid: true };
}

export function getLocalStorageLeads(): { leads: CrmLead[]; sourceMap: Record<string, string> } {
  return { leads: [], sourceMap: {} };
}

export function getSyncMetadata(): LeadSyncMetaMap {
  return {};
}

export async function migrateLeadsToRemote(
  _options?: { onProgress?: (p: { current: number; total: number }) => void }
): Promise<LeadMigrationSummary> {
  return {
    totalFound: 0,
    synced: 0,
    skippedExisting: 0,
    failed: 0,
    invalid: 0,
    results: [],
  };
}

export const leadStorageMigrationService = {
  getLocalStorageLeads,
  getSyncMetadata,
  migrateLeadsToRemote,
  validateLeadRecord,
};
