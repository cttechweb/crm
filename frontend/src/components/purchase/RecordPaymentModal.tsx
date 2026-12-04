'use client';

import React, { useState, useEffect } from 'react';
import {
  X,
  DollarSign,
  AlertCircle,
  CheckCircle2,
  Building,
  CreditCard,
  FileCheck,
  Check,
} from 'lucide-react';
import { CrmSupplierInvoice } from '@/types/enterprise-crm';
import { supplierInvoiceApiService, supplierPaymentApiService, supplierApiService } from '@/services/procurementApiService';
import { cn } from '@/lib/utils';

interface RecordPaymentModalProps {
  isOpen: boolean;
  onClose: () => void;
  suppliers?: any[];
  currentUser?: any;
  onPaymentRecorded?: () => void;
  onSuccess?: () => void;
  preselectedSupplierId?: string;
  defaultSupplierId?: string;
  preselectedInvoiceId?: string;
  defaultInvoiceId?: string;
}

export function RecordPaymentModal({
  isOpen,
  onClose,
  suppliers = [],
  currentUser,
  onPaymentRecorded,
  onSuccess,
  preselectedSupplierId,
  defaultSupplierId,
  preselectedInvoiceId,
  defaultInvoiceId,
}: RecordPaymentModalProps) {
  const activeSupplierId = preselectedSupplierId || defaultSupplierId || '';
  const activeInvoiceId = preselectedInvoiceId || defaultInvoiceId || '';

  const [availableSuppliers, setAvailableSuppliers] = useState<any[]>(suppliers || []);
  const [supplierId, setSupplierId] = useState(activeSupplierId);
  const [paymentDate, setPaymentDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [paymentMode, setPaymentMode] = useState<'Bank_Transfer' | 'Cheque' | 'Cash' | 'Credit_Card'>('Bank_Transfer');
  const [bankName, setBankName] = useState('Emirates NBD');
  const [referenceNo, setReferenceNo] = useState('');
  const [chequeNumber, setChequeNumber] = useState('');
  const [chequeDate, setChequeDate] = useState('');
  const [amount, setAmount] = useState('');
  const [notes, setNotes] = useState('');

  // Eligible invoices for the selected supplier
  const [invoices, setInvoices] = useState<CrmSupplierInvoice[]>([]);
  const [loadingInvoices, setLoadingInvoices] = useState(false);
  const [allocations, setAllocations] = useState<Record<string, number>>({});

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  useEffect(() => {
    if (suppliers && suppliers.length > 0) {
      setAvailableSuppliers(suppliers);
    } else {
      supplierApiService
        .getSuppliers()
        .then((res: any) => {
          if (res?.success && Array.isArray(res.suppliers)) {
            setAvailableSuppliers(res.suppliers);
          }
        })
        .catch(() => {});
    }
  }, [suppliers]);

  useEffect(() => {
    if (activeSupplierId) {
      setSupplierId(activeSupplierId);
    }
  }, [activeSupplierId]);

  useEffect(() => {
    if (isOpen && supplierId) {
      loadSupplierInvoices(supplierId);
    } else {
      setInvoices([]);
      setAllocations({});
    }
  }, [isOpen, supplierId]);

  const loadSupplierInvoices = async (sId: string) => {
    try {
      setLoadingInvoices(true);
      setError('');
      let eligible: CrmSupplierInvoice[] = [];

      const res = await supplierInvoiceApiService.getInvoices({ supplierId: sId, limit: 100 });
      if (res.success && res.invoices) {
        eligible = res.invoices.filter((inv) => inv.balanceDue > 0.01);
      }

      setInvoices(eligible);

      // Auto-fill enhancement: Automatically link invoice, amount, and reference
      if (eligible.length > 0) {
        const target = activeInvoiceId
          ? (eligible.find((i) => i.id === activeInvoiceId || i.invoiceNumber === activeInvoiceId) || eligible[0])
          : eligible[0];

        if (target) {
          const fullDue = target.balanceDue || target.totalAmount || 0;
          setAllocations({ [target.id]: fullDue });
          setAmount(String(fullDue.toFixed(2)));
          setReferenceNo((prev) => prev || `UTR-${Date.now().toString().slice(-6)}`);
          setNotes((prev) => prev || `Settlement for invoice ${target.invoiceNumber}${target.purchaseOrderNumber ? ` (PO ${target.purchaseOrderNumber})` : ''}`);
        }
      } else {
        setAllocations({});
      }
    } catch (err: any) {
      console.error('Failed to load supplier invoices:', err);
    } finally {
      setLoadingInvoices(false);
    }
  };

  const handleAllocationChange = (invoiceId: string, val: string) => {
    const num = Math.max(0, parseFloat(val) || 0);
    setAllocations((prev) => ({
      ...prev,
      [invoiceId]: Math.round(num * 100) / 100,
    }));
  };

  const handleAllocateFull = (inv: CrmSupplierInvoice) => {
    setAllocations((prev) => ({
      ...prev,
      [inv.id]: inv.balanceDue,
    }));
  };

  const handleClearAllocation = (invId: string) => {
    setAllocations((prev) => {
      const copy = { ...prev };
      delete copy[invId];
      return copy;
    });
  };

  const totalAllocated = Math.round(
    Object.values(allocations).reduce((sum, v) => sum + (v || 0), 0) * 100
  ) / 100;
  const disbursementAmount = Math.max(0, parseFloat(amount) || 0);
  const unallocatedAmount = Math.round(Math.max(0, disbursementAmount - totalAllocated) * 100) / 100;
  const isOverAllocated = totalAllocated > disbursementAmount;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');

    if (!supplierId) {
      setError('Please select a supplier.');
      return;
    }
    if (disbursementAmount <= 0) {
      setError('Disbursement amount must be greater than zero.');
      return;
    }
    if (isOverAllocated) {
      setError(`Allocated total (AED ${totalAllocated}) exceeds disbursement amount (AED ${disbursementAmount}).`);
      return;
    }

    const payloadAllocations = Object.entries(allocations)
      .filter(([_, amt]) => amt > 0)
      .map(([invoiceId, amt]) => ({
        invoiceId,
        amount: amt,
      }));

    try {
      setLoading(true);
      await supplierPaymentApiService.createPayment({
        supplierId,
        paymentDate,
        paymentMode,
        amount: disbursementAmount,
        bankName: paymentMode === 'Bank_Transfer' || paymentMode === 'Cheque' ? bankName : undefined,
        referenceNo: referenceNo.trim() || undefined,
        chequeNumber: chequeNumber.trim() || undefined,
        chequeDate: chequeDate || undefined,
        notes: notes.trim() || undefined,
        allocations: payloadAllocations,
      });

      window.dispatchEvent(new Event('crm_purchase_invoices_updated'));
      window.dispatchEvent(new Event('crm_supplier_payments_updated'));
      window.dispatchEvent(new Event('crm_purchase_payments_updated'));

      setSuccess(`Payment voucher recorded successfully!`);
      setTimeout(() => {
        onPaymentRecorded?.();
        onSuccess?.();
        onClose();
      }, 1000);
    } catch (err: any) {
      setError(err.message || 'Failed to record supplier payment');
    } finally {
      setLoading(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-3 sm:p-4 backdrop-blur-xs overflow-y-auto">
      <div className="bg-white rounded-lg shadow-xl border border-slate-200 w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden text-xs">
        {/* Header */}
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-8 h-8 rounded-md bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
              💳
            </div>
            <div>
              <h3 className="font-bold text-slate-800 text-sm">Record Supplier Bank Payment</h3>
              <p className="text-[11px] text-slate-500">
                Manual recording of disbursement vouchers & invoice allocations
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-7 h-7 rounded flex items-center justify-center text-slate-400 hover:text-slate-600 hover:bg-slate-200 transition"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <form onSubmit={handleSubmit} className="p-5 overflow-y-auto space-y-4 flex-1">
          {error && (
            <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 rounded text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="p-3 bg-emerald-50 border border-emerald-200 text-emerald-700 rounded text-xs flex items-center gap-2">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {/* Form Fields Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {/* Supplier */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Supplier <span className="text-rose-500">*</span>
              </label>
              <select
                value={supplierId}
                onChange={(e) => setSupplierId(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 font-medium"
                required
              >
                <option value="">Select Supplier...</option>
                {availableSuppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name || s.supplier_name || s.companyName}
                  </option>
                ))}
              </select>
            </div>

            {/* Payment Date */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Payment Date <span className="text-rose-500">*</span>
              </label>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 font-medium"
                required
              />
            </div>

            {/* Payment Mode */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Payment Mode <span className="text-rose-500">*</span>
              </label>
              <select
                value={paymentMode}
                onChange={(e) => setPaymentMode(e.target.value as any)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 font-medium"
              >
                <option value="Bank_Transfer">Bank Transfer (Wire / NEFT / RTGS)</option>
                <option value="Cheque">Corporate Cheque</option>
                <option value="Credit_Card">Corporate Credit Card</option>
                <option value="Cash">Petty Cash Disbursement</option>
              </select>
            </div>

            {/* Disbursement Amount */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Disbursement Amount (AED) <span className="text-rose-500">*</span>
              </label>
              <input
                type="number"
                step="0.01"
                min="0.01"
                placeholder="0.00"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 font-bold text-emerald-700 font-mono"
                required
              />
            </div>

            {/* Bank Name (conditional) */}
            {(paymentMode === 'Bank_Transfer' || paymentMode === 'Cheque') && (
              <div>
                <label className="block text-slate-700 font-semibold mb-1">Drawee Bank Name</label>
                <select
                  value={bankName}
                  onChange={(e) => setBankName(e.target.value)}
                  className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500"
                >
                  <option value="Emirates NBD">Emirates NBD</option>
                  <option value="Abu Dhabi Commercial Bank (ADCB)">ADCB</option>
                  <option value="Dubai Islamic Bank (DIB)">Dubai Islamic Bank</option>
                  <option value="Mashreq Bank">Mashreq Bank</option>
                  <option value="First Abu Dhabi Bank (FAB)">FAB</option>
                </select>
              </div>
            )}

            {/* Reference Number / UTR */}
            <div>
              <label className="block text-slate-700 font-semibold mb-1">
                Bank Reference / UTR Number
              </label>
              <input
                type="text"
                placeholder="e.g. UTR-88192019"
                value={referenceNo}
                onChange={(e) => setReferenceNo(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 font-mono"
              />
            </div>

            {/* Cheque details (if cheque) */}
            {paymentMode === 'Cheque' && (
              <>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Cheque Number</label>
                  <input
                    type="text"
                    placeholder="e.g. CHQ-009121"
                    value={chequeNumber}
                    onChange={(e) => setChequeNumber(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 font-mono"
                  />
                </div>
                <div>
                  <label className="block text-slate-700 font-semibold mb-1">Cheque Date</label>
                  <input
                    type="date"
                    value={chequeDate}
                    onChange={(e) => setChequeDate(e.target.value)}
                    className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500"
                  />
                </div>
              </>
            )}

            <div className="sm:col-span-2">
              <label className="block text-slate-700 font-semibold mb-1">Notes / Narration</label>
              <input
                type="text"
                placeholder="Optional notes or purpose of payment..."
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                className="w-full px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500"
              />
            </div>
          </div>

          {/* Allocation Matrix */}
          <div className="space-y-2 pt-2 border-t border-slate-200">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                  <FileCheck className="w-3.5 h-3.5 text-blue-500" />
                  <span>Allocate Payment to Outstanding Invoices</span>
                </h4>
                <p className="text-[11px] text-slate-500">
                  Select and allocate amounts against approved supplier invoices
                </p>
              </div>

              {/* Allocation stats */}
              <div className="flex items-center gap-3 text-[11px]">
                <div>
                  Allocated:{' '}
                  <strong className={cn(isOverAllocated ? 'text-rose-600' : 'text-slate-800')}>
                    AED {totalAllocated.toFixed(2)}
                  </strong>
                </div>
                <div>
                  Unallocated:{' '}
                  <strong className="text-emerald-600">AED {unallocatedAmount.toFixed(2)}</strong>
                </div>
              </div>
            </div>

            {loadingInvoices ? (
              <div className="p-4 text-center text-slate-400">Loading supplier invoices...</div>
            ) : invoices.length === 0 ? (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded text-center text-slate-500 text-xs">
                {supplierId
                  ? 'No outstanding approved invoices found for this supplier.'
                  : 'Select a supplier above to view outstanding invoices.'}
              </div>
            ) : (
              <div className="border border-slate-200 rounded overflow-hidden">
                <table className="w-full text-left border-collapse text-[11px]">
                  <thead>
                    <tr className="bg-slate-100 text-slate-600 border-b border-slate-200 font-semibold">
                      <th className="px-3 py-2">Invoice #</th>
                      <th className="px-2 py-2">Date</th>
                      <th className="px-2 py-2 text-right">Total Inv</th>
                      <th className="px-2 py-2 text-right">Balance Due</th>
                      <th className="px-3 py-2 text-right w-36">Allocate (AED)</th>
                      <th className="px-2 py-2 text-center w-24">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {invoices.map((inv) => {
                      const curAlloc = allocations[inv.id] || 0;
                      return (
                        <tr key={inv.id} className="hover:bg-slate-50/60 transition">
                          <td className="px-3 py-2 font-medium text-slate-800 font-mono">
                            {inv.invoiceNumber}
                            {inv.purchaseOrderNumber && (
                              <span className="block text-[10px] text-slate-400">
                                PO: {inv.purchaseOrderNumber}
                              </span>
                            )}
                          </td>
                          <td className="px-2 py-2 text-slate-500">{inv.invoiceDate}</td>
                          <td className="px-2 py-2 text-right font-mono text-slate-600">
                            {inv.totalAmount.toFixed(2)}
                          </td>
                          <td className="px-2 py-2 text-right font-mono font-bold text-slate-800">
                            {inv.balanceDue.toFixed(2)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            <input
                              type="number"
                              step="0.01"
                              max={inv.balanceDue}
                              placeholder="0.00"
                              value={curAlloc > 0 ? curAlloc : ''}
                              onChange={(e) => handleAllocationChange(inv.id, e.target.value)}
                              className="w-full px-2 py-1 text-right border border-slate-300 rounded text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 font-mono font-semibold"
                            />
                          </td>
                          <td className="px-2 py-2 text-center">
                            {curAlloc > 0 ? (
                              <button
                                type="button"
                                onClick={() => handleClearAllocation(inv.id)}
                                className="text-[10px] text-rose-600 hover:underline"
                              >
                                Clear
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => handleAllocateFull(inv)}
                                className="text-[10px] text-blue-600 hover:underline font-semibold"
                              >
                                Full Due
                              </button>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Footer Actions */}
          <div className="pt-3 border-t border-slate-200 flex items-center justify-between">
            <span className="text-[11px] text-slate-400">
              * Payments are recorded manually and audited. No real money moved.
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="px-4 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-600 rounded text-xs font-semibold transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={loading || isOverAllocated}
                className="px-4 py-1.5 bg-[#16A34A] hover:bg-[#15803D] text-white rounded text-xs font-bold transition shadow-xs cursor-pointer flex items-center gap-1.5"
              >
                <Check className="w-4 h-4" />
                <span>Save Disbursement Voucher</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
