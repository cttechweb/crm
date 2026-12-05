'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { Card } from '@/components/ui/Card';
import { Button } from '@/components/ui/Button';
import { Save, CheckCircle, Loader2 } from 'lucide-react';
import { rbacApiService } from '@/services/extendedApiService';
import { authMockService } from '@/services/authMockService';
import { broadcastCrmEvent } from '@/services/syncService';
import type { PermissionRule } from '@/types/enterprise-crm';

export function RbacTab() {
  const [rules, setRules] = useState<PermissionRule[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  const loadRules = useCallback(() => {
    if (!authMockService.getCurrentUser()) {
      setRules([]);
      setLoading(false);
      return;
    }
    rbacApiService
      .getRules()
      .then((data) => setRules(data))
      .catch((err) => console.error('[RbacTab] Failed to load RBAC rules from D1:', err))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    loadRules();
    const handleSync = () => loadRules();
    window.addEventListener('crm_rbac_updated', handleSync);
    window.addEventListener('crm_auth_updated', handleSync);
    return () => {
      window.removeEventListener('crm_rbac_updated', handleSync);
      window.removeEventListener('crm_auth_updated', handleSync);
    };
  }, [loadRules]);

  const toggleRule = (
    moduleName: string,
    field: 'view' | 'create' | 'edit' | 'delete' | 'assign' | 'approve' | 'export'
  ) => {
    setRules((prev) =>
      prev.map((r) => (r.module === moduleName ? { ...r, [field]: !r[field] } : r))
    );
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      const saved = await rbacApiService.saveRules(rules);
      setRules(saved);
      broadcastCrmEvent('crm_rbac_updated');
      setSaveSuccess(true);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch (err) {
      console.error('[RbacTab] Failed to save RBAC rules to D1:', err);
      alert('Failed to save RBAC matrix to database.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border-slate-200 bg-white p-5 space-y-4">
      {saveSuccess && (
        <div className="p-3 rounded-md bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-700 flex items-center gap-2">
          <CheckCircle className="w-4 h-4" /> RBAC Matrix saved to database successfully.
        </div>
      )}

      <div>
        <h3 className="font-bold text-sm text-slate-900">Role-Based Access Control (RBAC) Matrix</h3>
        <p className="text-xs text-slate-500 mt-0.5">
          Configure module privileges for Super Admin, Admin, Manager, and Employee / Worker roles.
        </p>
      </div>

      {loading ? (
        <div className="py-8 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading RBAC Matrix from database...
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 font-bold uppercase tracking-wider text-[11px]">
              <tr>
                <th className="py-3 px-4">CRM Module</th>
                <th className="py-3 px-3 text-center">View</th>
                <th className="py-3 px-3 text-center">Create</th>
                <th className="py-3 px-3 text-center">Edit</th>
                <th className="py-3 px-3 text-center">Delete</th>
                <th className="py-3 px-3 text-center">Assign</th>
                <th className="py-3 px-3 text-center">Approve</th>
                <th className="py-3 px-3 text-center">Export</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {rules.map((rule) => (
                <tr key={rule.module} className="hover:bg-slate-50/80 transition-colors">
                  <td className="py-3 px-4 font-bold text-slate-900">{rule.module}</td>
                  {(['view', 'create', 'edit', 'delete', 'assign', 'approve', 'export'] as const).map((field) => (
                    <td key={field} className="py-3 px-3 text-center">
                      <input
                        type="checkbox"
                        checked={Boolean(rule[field])}
                        onChange={() => toggleRule(rule.module, field)}
                        className="rounded text-blue-600 cursor-pointer"
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Button
        onClick={handleSave}
        disabled={saving || loading}
        variant="primary"
        size="sm"
        icon={saving ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
      >
        {saving ? 'Saving...' : 'Save RBAC Matrix'}
      </Button>
    </Card>
  );
}
