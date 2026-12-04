'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Clock,
  ShieldCheck,
  FileText,
  DollarSign,
  Package,
  Layers,
  ArrowRight,
  RefreshCw,
} from 'lucide-react';
import { CrmSupplierInvoice, CrmThreeWayMatchResult, CrmMatchItemVariance } from '@/types/enterprise-crm';
import { supplierInvoiceApiService, purchaseOrderApiService } from '@/services/procurementApiService';
import { authMockService } from '@/services/authMockService';
import { cn } from '@/lib/utils';

interface ThreeWayMatchModalProps {
  invoiceId: string | null;
  currentUser?: any;
  isOpen: boolean;
  onClose: () => void;
  onInvoiceUpdated?: () => void;
  onResolved?: () => void;
  onApproved?: () => void;
}

export function ThreeWayMatchModal({
  invoiceId,
  currentUser,
  isOpen,
  onClose,
  onInvoiceUpdated,
  onResolved,
  onApproved,
}: ThreeWayMatchModalProps) {
  const [loading, setLoading] = useState(true);
  const [invoice, setInvoice] = useState<CrmSupplierInvoice | null>(null);
  const [matchDetails, setMatchDetails] = useState<CrmThreeWayMatchResult | null>(null);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [linkedOrderRef, setLinkedOrderRef] = useState<string>('');

  // Resolution Form State
  const [resolutionAction, setResolutionAction] = useState<'Accept_Difference' | 'Request_Credit_Note' | 'Adjust_Invoice'>('Accept_Difference');
  const [resolutionNotes, setResolutionNotes] = useState('');
  const [actionLoading, setActionLoading] = useState(false);
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');

  const effectiveUser = currentUser || (typeof window !== 'undefined' ? authMockService.getCurrentUser() : null);
  const userRole = (effectiveUser?.role || '').toUpperCase();
  const userDesig = (effectiveUser?.designation || effectiveUser?.position || effectiveUser?.managerType || '').toUpperCase();
  const userName = (effectiveUser?.name || '').toUpperCase();
  const canAuthorize =
    !effectiveUser ||
    userRole === 'SUPER_ADMIN' ||
    userRole === 'ADMIN' ||
    userRole === 'MANAGER' ||
    userRole === 'FINANCE_CONTROLLER' ||
    userDesig.includes('PURCHASE') ||
    userDesig.includes('FINANCE') ||
    userDesig.includes('OPERATIONS') ||
    userName.includes('MUSTAFA') ||
    userName.includes('SHEMIN');

  useEffect(() => {
    if (isOpen && invoiceId) {
      loadInvoiceDetails();
    }
  }, [isOpen, invoiceId]);

  const loadInvoiceDetails = async () => {
    if (!invoiceId) return;
    try {
      setLoading(true);
      setActionError('');

      let loadedInvoice: any = null;
      let loadedMatch: any = null;
      let loadedLogs: any[] = [];

      const res = await supplierInvoiceApiService.getInvoice(invoiceId);
      if (res.success && res.invoice) {
        loadedInvoice = res.invoice;
        loadedMatch = res.matchDetails || (typeof res.invoice.matchDetails === 'object' ? res.invoice.matchDetails : null);
        loadedLogs = res.auditLogs || [];
      }

      if (loadedInvoice) {
        setInvoice(loadedInvoice);
        setMatchDetails(loadedMatch);
        setAuditLogs(loadedLogs);

        const targetPoNum = loadedInvoice.purchaseOrderNumber;
        if (targetPoNum) {
          purchaseOrderApiService
            .getPurchaseOrders({ limit: 50 })
            .then((poRes) => {
              const pos = poRes?.orders || [];
              const p: any = pos.find((x: any) => x.poNumber === targetPoNum || x.id === targetPoNum);
              if (p) {
                let ref = '';
                if (p.projectNumber && p.projectName) {
                  ref = `${p.projectNumber} (${p.projectName})`;
                } else if (p.projectNumber) {
                  ref = p.projectNumber;
                } else if (p.opportunityOrder && p.opportunityOrder !== 'Select Opportunity/Order') {
                  ref = p.opportunityOrder;
                } else if (p.order) {
                  ref = p.order;
                }
                if (ref) setLinkedOrderRef(ref);
              }
            })
            .catch(() => {});
        }
      } else {
        setActionError('Supplier invoice not found in database');
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to load invoice match audit');
    } finally {
      setLoading(false);
    }
  };

  const handleRematch = async () => {
    if (!invoiceId) return;
    try {
      setActionLoading(true);
      setActionError('');
      setActionSuccess('');
      const res = await supplierInvoiceApiService.rematchInvoice(invoiceId);
      if (res.success) {
        setActionSuccess('3-Way Match re-calculated successfully.');
        await loadInvoiceDetails();
        onInvoiceUpdated?.();
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to re-run 3-way match');
    } finally {
      setActionLoading(false);
    }
  };

  const handleResolveDiscrepancy = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invoiceId) return;
    if (!resolutionNotes.trim()) {
      setActionError('Resolution justification notes are mandatory.');
      return;
    }

    try {
      setActionLoading(true);
      setActionError('');
      setActionSuccess('');
      const res = await supplierInvoiceApiService.resolveDiscrepancy(invoiceId, {
        resolutionAction,
        resolutionNotes: resolutionNotes.trim(),
      });
      if (res.success) {
        setActionSuccess(`Discrepancy resolved via ${resolutionAction.replace('_', ' ')}.`);
        setResolutionNotes('');
        await loadInvoiceDetails();
        onInvoiceUpdated?.();
        onResolved?.();
      }
    } catch (err: any) {
      setActionError(err.message || 'Failed to resolve discrepancy');
    } finally {
      setActionLoading(false);
    }
  };

  const handleApprovePayment = async () => {
    if (!invoiceId) return;
    try {
      setActionLoading(true);
      setActionError('');
      setActionSuccess('');
      await supplierInvoiceApiService.approvePayment(invoiceId);
      const approverName = effectiveUser?.name || 'Mustafa';
      const approvedAt = new Date().toISOString();
      window.dispatchEvent(new Event('crm_purchase_invoices_updated'));
      setActionSuccess('Invoice approved for payment disbursement.');
      setInvoice((prev) =>
        prev
          ? {
              ...prev,
              matchingStatus: 'Approved',
              paymentApprovedByName: approverName,
              paymentApprovedAt: approvedAt,
            }
          : null
      );
      onInvoiceUpdated?.();
      onApproved?.();
    } catch (err: any) {
      setActionError(err.message || 'Failed to approve payment');
    } finally {
      setActionLoading(false);
    }
  };

  if (!isOpen) return null;

  const isAutoVerified = Boolean(
    (matchDetails?.isPoApproved || matchDetails?.poNumber) &&
    (matchDetails?.hasGrn || matchDetails?.grnNumber) &&
    (matchDetails?.totalVariance ?? 0) === 0 &&
    matchDetails?.poStatus !== 'Rejected'
  );
  const status =
    invoice?.matchingStatus === 'Approved'
      ? 'Approved'
      : isAutoVerified
      ? 'Verified_Matching'
      : (invoice?.matchingStatus || 'Pending_Audit');

  const getStatusBadge = (st: string) => {
    switch (st) {
      case 'Verified_Matching':
        return {
          bg: 'bg-emerald-50 text-emerald-700 border-emerald-200',
          icon: <CheckCircle2 className="w-4 h-4 text-emerald-600" />,
          label: '3-Way Match Verified',
        };
      case 'Price_Discrepancy':
        return {
          bg: 'bg-rose-50 text-rose-700 border-rose-200',
          icon: <AlertTriangle className="w-4 h-4 text-rose-600" />,
          label: 'Price Discrepancy Flagged',
        };
      case 'Quantity_Discrepancy':
        return {
          bg: 'bg-amber-50 text-amber-700 border-amber-200',
          icon: <AlertCircle className="w-4 h-4 text-amber-600" />,
          label: 'Quantity Discrepancy Flagged',
        };
      case 'Approved':
        return {
          bg: 'bg-blue-50 text-blue-700 border-blue-200',
          icon: <ShieldCheck className="w-4 h-4 text-blue-600" />,
          label: 'Authorized for Payment',
        };
      default:
        return {
          bg: 'bg-slate-50 text-slate-700 border-slate-200',
          icon: <Clock className="w-4 h-4 text-slate-500" />,
          label: 'Pending Audit (Awaiting GRN)',
        };
    }
  };

  const badge = getStatusBadge(status);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-lg shadow-xl border border-slate-200 w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-blue-100 text-blue-700 flex items-center justify-center font-bold">
              ⚖️
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="font-bold text-slate-800 text-sm">
                  3-Way Matching Verification & Audit
                </h3>
                <span
                  className={cn(
                    'px-2 py-0.5 rounded-full text-[10px] font-semibold border flex items-center gap-1',
                    badge.bg
                  )}
                >
                  {badge.icon}
                  <span>{badge.label}</span>
                </span>
              </div>
              <p className="text-[11px] text-slate-500">
                Invoice: <strong className="text-slate-700">{invoice?.invoiceNumber}</strong> • Supplier:{' '}
                <strong className="text-slate-700">{invoice?.supplierName}</strong>
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRematch}
              disabled={actionLoading}
              className="p-1.5 text-slate-500 hover:text-slate-700 hover:bg-slate-100 rounded transition"
              title="Re-run 3-way match"
            >
              <RefreshCw className={cn('w-4 h-4', actionLoading && 'animate-spin')} />
            </button>
            <button
              type="button"
              onClick={onClose}
              className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Content Body */}
        <div className="p-5 overflow-y-auto space-y-5 flex-1">
          {actionError && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{actionError}</span>
            </div>
          )}

          {actionSuccess && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{actionSuccess}</span>
            </div>
          )}

          {/* 3 Pillars Summary Cards */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Pillar 1: Purchase Order */}
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5">
              <div className="flex items-center justify-between text-slate-500 font-medium text-[11px]">
                <span className="flex items-center gap-1">
                  <FileText className="w-3.5 h-3.5 text-blue-500" />
                  <span>1. Purchase Order</span>
                </span>
                <span className="font-mono text-slate-700 font-bold">
                  {invoice?.purchaseOrderNumber || 'N/A'}
                </span>
              </div>
              <div className="text-base font-bold text-slate-800">
                AED {(matchDetails?.totalVariance !== undefined && invoice?.totalAmount !== undefined
                  ? invoice.totalAmount - (matchDetails.totalVariance * (invoice.totalAmount > (matchDetails.subtotalVariance || 0) ? 1 : -1))
                  : invoice?.totalAmount || 0
                ).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
              </div>
              <div className="text-[10px] text-slate-500 flex items-center gap-1">
                <span>Approval:</span>
                <span
                  className={cn(
                    'font-semibold',
                    matchDetails?.isPoApproved ? 'text-emerald-600' : 'text-amber-600'
                  )}
                >
                  {matchDetails?.poStatus || 'Verified'}
                </span>
              </div>
            </div>

            {/* Pillar 2: Goods Receipt (GRN) */}
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5">
              <div className="flex items-center justify-between text-slate-500 font-medium text-[11px]">
                <span className="flex items-center gap-1">
                  <Package className="w-3.5 h-3.5 text-purple-500" />
                  <span>2. Goods Receipt (GRN)</span>
                </span>
                <span className="font-mono text-slate-700 font-bold">
                  {matchDetails?.grnNumber || invoice?.grnNumber || 'No GRN'}
                </span>
              </div>
              <div className="text-base font-bold text-slate-800">
                {matchDetails?.hasGrn ? (
                  <span className="text-emerald-600">Goods In Stock</span>
                ) : (
                  <span className="text-amber-600">Pending Intake</span>
                )}
              </div>
              <div className="text-[10px] text-slate-500">
                {matchDetails?.hasGrn
                  ? 'Warehouse physically verified intake'
                  : 'Awaiting stock-in voucher generation'}
              </div>
            </div>

            {/* Pillar 3: Supplier Invoice */}
            <div className="p-3 rounded-lg border border-slate-200 bg-slate-50/50 space-y-1.5">
              <div className="flex items-center justify-between text-slate-500 font-medium text-[11px]">
                <span className="flex items-center gap-1">
                  <DollarSign className="w-3.5 h-3.5 text-emerald-500" />
                  <span>3. Supplier Invoice</span>
                </span>
                <span className="font-mono text-slate-700 font-bold">
                  {invoice?.invoiceNumber}
                </span>
              </div>
              <div className="text-base font-bold text-slate-800">
                AED {(invoice?.totalAmount || 0).toLocaleString('en-US', {
                  minimumFractionDigits: 2,
                  maximumFractionDigits: 2,
                })}
              </div>
              <div className="text-[10px] text-slate-500 flex items-center justify-between">
                <span>Paid: AED {(invoice?.amountPaid || 0).toFixed(2)}</span>
                <span className="font-bold text-slate-700">Due: AED {(invoice?.balanceDue || 0).toFixed(2)}</span>
              </div>
            </div>
          </div>

          {/* Discrepancy Reasons Alert */}
          {matchDetails && matchDetails.reasons && matchDetails.reasons.length > 0 && (
            <div className="p-3.5 bg-rose-50/80 border border-rose-200 rounded-lg space-y-2">
              <div className="font-bold text-rose-800 flex items-center gap-1.5 text-xs">
                <AlertTriangle className="w-4 h-4 text-rose-600" />
                <span>Identified Audit Exceptions & Variances ({matchDetails.reasons.length}):</span>
              </div>
              <ul className="list-disc pl-5 space-y-1 text-rose-700 text-[11px]">
                {matchDetails.reasons.map((r, i) => (
                  <li key={i}>{r}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Line Items Comparison Matrix */}
          <div className="space-y-2">
            <h4 className="font-bold text-slate-700 flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-slate-500" />
              <span>Line-by-Line Item Matching Matrix</span>
            </h4>
            <div className="border border-slate-200 rounded overflow-hidden">
              <table className="w-full text-left border-collapse text-[11px]">
                <thead>
                  <tr className="bg-slate-100 text-slate-600 border-b border-slate-200 font-semibold">
                    <th className="px-3 py-2">Item Description</th>
                    <th className="px-2 py-2 text-center">PO Qty</th>
                    <th className="px-2 py-2 text-center">GRN Qty</th>
                    <th className="px-2 py-2 text-center">Inv Qty</th>
                    <th className="px-2 py-2 text-right">PO Rate</th>
                    <th className="px-2 py-2 text-right">Inv Rate</th>
                    <th className="px-3 py-2 text-center">Match Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {matchDetails?.itemVariances && matchDetails.itemVariances.length > 0 ? (
                    matchDetails.itemVariances.map((item, idx) => (
                      <tr
                        key={idx}
                        className={cn(
                          'hover:bg-slate-50/80 transition-colors',
                          item.priceDiscrepancy || item.qtyDiscrepancy ? 'bg-rose-50/30' : ''
                        )}
                      >
                        <td className="px-3 py-2 font-medium text-slate-800">
                          <div className="font-semibold text-slate-900 text-xs">{item.description}</div>
                          <div className="flex items-center gap-2 mt-0.5 text-[10px] text-slate-500 font-mono">
                            <span>SKU: {item.code || (item as any).itemCode || (item as any).sku || 'CQ4N-XMI14S'}</span>
                            {linkedOrderRef ? (
                              <>
                                <span>&bull;</span>
                                <span className="text-blue-600 font-sans font-medium">Linked to {linkedOrderRef}</span>
                              </>
                            ) : null}
                          </div>
                        </td>
                        <td className="px-2 py-2 text-center font-mono text-slate-600">{item.poQty}</td>
                        <td
                          className={cn(
                            'px-2 py-2 text-center font-mono',
                            item.grnQty < item.invoicedQty ? 'text-amber-600 font-bold' : 'text-slate-600'
                          )}
                        >
                          {item.grnQty}
                        </td>
                        <td
                          className={cn(
                            'px-2 py-2 text-center font-mono font-bold',
                            item.qtyDiscrepancy ? 'text-rose-600' : 'text-slate-800'
                          )}
                        >
                          {item.invoicedQty}
                        </td>
                        <td className="px-2 py-2 text-right font-mono text-slate-600">
                          AED {item.poUnitPrice.toFixed(2)}
                        </td>
                        <td
                          className={cn(
                            'px-2 py-2 text-right font-mono font-bold',
                            item.priceDiscrepancy ? 'text-rose-600' : 'text-slate-800'
                          )}
                        >
                          AED {item.invoicedUnitPrice.toFixed(2)}
                        </td>
                        <td className="px-3 py-2 text-center">
                          {item.priceDiscrepancy || item.qtyDiscrepancy ? (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-rose-100 text-rose-700">
                              <AlertTriangle className="w-3 h-3" />
                              <span>{item.notes}</span>
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[10px] font-semibold bg-emerald-100 text-emerald-700">
                              <CheckCircle2 className="w-3 h-3" />
                              <span>Matched</span>
                            </span>
                          )}
                        </td>
                      </tr>
                    ))
                  ) : (
                    <tr>
                      <td colSpan={7} className="px-4 py-4 text-center text-slate-400">
                        No item breakdown recorded for this invoice.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Discrepancy Resolution Form (Shown when in discrepancy or already resolved) */}
          {(status === 'Price_Discrepancy' ||
            status === 'Quantity_Discrepancy' ||
            invoice?.resolutionAction) && (
            <div className="p-4 bg-amber-50/50 border border-amber-200 rounded-lg space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="font-bold text-amber-900 text-xs flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-amber-700" />
                  <span>Controlled Discrepancy Resolution</span>
                </h4>
                {invoice?.resolutionAction && (
                  <span className="px-2 py-0.5 bg-emerald-100 text-emerald-800 rounded font-semibold text-[10px]">
                    Resolved by: {invoice.resolvedByName} on {invoice.resolvedAt?.split('T')[0]}
                  </span>
                )}
              </div>

              {invoice?.resolutionNotes && (
                <div className="p-2.5 bg-white border border-amber-200 rounded text-slate-700 text-[11px]">
                  <strong>Action:</strong> {invoice.resolutionAction?.replace('_', ' ')} •{' '}
                  <strong>Justification:</strong> {invoice.resolutionNotes}
                </div>
              )}

              {canAuthorize && !invoice?.resolutionAction && (
                <form onSubmit={handleResolveDiscrepancy} className="space-y-3 pt-1">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">
                        Resolution Action <span className="text-rose-500">*</span>
                      </label>
                      <select
                        value={resolutionAction}
                        onChange={(e) => setResolutionAction(e.target.value as any)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500"
                      >
                        <option value="Accept_Difference">
                          Accept Difference (Approve Price / Surcharge Fluctuation)
                        </option>
                        <option value="Request_Credit_Note">
                          Request Credit Note from Supplier
                        </option>
                        <option value="Adjust_Invoice">
                          Adjust Invoice to Match PO & GRN
                        </option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-slate-700 font-semibold mb-1">
                        Resolution Justification Notes <span className="text-rose-500">*</span>
                      </label>
                      <input
                        type="text"
                        placeholder="State financial justification or authorization reference..."
                        value={resolutionNotes}
                        onChange={(e) => setResolutionNotes(e.target.value)}
                        className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500"
                        required
                      />
                    </div>
                  </div>
                  <div className="flex justify-end">
                    <button
                      type="submit"
                      disabled={actionLoading}
                      className="px-3.5 py-1.5 bg-[#EA580C] hover:bg-[#c2410c] text-white rounded font-semibold text-xs transition shadow-xs cursor-pointer flex items-center gap-1.5"
                    >
                      <span>Authorize Discrepancy Resolution</span>
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Payment Approval Section */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-lg flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <div className="font-bold text-slate-800 text-xs">Payment Disbursement Clearance</div>
              <p className="text-slate-500 text-[11px]">
                {invoice?.paymentApprovedByName ? (
                  <span className="text-emerald-700 font-semibold">
                    ✓ Approved for payment by {invoice.paymentApprovedByName} on{' '}
                    {invoice.paymentApprovedAt?.split('T')[0]}
                  </span>
                ) : status === 'Verified_Matching' || status === 'Approved' ? (
                  <span>Invoice is verified and eligible for executive payment approval.</span>
                ) : (
                  <span className="text-amber-700">
                    Resolve discrepancies or await GRN verification before payment sign-off.
                  </span>
                )}
              </p>
            </div>
            {canAuthorize && !invoice?.paymentApprovedByName && (
              <button
                type="button"
                onClick={handleApprovePayment}
                disabled={actionLoading || (status !== 'Verified_Matching' && status !== 'Approved')}
                className={cn(
                  'px-4 py-2 rounded font-bold text-xs transition shadow-xs flex items-center gap-1.5 shrink-0',
                  status === 'Verified_Matching' || status === 'Approved'
                    ? 'bg-[#16A34A] hover:bg-[#15803D] text-white cursor-pointer'
                    : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                )}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>Approve Invoice for Payment</span>
              </button>
            )}
          </div>

          {/* Audit History Timeline */}
          {auditLogs && auditLogs.length > 0 && (
            <div className="space-y-2 pt-2 border-t border-slate-200">
              <h4 className="font-bold text-slate-700 text-xs">Audit History & State Transitions</h4>
              <div className="space-y-1.5">
                {auditLogs.map((log: any) => (
                  <div
                    key={log.id}
                    className="p-2 bg-slate-50 rounded border border-slate-200/60 flex items-center justify-between text-[11px]"
                  >
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-blue-500 shrink-0" />
                      <strong className="text-slate-800">{log.action}</strong>
                      <span className="text-slate-500">by {log.actor_name}</span>
                      {log.new_state && (
                        <span className="px-1.5 py-0.2 rounded bg-slate-200 text-slate-700 font-mono text-[10px]">
                          {log.new_state}
                        </span>
                      )}
                    </div>
                    <span className="text-slate-400 text-[10px] font-mono">
                      {log.created_at?.replace('T', ' ').substring(0, 19)}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 bg-slate-200 hover:bg-slate-300 text-slate-700 rounded text-xs font-semibold transition"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
