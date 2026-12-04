'use client';

import React, { useState, useEffect, useMemo } from 'react';
import {
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  X,
  FileText,
  Users,
  ShoppingBag,
  Receipt,
  CreditCard,
  List,
  Phone,
  Mail,
  MapPin,
  Info,
  Edit2,
  Trash2,
  Calendar,
  CheckCircle2,
  Folder,
  Plus,
  Printer,
  Globe,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { appConfigApiService } from '@/services/extendedApiService';
import { taskApiService } from '@/services/taskApiService';

export interface SupplierExtraMeta {
  companyGroup?: string;
  tags?: string;
  source?: string;
  sourceName?: string;
  industryType?: string;
  location?: string;
  noOfEmployees?: string;
  website?: string;
}

export interface SupplierContactItem {
  id: string;
  name: string;
  designation?: string;
  phone?: string;
  mobile?: string;
  email?: string;
  isPrimary?: boolean;
}

export interface SupplierActivityData {
  notes: Array<{ id: string; author: string; date: string; content: string }>;
  tasks: Array<{ id: string; title: string; dueDate: string; assignedTo: string; status: string }>;
  files: Array<{ id: string; name: string; size?: string; uploadedBy: string; date: string; note?: string }>;
}

interface SupplierDetailViewProps {
  supplier: any;
  suppliersList: any[];
  extraMetaMap: Record<string, SupplierExtraMeta>;
  purchaseOrders: any[];
  purchaseInvoices: any[];
  purchasePayments: any[];
  currentUser: any;
  users?: any[];
  onSelectSupplier: (sup: any) => void;
  onClose: () => void;
  onEdit: (sup: any) => void;
  onDelete: (supId: string, supName: string) => void;
  onOpenPo?: (po: any) => void;
}

type DetailTab = 'supplier' | 'contacts' | 'po' | 'invoice' | 'payment' | 'statement';
type ActivityTab = 'notes' | 'task' | 'files';

export function SupplierDetailView({
  supplier,
  suppliersList,
  extraMetaMap,
  purchaseOrders,
  purchaseInvoices,
  purchasePayments,
  currentUser,
  onSelectSupplier,
  onClose,
  onEdit,
  onDelete,
  onOpenPo,
}: SupplierDetailViewProps) {
  const [activeTab, setActiveTab] = useState<DetailTab>('supplier');
  const [activityTab, setActivityTab] = useState<ActivityTab>('notes');

  // Persisted Supplier Activities & Contacts in D1 (system_settings via appConfigApiService)
  const [activitiesMap, setActivitiesMap] = useState<Record<string, SupplierActivityData>>({});
  const [contactsMap, setContactsMap] = useState<Record<string, SupplierContactItem[]>>({});

  // Quick Add Activity Modal/Form state
  const [isAddActivityOpen, setIsAddActivityOpen] = useState(false);
  const [newNoteContent, setNewNoteContent] = useState('');
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState(() => new Date().toISOString().split('T')[0]);
  const [newFileName, setNewFileName] = useState('');
  const [newFileNote, setNewFileNote] = useState('');

  // Quick Add Contact Form
  const [isAddContactOpen, setIsAddContactOpen] = useState(false);
  const [newContact, setNewContact] = useState({ name: '', designation: '', phone: '', mobile: '', email: '' });

  useEffect(() => {
    let active = true;
    Promise.allSettled([
      appConfigApiService.getConfig<Record<string, SupplierActivityData>>('crm_supplier_activities_map'),
      appConfigApiService.getConfig<Record<string, SupplierContactItem[]>>('crm_supplier_contacts_map'),
    ]).then(([actRes, cntRes]) => {
      if (!active) return;
      if (actRes.status === 'fulfilled' && actRes.value && typeof actRes.value === 'object') {
        setActivitiesMap(actRes.value);
      }
      if (cntRes.status === 'fulfilled' && cntRes.value && typeof cntRes.value === 'object') {
        setContactsMap(cntRes.value);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const supId = String(supplier.id || supplier.name || supplier.supplierName || 'sup');
  const supName = supplier.name || supplier.supplierName || 'Unnamed Supplier';
  const supCompany = supplier.companyName || supplier.company_name || '';
  const extra: SupplierExtraMeta = extraMetaMap[supId] || {};

  const currentIndex = Math.max(
    0,
    suppliersList.findIndex((s) => s.id === supplier.id || (s.name || s.supplierName) === supName)
  );
  const totalSuppliers = Math.max(1, suppliersList.length);

  const handlePrev = () => {
    if (suppliersList.length <= 1) return;
    const prevIdx = currentIndex > 0 ? currentIndex - 1 : suppliersList.length - 1;
    onSelectSupplier(suppliersList[prevIdx]);
  };

  const handleNext = () => {
    if (suppliersList.length <= 1) return;
    const nextIdx = currentIndex < suppliersList.length - 1 ? currentIndex + 1 : 0;
    onSelectSupplier(suppliersList[nextIdx]);
  };

  const createdByDisplay = (supplier.createdBy || supplier.created_by || supplier.owner || 'STAFF').toUpperCase();
  const createdDateRaw = supplier.createdAt || supplier.created_at || '';
  const createdDateDisplay = useMemo(() => {
    if (!createdDateRaw) {
      return new Date().toLocaleDateString('en-GB', {
        weekday: 'short',
        day: '2-digit',
        month: '2-digit',
        year: 'numeric',
      }).toUpperCase();
    }
    const d = new Date(createdDateRaw);
    if (isNaN(d.getTime())) return String(createdDateRaw).toUpperCase();
    return `${d.toLocaleDateString('en-US', { weekday: 'short' }).toUpperCase()} ${d.toLocaleDateString('en-GB').replace(/\//g, '-')} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })}`;
  }, [createdDateRaw]);

  const ownerName = supplier.owner || 'Procurement Team';
  const ownerAvatar =
    supplier.ownerAvatar ||
    supplier.owner_avatar ||
    'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=100&h=100&fit=crop&crop=faces';

  // Filter Purchase Orders, Purchase Invoices, Payments for this supplier
  const matchesSupplier = (val?: string) => {
    if (!val) return false;
    const target = val.trim().toLowerCase();
    const s1 = supName.trim().toLowerCase();
    const s2 = supCompany.trim().toLowerCase();
    return Boolean(
      (s1 && (target === s1 || target.includes(s1) || s1.includes(target))) ||
      (s2 && (target === s2 || target.includes(s2) || s2.includes(target)))
    );
  };

  const supplierPos = useMemo(
    () => (purchaseOrders || []).filter((po) => matchesSupplier(po.supplier || po.supplierName)),
    [purchaseOrders, supName, supCompany]
  );

  const supplierInvoices = useMemo(
    () => (purchaseInvoices || []).filter((inv) => matchesSupplier(inv.supplier || inv.supplierName || inv.supplier_name)),
    [purchaseInvoices, supName, supCompany]
  );

  const supplierPayments = useMemo(
    () => (purchasePayments || []).filter((pmt) => matchesSupplier(pmt.supplier || pmt.supplierName || pmt.supplier_name)),
    [purchasePayments, supName, supCompany]
  );

  // Build Statement Ledger
  const statementRows = useMemo(() => {
    const entries: Array<{
      id: string;
      date: string;
      ref: string;
      type: string;
      description: string;
      debit: number;
      credit: number;
    }> = [];

    supplierInvoices.forEach((inv) => {
      const amt = Number(inv.totalAmount ?? inv.total_amount ?? inv.amount ?? 0);
      entries.push({
        id: `inv_${inv.id}`,
        date: inv.invoiceDate || inv.date || inv.createdAt?.split('T')[0] || '-',
        ref: inv.invoiceNumber || inv.invoiceNo || inv.id,
        type: 'Purchase Invoice',
        description: inv.poNumber ? `Invoice against ${inv.poNumber}` : 'Supplier Invoice',
        debit: 0,
        credit: amt,
      });
    });

    // If no purchase invoices recorded yet, show Approved/All POs in ledger notes or show payments directly
    if (supplierInvoices.length === 0) {
      supplierPos.forEach((po) => {
        const amt = Number(po.totalAmount ?? po.total_amount ?? po.amount ?? 0);
        entries.push({
          id: `po_${po.id}`,
          date: po.date || '-',
          ref: po.poNumber || po.id,
          type: 'Purchase Order',
          description: po.description || po.order || 'Purchase Order Commitment',
          debit: 0,
          credit: amt,
        });
      });
    }

    supplierPayments.forEach((pmt) => {
      const amt = Number(pmt.amount || 0);
      entries.push({
        id: `pmt_${pmt.id}`,
        date: pmt.date || pmt.paymentDate || '-',
        ref: pmt.paymentNumber || pmt.paymentNo || pmt.reference || pmt.id,
        type: 'Payment',
        description: pmt.mode || pmt.paymentMode ? `Payment via ${pmt.mode || pmt.paymentMode}` : 'Supplier Payment',
        debit: amt,
        credit: 0,
      });
    });

    entries.sort((a, b) => String(a.date).localeCompare(String(b.date)));

    let running = 0;
    return entries.map((e) => {
      running += e.credit - e.debit;
      return { ...e, balance: running };
    });
  }, [supplierInvoices, supplierPos, supplierPayments]);

  const currentActivities: SupplierActivityData = activitiesMap[supId] || {
    notes: [],
    tasks: [],
    files: [],
  };

  const extraContacts: SupplierContactItem[] = contactsMap[supId] || [];

  const handleSaveActivity = async (e: React.FormEvent) => {
    e.preventDefault();
    const author = currentUser?.name || ownerName || 'Staff';
    const nowStr = new Date().toLocaleDateString('en-GB') + ' ' + new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const updated: SupplierActivityData = {
      notes: [...currentActivities.notes],
      tasks: [...currentActivities.tasks],
      files: [...currentActivities.files],
    };

    if (activityTab === 'notes') {
      if (!newNoteContent.trim()) return;
      updated.notes.unshift({
        id: `note_${Date.now()}`,
        author,
        date: nowStr,
        content: newNoteContent.trim(),
      });
      setNewNoteContent('');
    } else if (activityTab === 'task') {
      if (!newTaskTitle.trim()) return;
      const newTask = {
        id: `task_${Date.now()}`,
        title: newTaskTitle.trim(),
        dueDate: newTaskDueDate || new Date().toISOString().split('T')[0],
        assignedTo: author,
        status: 'Pending',
      };
      updated.tasks.unshift(newTask);
      taskApiService
        .createTask({
          title: newTask.title,
          taskUnder: `Supplier: ${supName}`,
          taskType: 'Follow-up',
          dueDate: newTask.dueDate,
          priority: 'Medium',
          status: 'Pending',
          description: `Supplier activity task for ${supName}`,
        } as any)
        .catch(() => {});
      setNewTaskTitle('');
    } else if (activityTab === 'files') {
      if (!newFileName.trim()) return;
      updated.files.unshift({
        id: `file_${Date.now()}`,
        name: newFileName.trim(),
        uploadedBy: author,
        date: nowStr,
        note: newFileNote.trim() || undefined,
      });
      setNewFileName('');
      setNewFileNote('');
    }

    const nextMap = { ...activitiesMap, [supId]: updated };
    setActivitiesMap(nextMap);
    setIsAddActivityOpen(false);
    appConfigApiService.setConfig('crm_supplier_activities_map', nextMap, 'suppliers').catch(() => {});
  };

  const handleAddContactSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContact.name.trim()) return;
    const item: SupplierContactItem = {
      id: `cnt_${Date.now()}`,
      name: newContact.name.trim(),
      designation: newContact.designation.trim() || 'Supplier Representative',
      phone: newContact.phone.trim() || undefined,
      mobile: newContact.mobile.trim() || newContact.phone.trim() || undefined,
      email: newContact.email.trim() || undefined,
    };
    const nextContacts = { ...contactsMap, [supId]: [item, ...extraContacts] };
    setContactsMap(nextContacts);
    setNewContact({ name: '', designation: '', phone: '', mobile: '', email: '' });
    setIsAddContactOpen(false);
    appConfigApiService.setConfig('crm_supplier_contacts_map', nextContacts, 'suppliers').catch(() => {});
  };

  const primaryContactDisplay = supplier.contactPerson || supplier.contact_person || '';
  const phoneDisplay = supplier.phone || supplier.contact || '';
  const mobileDisplay = supplier.mobile || supplier.phone || supplier.contact || '';
  const addressDisplay = supplier.address || '';
  const trnDisplay = supplier.trn || '';
  const emailDisplay = supplier.email || '';

  return (
    <div className="space-y-3 text-xs text-slate-800">
      {/* 1. TOP HEADER BANNER BAR (Matching Cezcon Reference) */}
      <div className="bg-white border border-slate-200 rounded-[3px] shadow-xs px-3 sm:px-4 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <ExternalLink className="w-4 h-4 text-slate-700 shrink-0 stroke-[2]" />
          <span className="text-[11px] sm:text-xs font-bold text-[#1e293b] uppercase tracking-wide truncate">
            SUPPLIER CREATED BY {createdByDisplay} ON {createdDateDisplay}
          </span>
        </div>

        <div className="flex items-center gap-1.5 ml-auto">
          <select
            value={supplier.id || ''}
            onChange={(e) => {
              const target = suppliersList.find((s) => String(s.id) === e.target.value);
              if (target) onSelectSupplier(target);
            }}
            className="px-2.5 py-1 border border-slate-300 rounded-[2px] text-xs bg-white text-slate-800 focus:outline-none focus:border-blue-500 max-w-[200px] cursor-pointer"
          >
            {suppliersList.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name || s.supplierName}
              </option>
            ))}
          </select>

          <span className="px-2 text-[11px] font-medium text-slate-600 whitespace-nowrap">
            {currentIndex + 1} / {totalSuppliers}
          </span>

          <button
            type="button"
            onClick={handlePrev}
            disabled={suppliersList.length <= 1}
            title="Previous Supplier"
            className="p-1 border border-slate-300 rounded-[2px] bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={handleNext}
            disabled={suppliersList.length <= 1}
            title="Next Supplier"
            className="p-1 border border-slate-300 rounded-[2px] bg-white hover:bg-slate-100 text-slate-700 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>

          <button
            type="button"
            onClick={onClose}
            title="Close supplier view"
            className="ml-1 bg-[#e74c3c] hover:bg-[#c0392b] text-white p-1 rounded-[2px] transition-colors shadow-xs cursor-pointer"
          >
            <X className="w-3.5 h-3.5 stroke-[2.5]" />
          </button>
        </div>
      </div>

      {/* 2. SUBNAV TAB STRIP */}
      <div className="bg-white border border-slate-200 rounded-[3px] shadow-xs overflow-hidden">
        <div className="border-b border-slate-200 flex items-center flex-wrap gap-0.5 bg-[#f8fafc] px-2 pt-1.5">
          {[
            { id: 'supplier' as DetailTab, label: 'Supplier', icon: FileText },
            { id: 'contacts' as DetailTab, label: `Contact Details${extraContacts.length ? ` (${extraContacts.length + (primaryContactDisplay ? 1 : 0)})` : ''}`, icon: Users },
            { id: 'po' as DetailTab, label: `Purchase Order${supplierPos.length ? ` (${supplierPos.length})` : ''}`, icon: ShoppingBag },
            { id: 'invoice' as DetailTab, label: `Purchase Invoice${supplierInvoices.length ? ` (${supplierInvoices.length})` : ''}`, icon: Receipt },
            { id: 'payment' as DetailTab, label: `Payment${supplierPayments.length ? ` (${supplierPayments.length})` : ''}`, icon: CreditCard },
            { id: 'statement' as DetailTab, label: 'Statement', icon: List },
          ].map((tab) => {
            const Icon = tab.icon;
            const isActive = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  'flex items-center gap-1.5 px-3.5 py-2 text-xs rounded-t-[3px] border border-b-0 transition cursor-pointer -mb-[1px]',
                  isActive
                    ? 'bg-white border-slate-200 text-slate-900 font-semibold shadow-2xs'
                    : 'bg-transparent border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/70'
                )}
              >
                <Icon className="w-3.5 h-3.5 text-slate-600" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        {/* ── TAB 1: SUPPLIER DETAILS ── */}
        {activeTab === 'supplier' && (
          <div>
            <div className="bg-[#f1f3f7] border-b border-slate-200 px-4 py-2 flex items-center justify-between">
              <span className="font-semibold text-slate-800 text-xs">Supplier Details</span>
              <div className="flex items-center gap-2 text-[11px]">
                <span className="text-slate-500">Terms: <strong className="text-slate-700">{supplier.paymentTerms || '30 Days'}</strong></span>
                <span className={cn(
                  'px-2 py-0.5 rounded font-semibold text-[10px]',
                  (supplier.status || 'Active') === 'Active' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-200 text-slate-700'
                )}>
                  {supplier.status || 'Active'}
                </span>
              </div>
            </div>

            <div className="p-4 sm:p-5">
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-3 text-xs">
                {/* LEFT COLUMN */}
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Supplier Owner</span>
                    <div className="sm:col-span-8 flex items-center gap-2 px-2 py-1">
                      <img src={ownerAvatar} alt={ownerName} className="w-5 h-5 rounded-full object-cover border border-slate-300" />
                      <span className="font-bold text-slate-900 uppercase">{ownerName}</span>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Group of Companies</span>
                    <span className="sm:col-span-8 px-2 py-1 text-slate-800 font-medium">{extra.companyGroup || supCompany || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Supplier Tags</span>
                    <span className="sm:col-span-8 px-2 py-1 text-slate-800">{extra.tags || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs flex items-center gap-1.5">
                      <Phone className="w-3 h-3 text-[#2563EB]" />
                      <span>Tel</span>
                    </span>
                    <span className="sm:col-span-8 px-2 py-1 font-mono text-slate-800">{phoneDisplay || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Source</span>
                    <span className="sm:col-span-8 px-2 py-1 text-slate-800">{extra.source || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Industry Type</span>
                    <span className="sm:col-span-8 px-2 py-1 text-slate-800">{extra.industryType || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Location</span>
                    <span className="sm:col-span-8 px-2 py-1 text-slate-800">{extra.location || supplier.city || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-start gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Primary Contact</span>
                    <div className="sm:col-span-8 px-2 py-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => setActiveTab('contacts')}
                          className="text-[#1877F2] hover:underline font-medium cursor-pointer text-left"
                        >
                          {primaryContactDisplay || supName}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActiveTab('contacts')}
                          title="View Contacts"
                          className="text-[#1877F2] hover:text-blue-800 cursor-pointer"
                        >
                          <Info className="w-3.5 h-3.5" />
                        </button>
                      </div>
                      {mobileDisplay && (
                        <div className="flex items-center gap-1.5 text-slate-700 font-mono text-[11px]">
                          <span className="w-3.5 h-3.5 rounded-full bg-[#22C55E] text-white inline-flex items-center justify-center text-[8px] font-bold">
                            B
                          </span>
                          <span>{mobileDisplay}</span>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* RIGHT COLUMN */}
                <div className="space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Supplier Name</span>
                    <span className="sm:col-span-8 px-2 py-1 font-bold text-slate-900 text-[13px]">{supName}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">No of Employees</span>
                    <span className="sm:col-span-8 px-2 py-1 text-slate-800">{extra.noOfEmployees || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">TRN</span>
                    <span className="sm:col-span-8 px-2 py-1 font-mono text-slate-800">{trnDisplay || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs flex items-center gap-1.5">
                      <Mail className="w-3 h-3 text-[#E11D48]" />
                      <span>Email</span>
                    </span>
                    <div className="sm:col-span-8 px-2 py-1">
                      {emailDisplay ? (
                        <a href={`mailto:${emailDisplay}`} className="text-[#2563EB] hover:underline font-medium">
                          {emailDisplay}
                        </a>
                      ) : (
                        ''
                      )}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">Source Name</span>
                    <span className="sm:col-span-8 px-2 py-1 text-slate-800">{extra.sourceName || ''}</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-start gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs flex items-center gap-1.5">
                      <MapPin className="w-3 h-3 text-[#2563EB]" />
                      <span>Address</span>
                    </span>
                    <div className="sm:col-span-8 px-2 py-1 font-medium text-slate-800 whitespace-pre-line leading-relaxed">
                      {addressDisplay || ''}
                      {supplier.country && !String(addressDisplay).toLowerCase().includes(String(supplier.country).toLowerCase()) ? `\n${supplier.country}` : ''}
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 items-center gap-1">
                    <span className="sm:col-span-4 text-slate-600 bg-slate-50/80 px-2 py-1.5 rounded-xs">WebSite</span>
                    <div className="sm:col-span-8 px-2 py-1">
                      {extra.website ? (
                        <a
                          href={extra.website.startsWith('http') ? extra.website : `https://${extra.website}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[#2563EB] hover:underline inline-flex items-center gap-1"
                        >
                          <Globe className="w-3 h-3" />
                          <span>{extra.website}</span>
                        </a>
                      ) : (
                        ''
                      )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Edit / Delete Buttons Bottom-Right */}
              <div className="mt-6 pt-3 border-t border-slate-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => onEdit(supplier)}
                  className="px-3.5 py-1.5 bg-[#337AB7] hover:bg-[#286090] text-white rounded-[2px] text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition"
                >
                  <Edit2 className="w-3.5 h-3.5" />
                  <span>Edit</span>
                </button>
                <button
                  type="button"
                  onClick={() => onDelete(supplier.id, supName)}
                  className="px-3.5 py-1.5 bg-[#D9534F] hover:bg-[#C9302C] text-white rounded-[2px] text-xs font-semibold inline-flex items-center gap-1.5 shadow-2xs cursor-pointer transition"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ── TAB 2: CONTACT DETAILS ── */}
        {activeTab === 'contacts' && (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-xs">Supplier Contacts ({extraContacts.length + 1})</h3>
              <button
                type="button"
                onClick={() => setIsAddContactOpen((v) => !v)}
                className="px-3 py-1 bg-[#5CB85C] hover:bg-[#4CAE4C] text-white rounded-[2px] text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Contact</span>
              </button>
            </div>

            {isAddContactOpen && (
              <form onSubmit={handleAddContactSubmit} className="p-3 bg-slate-50 border border-slate-200 rounded grid grid-cols-1 sm:grid-cols-5 gap-2">
                <input
                  type="text"
                  required
                  placeholder="Contact Name *"
                  value={newContact.name}
                  onChange={(e) => setNewContact({ ...newContact, name: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                />
                <input
                  type="text"
                  placeholder="Designation"
                  value={newContact.designation}
                  onChange={(e) => setNewContact({ ...newContact, designation: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                />
                <input
                  type="text"
                  placeholder="Phone / Mobile"
                  value={newContact.phone}
                  onChange={(e) => setNewContact({ ...newContact, phone: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                />
                <input
                  type="email"
                  placeholder="Email"
                  value={newContact.email}
                  onChange={(e) => setNewContact({ ...newContact, email: e.target.value })}
                  className="px-2.5 py-1.5 border border-slate-300 rounded text-xs bg-white"
                />
                <div className="flex items-center gap-1.5">
                  <button type="submit" className="px-3 py-1.5 bg-[#0B1E2E] text-white rounded text-xs font-semibold cursor-pointer">
                    Save
                  </button>
                  <button type="button" onClick={() => setIsAddContactOpen(false)} className="px-2.5 py-1.5 bg-white border border-slate-300 rounded text-xs cursor-pointer">
                    Cancel
                  </button>
                </div>
              </form>
            )}

            <div className="overflow-x-auto border border-slate-200 rounded-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="p-2.5 border-r border-slate-200">Name</th>
                    <th className="p-2.5 border-r border-slate-200">Designation</th>
                    <th className="p-2.5 border-r border-slate-200">Phone / Mobile</th>
                    <th className="p-2.5 border-r border-slate-200">Email</th>
                    <th className="p-2.5 text-center w-24">Type</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  <tr>
                    <td className="p-2.5 border-r border-slate-100 font-semibold text-[#1877F2]">{primaryContactDisplay || supName}</td>
                    <td className="p-2.5 border-r border-slate-100 text-slate-700">Primary Representative</td>
                    <td className="p-2.5 border-r border-slate-100 font-mono text-slate-700">{mobileDisplay || phoneDisplay || '-'}</td>
                    <td className="p-2.5 border-r border-slate-100 text-[#2563EB]">{emailDisplay || '-'}</td>
                    <td className="p-2.5 text-center">
                      <span className="px-2 py-0.5 bg-blue-50 text-blue-700 rounded text-[10px] font-semibold">Primary</span>
                    </td>
                  </tr>
                  {extraContacts.map((cnt) => (
                    <tr key={cnt.id}>
                      <td className="p-2.5 border-r border-slate-100 font-medium text-slate-800">{cnt.name}</td>
                      <td className="p-2.5 border-r border-slate-100 text-slate-600">{cnt.designation || '-'}</td>
                      <td className="p-2.5 border-r border-slate-100 font-mono text-slate-700">{cnt.mobile || cnt.phone || '-'}</td>
                      <td className="p-2.5 border-r border-slate-100 text-[#2563EB]">{cnt.email || '-'}</td>
                      <td className="p-2.5 text-center">
                        <span className="px-2 py-0.5 bg-slate-100 text-slate-600 rounded text-[10px]">Additional</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 3: PURCHASE ORDERS ── */}
        {activeTab === 'po' && (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-xs">Purchase Orders ({supplierPos.length})</h3>
              <span className="text-xs font-semibold text-slate-700">
                Total Value:{' '}
                {supplierPos
                  .reduce((sum, p) => sum + Number(p.totalAmount ?? p.total_amount ?? p.amount ?? 0), 0)
                  .toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                AED
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="p-2.5 border-r border-slate-200">PO Number</th>
                    <th className="p-2.5 border-r border-slate-200">Date</th>
                    <th className="p-2.5 border-r border-slate-200">Description / Ref</th>
                    <th className="p-2.5 text-right border-r border-slate-200">Total (AED)</th>
                    <th className="p-2.5 border-r border-slate-200 text-center">Approval</th>
                    <th className="p-2.5 text-center">Delivery</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierPos.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="py-8 text-center text-slate-500">
                        No Purchase Orders recorded for {supName}.
                      </td>
                    </tr>
                  ) : (
                    supplierPos.map((po) => (
                      <tr key={po.id} className="hover:bg-slate-50">
                        <td className="p-2.5 border-r border-slate-100 font-semibold text-[#2563EB]">
                          {onOpenPo ? (
                            <button type="button" onClick={() => onOpenPo(po)} className="hover:underline cursor-pointer">
                              {po.poNumber || po.po_number}
                            </button>
                          ) : (
                            po.poNumber || po.po_number
                          )}
                        </td>
                        <td className="p-2.5 border-r border-slate-100">{po.date || '-'}</td>
                        <td className="p-2.5 border-r border-slate-100">{po.description || po.order || '-'}</td>
                        <td className="p-2.5 border-r border-slate-100 text-right font-semibold">
                          {Number(po.totalAmount ?? po.total_amount ?? po.amount ?? 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="p-2.5 border-r border-slate-100 text-center">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {po.approval || 'Pending'}
                          </span>
                        </td>
                        <td className="p-2.5 text-center">{po.deliveryStatus || 'Pending'}</td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 4: PURCHASE INVOICES ── */}
        {activeTab === 'invoice' && (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-xs">Purchase Invoices ({supplierInvoices.length})</h3>
              <span className="text-xs font-semibold text-slate-700">
                Total Invoiced:{' '}
                {supplierInvoices
                  .reduce((sum, inv) => sum + Number(inv.totalAmount ?? inv.total_amount ?? inv.amount ?? 0), 0)
                  .toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                AED
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="p-2.5 border-r border-slate-200">Invoice No.</th>
                    <th className="p-2.5 border-r border-slate-200">Date</th>
                    <th className="p-2.5 border-r border-slate-200">PO Reference</th>
                    <th className="p-2.5 text-right border-r border-slate-200">Total (AED)</th>
                    <th className="p-2.5 text-center">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierInvoices.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No Purchase Invoices recorded for {supName}.
                      </td>
                    </tr>
                  ) : (
                    supplierInvoices.map((inv) => (
                      <tr key={inv.id} className="hover:bg-slate-50">
                        <td className="p-2.5 border-r border-slate-100 font-semibold text-[#2563EB]">
                          {inv.invoiceNumber || inv.invoiceNo || inv.id}
                        </td>
                        <td className="p-2.5 border-r border-slate-100">{inv.invoiceDate || inv.date || '-'}</td>
                        <td className="p-2.5 border-r border-slate-100">{inv.poNumber || '-'}</td>
                        <td className="p-2.5 border-r border-slate-100 text-right font-semibold">
                          {Number(inv.totalAmount ?? inv.total_amount ?? inv.amount ?? 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                        <td className="p-2.5 text-center">
                          <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-semibold">
                            {inv.status || inv.paymentStatus || 'Recorded'}
                          </span>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 5: PAYMENTS ── */}
        {activeTab === 'payment' && (
          <div className="p-4 space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="font-bold text-slate-800 text-xs">Payments ({supplierPayments.length})</h3>
              <span className="text-xs font-semibold text-emerald-700">
                Total Paid:{' '}
                {supplierPayments
                  .reduce((sum, p) => sum + Number(p.amount || 0), 0)
                  .toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{' '}
                AED
              </span>
            </div>
            <div className="overflow-x-auto border border-slate-200 rounded-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="p-2.5 border-r border-slate-200">Payment Ref</th>
                    <th className="p-2.5 border-r border-slate-200">Date</th>
                    <th className="p-2.5 border-r border-slate-200">Mode</th>
                    <th className="p-2.5 border-r border-slate-200">Invoice / PO Ref</th>
                    <th className="p-2.5 text-right">Amount (AED)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {supplierPayments.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="py-8 text-center text-slate-500">
                        No Payments recorded for {supName}.
                      </td>
                    </tr>
                  ) : (
                    supplierPayments.map((pmt) => (
                      <tr key={pmt.id} className="hover:bg-slate-50">
                        <td className="p-2.5 border-r border-slate-100 font-semibold text-slate-800">
                          {pmt.paymentNumber || pmt.paymentNo || pmt.reference || pmt.id}
                        </td>
                        <td className="p-2.5 border-r border-slate-100">{pmt.date || pmt.paymentDate || '-'}</td>
                        <td className="p-2.5 border-r border-slate-100">{pmt.mode || pmt.paymentMode || 'Bank Transfer'}</td>
                        <td className="p-2.5 border-r border-slate-100">{pmt.invoiceNumber || pmt.poNumber || '-'}</td>
                        <td className="p-2.5 text-right font-semibold text-emerald-700">
                          {Number(pmt.amount || 0).toLocaleString('en-US', {
                            minimumFractionDigits: 2,
                            maximumFractionDigits: 2,
                          })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* ── TAB 6: STATEMENT OF ACCOUNT ── */}
        {activeTab === 'statement' && (
          <div className="p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-bold text-slate-800 text-xs">Supplier Statement of Account — {supName}</h3>
                <p className="text-[11px] text-slate-500">Chronological payable ledger across invoices, purchase orders, and payments</p>
              </div>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-3 py-1.5 bg-[#0B1E2E] hover:bg-[#020617] text-white rounded-[2px] text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Print Statement</span>
              </button>
            </div>

            <div className="overflow-x-auto border border-slate-200 rounded-xs">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-[#f8fafc] border-b border-slate-200 text-slate-700 font-semibold">
                    <th className="p-2.5 border-r border-slate-200">Date</th>
                    <th className="p-2.5 border-r border-slate-200">Reference</th>
                    <th className="p-2.5 border-r border-slate-200">Type</th>
                    <th className="p-2.5 border-r border-slate-200">Description</th>
                    <th className="p-2.5 text-right border-r border-slate-200">Paid (Debit)</th>
                    <th className="p-2.5 text-right border-r border-slate-200">Billed (Credit)</th>
                    <th className="p-2.5 text-right">Balance (AED)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {statementRows.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-8 text-center text-slate-500">
                        No transactions found for {supName}.
                      </td>
                    </tr>
                  ) : (
                    statementRows.map((row) => (
                      <tr key={row.id} className="hover:bg-slate-50">
                        <td className="p-2.5 border-r border-slate-100">{row.date}</td>
                        <td className="p-2.5 border-r border-slate-100 font-semibold text-slate-800">{row.ref}</td>
                        <td className="p-2.5 border-r border-slate-100">{row.type}</td>
                        <td className="p-2.5 border-r border-slate-100 text-slate-600">{row.description}</td>
                        <td className="p-2.5 border-r border-slate-100 text-right text-emerald-700 font-medium">
                          {row.debit > 0 ? row.debit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
                        </td>
                        <td className="p-2.5 border-r border-slate-100 text-right text-slate-800 font-medium">
                          {row.credit > 0 ? row.credit.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 }) : '-'}
                        </td>
                        <td className="p-2.5 text-right font-bold text-slate-900">
                          {row.balance.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* 3. BOTTOM CARD: SUPPLIER ACTIVITIES (Exact Cezcon CRM Bottom Panel) */}
      {activeTab === 'supplier' && (
        <div className="bg-white border border-slate-200 rounded-[3px] shadow-xs overflow-hidden">
          <div className="bg-[#f8fafc] border-b border-slate-200 px-4 py-2 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-slate-600" />
            <span className="font-bold text-slate-800 text-xs">Supplier Activities</span>
          </div>

          <div className="px-4 py-2 border-b border-slate-200 flex items-center justify-between bg-white">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setActivityTab('notes');
                  setIsAddActivityOpen(false);
                }}
                className={cn(
                  'px-3 py-1 text-xs rounded-[2px] border flex items-center gap-1.5 cursor-pointer transition',
                  activityTab === 'notes'
                    ? 'bg-slate-100 border-slate-300 text-slate-900 font-bold'
                    : 'border-transparent text-slate-600 hover:bg-slate-50'
                )}
              >
                <FileText className="w-3.5 h-3.5" />
                <span>Notes</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivityTab('task');
                  setIsAddActivityOpen(false);
                }}
                className={cn(
                  'px-3 py-1 text-xs rounded-[2px] border flex items-center gap-1.5 cursor-pointer transition',
                  activityTab === 'task'
                    ? 'bg-slate-100 border-slate-300 text-slate-900 font-bold'
                    : 'border-transparent text-slate-600 hover:bg-slate-50'
                )}
              >
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Task</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setActivityTab('files');
                  setIsAddActivityOpen(false);
                }}
                className={cn(
                  'px-3 py-1 text-xs rounded-[2px] border flex items-center gap-1.5 cursor-pointer transition',
                  activityTab === 'files'
                    ? 'bg-slate-100 border-slate-300 text-slate-900 font-bold'
                    : 'border-transparent text-slate-600 hover:bg-slate-50'
                )}
              >
                <Folder className="w-3.5 h-3.5" />
                <span>Files</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsAddActivityOpen((v) => !v)}
              className="px-3 py-1 bg-[#5CB85C] hover:bg-[#4CAE4C] text-white text-xs font-semibold rounded-[2px] inline-flex items-center gap-1 shadow-2xs cursor-pointer transition"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>

          <div className="p-4 space-y-3">
            {isAddActivityOpen && (
              <form onSubmit={handleSaveActivity} className="p-3 bg-slate-50 border border-slate-200 rounded space-y-2">
                {activityTab === 'notes' && (
                  <textarea
                    rows={2}
                    required
                    placeholder="Enter supplier note..."
                    value={newNoteContent}
                    onChange={(e) => setNewNoteContent(e.target.value)}
                    className="w-full px-3 py-1.5 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:border-blue-500"
                  />
                )}
                {activityTab === 'task' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Follow-up task title..."
                      value={newTaskTitle}
                      onChange={(e) => setNewTaskTitle(e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:border-blue-500"
                    />
                    <input
                      type="date"
                      value={newTaskDueDate}
                      onChange={(e) => setNewTaskDueDate(e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}
                {activityTab === 'files' && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <input
                      type="text"
                      required
                      placeholder="Document title / File name (e.g. Trade License.pdf)"
                      value={newFileName}
                      onChange={(e) => setNewFileName(e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:border-blue-500"
                    />
                    <input
                      type="text"
                      placeholder="Remarks / Link (optional)"
                      value={newFileNote}
                      onChange={(e) => setNewFileNote(e.target.value)}
                      className="px-3 py-1.5 border border-slate-300 rounded text-xs bg-white focus:outline-none focus:border-blue-500"
                    />
                  </div>
                )}
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setIsAddActivityOpen(false)}
                    className="px-3 py-1 bg-white border border-slate-300 rounded text-xs cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-3.5 py-1 bg-[#0B1E2E] text-white rounded text-xs font-semibold cursor-pointer"
                  >
                    Save
                  </button>
                </div>
              </form>
            )}

            {activityTab === 'notes' && (
              currentActivities.notes.length === 0 ? (
                <p className="text-xs text-slate-600">No Notes.</p>
              ) : (
                <div className="space-y-2">
                  {currentActivities.notes.map((n) => (
                    <div key={n.id} className="p-2.5 border border-slate-200 rounded bg-slate-50/40">
                      <div className="flex items-center justify-between text-[11px] text-slate-500 mb-1">
                        <span className="font-semibold text-slate-700">{n.author}</span>
                        <span>{n.date}</span>
                      </div>
                      <p className="text-xs text-slate-800 whitespace-pre-line">{n.content}</p>
                    </div>
                  ))}
                </div>
              )
            )}

            {activityTab === 'task' && (
              currentActivities.tasks.length === 0 ? (
                <p className="text-xs text-slate-600">No Tasks.</p>
              ) : (
                <div className="space-y-2">
                  {currentActivities.tasks.map((t) => (
                    <div key={t.id} className="p-2.5 border border-slate-200 rounded bg-slate-50/40 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-slate-800">{t.title}</p>
                        <p className="text-[11px] text-slate-500">Assigned: {t.assignedTo} · Due: {t.dueDate}</p>
                      </div>
                      <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-semibold">
                        {t.status}
                      </span>
                    </div>
                  ))}
                </div>
              )
            )}

            {activityTab === 'files' && (
              currentActivities.files.length === 0 ? (
                <p className="text-xs text-slate-600">No Files.</p>
              ) : (
                <div className="space-y-2">
                  {currentActivities.files.map((f) => (
                    <div key={f.id} className="p-2.5 border border-slate-200 rounded bg-slate-50/40 flex items-center justify-between">
                      <div>
                        <p className="font-semibold text-[#2563EB]">{f.name}</p>
                        {f.note && <p className="text-[11px] text-slate-600">{f.note}</p>}
                      </div>
                      <span className="text-[11px] text-slate-500">{f.uploadedBy} · {f.date}</span>
                    </div>
                  ))}
                </div>
              )
            )}
          </div>
        </div>
      )}
    </div>
  );
}
