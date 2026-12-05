'use client';

import React, { createContext, useContext, useState, useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';
import {
  CrmTask,
  CrmLead,
  CrmCustomer,
  CrmSalesOpportunity,
  CrmPurchaseStock,
  CrmCampaign,
  CrmUser,
  PermissionRule,
  UserRole,
  DealStage,
  CrmQuotation,
  CrmSalesOrder,
  CrmInvoice,
  CrmProformaInvoice,
  CrmReceipt,
  CrmDeliveryNote,
  CrmSupplier,
  CrmPurchaseOrder,
  CrmStockTransfer,
  TaskStatus,
  LeadStatus,
  LeadRating,
} from '@/types/enterprise-crm';
import { authMockService } from '@/services/authMockService';
import { customerApiService } from '@/services/customerApiService';
import { leadApiService } from '@/services/leadApiService';
import {
  opportunityApiService,
  quotationApiService,
  salesOrderApiService,
  invoiceApiService,
} from '@/services/salesApiService';
import { taskApiService } from '@/services/taskApiService';
import {
  proformaApiService,
  receiptApiService,
  deliveryNoteApiService,
} from '@/services/salesAuxiliaryApiService';
import {
  supplierApiService,
  crmInventoryApiService,
  purchaseOrderApiService,
  stockTransferApiService,
} from '@/services/procurementApiService';
import { userApiService } from '@/services/userApiService';
import { campaignApiService, rbacApiService } from '@/services/extendedApiService';
import { notificationService } from '@/services/notificationService';
import {
  syncApiService,
  broadcastCrmEvent,
  subscribeCrossTabSync,
  DOMAIN_TO_EVENTS,
} from '@/services/syncService';
import { resetWorkerMockCaches } from '@/services/workerMockService';
import { resetAdminMockCache } from '@/services/adminMockService';

interface EnterpriseCrmContextType {
  currentRole: UserRole;
  setCurrentRole: (role: UserRole) => void;
  tasks: CrmTask[];
  leads: CrmLead[];
  customers: CrmCustomer[];
  salesOpportunities: CrmSalesOpportunity[];
  quotations: CrmQuotation[];
  salesOrders: CrmSalesOrder[];
  invoices: CrmInvoice[];
  proformas: CrmProformaInvoice[];
  receipts: CrmReceipt[];
  deliveryNotes: CrmDeliveryNote[];
  purchaseStocks: CrmPurchaseStock[];
  suppliers: CrmSupplier[];
  purchaseOrders: CrmPurchaseOrder[];
  stockTransfers: CrmStockTransfer[];
  campaigns: CrmCampaign[];
  users: CrmUser[];
  rbacRules: PermissionRule[];

  // Global Search
  globalSearch: string;
  setGlobalSearch: (search: string) => void;

  // Task Actions
  addTask: (task: Omit<CrmTask, 'id' | 'slNo'>) => void;
  createTask: (task: Partial<CrmTask> & { taskDetails: string }) => CrmTask;
  assignTask: (taskId: string, employeeName: string, managerName?: string) => void;
  acceptTask: (taskId: string, employeeName?: string) => void;
  startTask: (taskId: string, employeeName?: string) => void;
  updateTaskProgress: (taskId: string, progress: number, employeeName?: string, note?: string) => void;
  completeTask: (taskId: string, employeeName?: string, notes?: string) => void;
  reviewTask: (taskId: string, managerName?: string, notes?: string) => void;
  addCommentToTask: (taskId: string, text: string, author?: string, role?: string) => void;
  updateTaskStatusWorkflow: (taskId: string, status: TaskStatus, actor?: string, role?: string, note?: string) => void;
  updateTask: (id: string, updated: Partial<CrmTask>) => void;
  toggleTaskStatus: (id: string) => void;
  deleteTask: (id: string) => void;

  // Lead Actions
  addLead: (lead: Omit<CrmLead, 'id' | 'slNo'>) => Promise<CrmLead>;
  assignLead: (leadId: string, employeeName: string, managerName?: string, ownerId?: string) => Promise<void> | void;
  updateLead: (id: string, updated: Partial<CrmLead>) => Promise<CrmLead | void> | void;
  updateLeadStatus?: (
    id: string,
    data: {
      status?: LeadStatus;
      rating?: LeadRating;
      comments?: string;
      addNote?: boolean;
    }
  ) => Promise<CrmLead | void> | void;
  deleteLead: (id: string) => Promise<void> | void;
  isLeadsLoading?: boolean;
  leadsError?: string | null;
  refreshLeads?: () => Promise<void>;

  // Customer Actions
  addCustomer: (cust: Omit<CrmCustomer, 'id' | 'slNo'>) => Promise<CrmCustomer | void> | void;
  assignCustomer: (customerId: string, employeeName: string, managerName?: string) => Promise<void> | void;
  updateCustomer: (id: string, updated: Partial<CrmCustomer>) => Promise<CrmCustomer | void> | void;
  deleteCustomer: (id: string) => Promise<void> | void;
  isCustomersLoading?: boolean;
  customersError?: string | null;
  refreshCustomers?: () => Promise<void>;

  // Opportunity Actions
  addOpportunity: (opp: Omit<CrmSalesOpportunity, 'id' | 'createdAt'>) => Promise<CrmSalesOpportunity | void> | CrmSalesOpportunity | void;
  updateOpportunity: (id: string, updated: Partial<CrmSalesOpportunity>) => Promise<CrmSalesOpportunity | void> | void;
  updateOpportunityStage: (id: string, newStage: DealStage) => Promise<void> | void;
  deleteOpportunity: (id: string) => void;

  // Quotation Actions
  addQuotation: (quote: Omit<CrmQuotation, 'id'>) => Promise<CrmQuotation | void> | void;
  updateQuotation: (idOrObj: string | CrmQuotation, updated?: Partial<CrmQuotation>) => Promise<CrmQuotation | void> | void;
  deleteQuotation: (id: string) => void;
  convertQuotationToSalesOrder: (quotationId: string) => Promise<CrmSalesOrder | null> | CrmSalesOrder | null;

  // Sales Order Actions
  addSalesOrder: (order: Omit<CrmSalesOrder, 'id'>) => Promise<CrmSalesOrder | void> | void;
  updateSalesOrder: (id: string, updated: Partial<CrmSalesOrder>) => Promise<CrmSalesOrder | void> | void;
  deleteSalesOrder: (id: string) => void;

  // Invoice Actions
  addInvoice: (inv: Omit<CrmInvoice, 'id'>) => void;
  updateInvoice: (id: string, updated: Partial<CrmInvoice>) => void;
  deleteInvoice: (id: string) => void;

  // Proforma Invoice Actions
  addProforma: (pi: Omit<CrmProformaInvoice, 'id' | 'slNo'>) => void;
  updateProforma: (id: string, updated: Partial<CrmProformaInvoice>) => void;
  deleteProforma: (id: string) => void;

  // Receipt Actions
  addReceipt: (rec: Omit<CrmReceipt, 'id'>) => void;
  updateReceipt: (id: string, updated: Partial<CrmReceipt>) => void;
  deleteReceipt: (id: string) => void;

  // Delivery Note Actions
  addDeliveryNote: (dn: Omit<CrmDeliveryNote, 'id'>) => void;
  updateDeliveryNote: (id: string, updated: Partial<CrmDeliveryNote>) => void;
  deleteDeliveryNote: (id: string) => void;

  // Stock / Purchase
  addStockItem: (item: Omit<CrmPurchaseStock, 'id' | 'slNo'>) => void;
  updateStockItem: (id: string, updated: Partial<CrmPurchaseStock>) => void;
  deleteStockItem: (id: string) => void;

  // Supplier Actions
  addSupplier: (sup: Omit<CrmSupplier, 'id' | 'slNo'>) => void;
  updateSupplier: (id: string, updated: Partial<CrmSupplier>) => void;
  deleteSupplier: (id: string) => void;

  // Purchase Order Actions
  addPurchaseOrder: (po: Omit<CrmPurchaseOrder, 'id' | 'slNo'>) => void;
  updatePurchaseOrder: (id: string, updated: Partial<CrmPurchaseOrder>) => void;
  deletePurchaseOrder: (id: string) => void;

  // Stock Transfer Actions
  addStockTransfer: (st: Omit<CrmStockTransfer, 'id' | 'slNo'>) => void;
  deleteStockTransfer: (id: string) => void;

  // User Actions
  addUser: (user: Omit<CrmUser, 'id' | 'lastLogin'>) => void;
  deleteUser: (id: string) => void;
  refreshUsers?: () => Promise<void>;

  // Campaign Actions
  addCampaign: (campaign: Omit<CrmCampaign, 'id' | 'slNo'>) => void;
  updateCampaign: (id: string, updated: Partial<CrmCampaign>) => void;
  toggleCampaignListing: (id: string) => void;
  deleteCampaign: (id: string) => void;

  // Reset in-memory state (does not wipe remote D1)
  clearAllData: () => void;
}

const EnterpriseCrmContext = createContext<EnterpriseCrmContextType | undefined>(undefined);

function isPublicAuthRoute(): boolean {
  if (typeof window === 'undefined') return true;
  const p = window.location.pathname;
  return p === '/login' || p === '/';
}

function hasAuthenticatedSession(): boolean {
  if (typeof window === 'undefined') return false;
  return Boolean(authMockService.getCurrentUser());
}

export function EnterpriseCrmProvider({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [currentRole, setCurrentRole] = useState<UserRole>('Super Admin');
  const [globalSearch, setGlobalSearch] = useState('');

  const [tasks, setTasks] = useState<CrmTask[]>([]);
  const [leads, setLeads] = useState<CrmLead[]>([]);
  const [isLeadsLoading, setIsLeadsLoading] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [customers, setCustomers] = useState<CrmCustomer[]>([]);
  const [isCustomersLoading, setIsCustomersLoading] = useState(false);
  const [customersError, setCustomersError] = useState<string | null>(null);
  const isFetchingDataRef = useRef(false);
  const sessionEpochRef = useRef(0);
  const loadedForUserIdRef = useRef<string | null>(null);
  const lastSyncVersionsRef = useRef<Record<string, number> | null>(null);
  const fallbackPollTickRef = useRef(0);
  const [salesOpportunities, setSalesOpportunities] = useState<CrmSalesOpportunity[]>([]);
  const [quotations, setQuotations] = useState<CrmQuotation[]>([]);
  const [salesOrders, setSalesOrders] = useState<CrmSalesOrder[]>([]);
  const [invoices, setInvoices] = useState<CrmInvoice[]>([]);
  const [proformas, setProformas] = useState<CrmProformaInvoice[]>([]);
  const [receipts, setReceipts] = useState<CrmReceipt[]>([]);
  const [deliveryNotes, setDeliveryNotes] = useState<CrmDeliveryNote[]>([]);
  const [purchaseStocks, setPurchaseStocks] = useState<CrmPurchaseStock[]>([]);
  const [suppliers, setSuppliers] = useState<CrmSupplier[]>([]);
  const [purchaseOrders, setPurchaseOrders] = useState<CrmPurchaseOrder[]>([]);
  const [stockTransfers, setStockTransfers] = useState<CrmStockTransfer[]>([]);
  const [campaigns, setCampaigns] = useState<CrmCampaign[]>([]);
  const [users, setUsers] = useState<CrmUser[]>([]);
  const isFetchingUsersRef = useRef(false);
  const [rbacRules, setRbacRules] = useState<PermissionRule[]>([]);

  const clearAllData = () => {
    sessionEpochRef.current += 1;
    loadedForUserIdRef.current = null;
    lastSyncVersionsRef.current = null;
    isFetchingDataRef.current = false;
    isFetchingUsersRef.current = false;
    setLeads([]);
    setLeadsError(null);
    setCustomers([]);
    setCustomersError(null);
    setSalesOpportunities([]);
    setTasks([]);
    setQuotations([]);
    setSalesOrders([]);
    setInvoices([]);
    setProformas([]);
    setReceipts([]);
    setDeliveryNotes([]);
    setCampaigns([]);
    setPurchaseStocks([]);
    setSuppliers([]);
    setPurchaseOrders([]);
    setStockTransfers([]);
    setRbacRules([]);
    resetWorkerMockCaches();
    resetAdminMockCache();
  };

  const dispatchLocalOnly = (eventName?: string) => {
    if (typeof window === 'undefined' || !eventName) return;
    window.dispatchEvent(new Event(eventName));
  };

  const emitUpdate = (eventName?: string) => {
    if (typeof window === 'undefined' || !eventName) return;
    broadcastCrmEvent(eventName);
  };

  // Authoritative fetch of users strictly from Cloudflare D1 (/api/users)
  const fetchAuthoritativeUsers = async (force = false) => {
    if (isFetchingUsersRef.current && !force) return;
    if (isPublicAuthRoute() || !hasAuthenticatedSession()) return;
    const myEpoch = sessionEpochRef.current;
    isFetchingUsersRef.current = true;
    try {
      const res = await userApiService.getUsers({ limit: 100 });
      if (sessionEpochRef.current !== myEpoch) return;
      if (res && res.success && Array.isArray(res.users)) {
        const activeServerUsers = res.users.filter(
          (u) => u.is_active === 1 || u.is_active === true
        );

        const mappedUsers: CrmUser[] = activeServerUsers.map((u) => {
          const isSuperAdmin = u.role === 'SUPER_ADMIN';
          const isAdmin = u.role === 'ADMIN' || isSuperAdmin;
          const isManager = u.role === 'MANAGER';
          const roleStr: UserRole = isSuperAdmin
            ? 'Super Admin'
            : isAdmin
              ? 'Admin'
              : isManager
                ? 'Manager'
                : 'Employee';

          return {
            id: u.id,
            name: u.full_name,
            email: u.email,
            role: roleStr,
            phone: u.phone || '+971 50 123 4567',
            department: u.department || 'General',
            position: u.position || u.designation || undefined,
            status: 'Active',
            lastLogin: 'Active now',
            avatar: u.avatar_image || '',
          };
        });

        setUsers(mappedUsers);
      }
    } catch (err: any) {
      if (err?.status !== 401 && err?.statusCode !== 401) {
        console.warn('[EnterpriseCrmContext] Authoritative users fetch failed:', err);
      }
    } finally {
      if (sessionEpochRef.current === myEpoch) {
        isFetchingUsersRef.current = false;
      }
    }
  };

  const refreshSliceByDomain = async (domain: string, myEpoch: number) => {
    const stale = () => sessionEpochRef.current !== myEpoch || !hasAuthenticatedSession();
    try {
      switch (domain) {
        case 'leads': {
          const res = await leadApiService.getLeads({ limit: 100 });
          if (!stale() && res && Array.isArray(res.leads)) {
            setLeads(res.leads);
            setLeadsError(null);
          }
          break;
        }
        case 'customers': {
          const res = await customerApiService.getCustomers({ limit: 100 });
          if (!stale() && res && Array.isArray(res.customers)) {
            setCustomers(res.customers);
            setCustomersError(null);
          }
          break;
        }
        case 'opportunities': {
          const res = await opportunityApiService.getOpportunities({ limit: 100 });
          if (!stale() && res && Array.isArray(res.opportunities)) setSalesOpportunities(res.opportunities);
          break;
        }
        case 'tasks': {
          const res = await taskApiService.getTasks({ limit: 100 });
          if (!stale() && res && Array.isArray(res.tasks)) setTasks(res.tasks);
          break;
        }
        case 'quotations': {
          const res = await quotationApiService.getQuotations({ limit: 100 });
          if (!stale() && res && Array.isArray(res.quotations)) setQuotations(res.quotations);
          break;
        }
        case 'orders': {
          const res = await salesOrderApiService.getSalesOrders({ limit: 100 });
          if (!stale() && res && Array.isArray(res.orders)) setSalesOrders(res.orders);
          break;
        }
        case 'invoices': {
          const res = await invoiceApiService.getInvoices({ limit: 100 });
          if (!stale() && res && Array.isArray(res.invoices)) setInvoices(res.invoices);
          break;
        }
        case 'proformas': {
          const res = await proformaApiService.getProformas({ limit: 100 });
          if (!stale() && res && Array.isArray(res.proformas)) setProformas(res.proformas);
          break;
        }
        case 'receipts': {
          const res = await receiptApiService.getReceipts({ limit: 100 });
          if (!stale() && res && Array.isArray(res.receipts)) setReceipts(res.receipts);
          break;
        }
        case 'deliveryNotes': {
          const res = await deliveryNoteApiService.getDeliveryNotes({ limit: 100 });
          if (!stale() && res && Array.isArray(res.deliveryNotes)) setDeliveryNotes(res.deliveryNotes);
          break;
        }
        case 'inventory': {
          const res = await crmInventoryApiService.getInventory({ limit: 100 });
          if (!stale() && res && Array.isArray(res.purchaseStocks)) setPurchaseStocks(res.purchaseStocks);
          break;
        }
        case 'suppliers': {
          const res = await supplierApiService.getSuppliers({ limit: 100 });
          if (!stale() && res && Array.isArray(res.suppliers)) setSuppliers(res.suppliers);
          break;
        }
        case 'purchaseOrders': {
          const res = await purchaseOrderApiService.getPurchaseOrders({ limit: 100 });
          if (!stale() && res && Array.isArray(res.orders)) setPurchaseOrders(res.orders);
          break;
        }
        case 'stockTransfers': {
          const res = await stockTransferApiService.getStockTransfers({ limit: 100 });
          if (!stale() && res && Array.isArray(res.transfers)) setStockTransfers(res.transfers);
          break;
        }
        case 'campaigns': {
          const list = await campaignApiService.getCampaigns();
          if (!stale() && Array.isArray(list)) setCampaigns(list);
          break;
        }
        case 'rbac': {
          const rules = await rbacApiService.getRules();
          if (!stale() && Array.isArray(rules)) setRbacRules(rules);
          break;
        }
        case 'users': {
          await fetchAuthoritativeUsers(true);
          break;
        }
      }
    } catch {
      // Resilient background sync: retain last valid state on transient error
    }
  };

  const loadAllDataFromDatabase = async (force = false) => {
    if (isFetchingDataRef.current && !force) return;
    if (isPublicAuthRoute() || !hasAuthenticatedSession()) return;
    const activeUser = authMockService.getCurrentUser();
    const activeUserId = activeUser?.id || null;
    if (!activeUserId) return;

    const myEpoch = sessionEpochRef.current;
    loadedForUserIdRef.current = activeUserId;
    isFetchingDataRef.current = true;
    const stale = () => sessionEpochRef.current !== myEpoch || !hasAuthenticatedSession();

    try {
      setIsLeadsLoading(true);
      setIsCustomersLoading(true);

      await Promise.allSettled([
        leadApiService
          .getLeads({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.leads)) {
              setLeads(res.leads);
              setLeadsError(null);
            }
          })
          .catch((err: unknown) => {
            if (!stale()) {
              const msg = err instanceof Error ? err.message : 'Failed to fetch leads from CRM database';
              setLeadsError(msg);
            }
          })
          .finally(() => {
            if (!stale()) setIsLeadsLoading(false);
          }),

        customerApiService
          .getCustomers({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.customers)) {
              setCustomers(res.customers);
              setCustomersError(null);
            }
          })
          .catch((err: unknown) => {
            if (!stale()) {
              const msg = err instanceof Error ? err.message : 'Failed to fetch customers from CRM database';
              setCustomersError(msg);
            }
          })
          .finally(() => {
            if (!stale()) setIsCustomersLoading(false);
          }),

        opportunityApiService
          .getOpportunities({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.opportunities)) setSalesOpportunities(res.opportunities);
          })
          .catch(() => {}),

        taskApiService
          .getTasks({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.tasks)) setTasks(res.tasks);
          })
          .catch(() => {}),

        quotationApiService
          .getQuotations({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.quotations)) setQuotations(res.quotations);
          })
          .catch(() => {}),

        salesOrderApiService
          .getSalesOrders({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.orders)) setSalesOrders(res.orders);
          })
          .catch(() => {}),

        invoiceApiService
          .getInvoices({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.invoices)) setInvoices(res.invoices);
          })
          .catch(() => {}),

        receiptApiService
          .getReceipts({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.receipts)) setReceipts(res.receipts);
          })
          .catch(() => {}),

        deliveryNoteApiService
          .getDeliveryNotes({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.deliveryNotes)) setDeliveryNotes(res.deliveryNotes);
          })
          .catch(() => {}),

        proformaApiService
          .getProformas({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.proformas)) setProformas(res.proformas);
          })
          .catch(() => {}),

        crmInventoryApiService
          .getInventory({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.purchaseStocks)) setPurchaseStocks(res.purchaseStocks);
          })
          .catch(() => {}),

        supplierApiService
          .getSuppliers({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.suppliers)) setSuppliers(res.suppliers);
          })
          .catch(() => {}),

        purchaseOrderApiService
          .getPurchaseOrders({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.orders)) setPurchaseOrders(res.orders);
          })
          .catch(() => {}),

        stockTransferApiService
          .getStockTransfers({ limit: 100 })
          .then((res) => {
            if (!stale() && res && Array.isArray(res.transfers)) setStockTransfers(res.transfers);
          })
          .catch(() => {}),

        campaignApiService
          .getCampaigns()
          .then((list) => {
            if (!stale() && Array.isArray(list)) setCampaigns(list);
          })
          .catch(() => {}),

        rbacApiService
          .getRules()
          .then((rules) => {
            if (!stale() && Array.isArray(rules)) setRbacRules(rules);
          })
          .catch(() => {}),

        syncApiService
          .getState()
          .then((syncRes) => {
            if (!stale() && syncRes?.success && syncRes.versions) {
              lastSyncVersionsRef.current = syncRes.versions;
            }
          })
          .catch(() => {}),
      ]);

      // Broadcast domain signals so standalone pages also refresh on user login/switch
      if (!stale()) {
        Object.values(DOMAIN_TO_EVENTS)
          .flat()
          .forEach((evt) => dispatchLocalOnly(evt));
      }
    } finally {
      if (sessionEpochRef.current === myEpoch) {
        isFetchingDataRef.current = false;
      }
    }
  };

  // Detect client-side route transition from /login into any protected CRM route or user account switch
  useEffect(() => {
    if (isPublicAuthRoute()) return;
    const activeUser = authMockService.getCurrentUser();
    if (!activeUser?.id) return;

    if (loadedForUserIdRef.current !== activeUser.id) {
      if (loadedForUserIdRef.current !== null) {
        clearAllData();
      }
      void loadAllDataFromDatabase(true);
      void fetchAuthoritativeUsers(true);
    }
  }, [pathname]);

  useEffect(() => {
    loadAllDataFromDatabase();
    fetchAuthoritativeUsers();

    let isLiveSyncInProgress = false;
    const syncActiveDataFromDatabase = async () => {
      if (isLiveSyncInProgress) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (isPublicAuthRoute() || !hasAuthenticatedSession()) return;

      const activeUser = authMockService.getCurrentUser();
      if (activeUser?.id && loadedForUserIdRef.current !== activeUser.id) {
        if (loadedForUserIdRef.current !== null) {
          clearAllData();
        }
        await loadAllDataFromDatabase(true);
        await fetchAuthoritativeUsers(true);
        return;
      }

      const myEpoch = sessionEpochRef.current;
      isLiveSyncInProgress = true;

      try {
        const syncRes = await syncApiService.getState();
        if (sessionEpochRef.current !== myEpoch || !hasAuthenticatedSession()) return;

        if (syncRes && syncRes.success && syncRes.versions) {
          const nextVersions = syncRes.versions;
          const prevVersions = lastSyncVersionsRef.current;
          lastSyncVersionsRef.current = nextVersions;

          if (!prevVersions) {
            return;
          }

          const changedDomains = Object.keys(nextVersions).filter(
            (domain) => (nextVersions[domain] || 0) > (prevVersions[domain] || 0)
          );

          if (changedDomains.length > 0) {
            await Promise.allSettled(
              changedDomains.map((domain) => refreshSliceByDomain(domain, myEpoch))
            );
            if (sessionEpochRef.current !== myEpoch) return;

            const eventsToEmit = new Set<string>();
            changedDomains.forEach((domain) => {
              (DOMAIN_TO_EVENTS[domain] || []).forEach((evt) => eventsToEmit.add(evt));
            });
            eventsToEmit.forEach((evt) => dispatchLocalOnly(evt));
          }
          return;
        }
      } catch {
        // Fallback when /api/sync/state is temporarily unavailable: periodic targeted sync
      } finally {
        isLiveSyncInProgress = false;
      }

      if (sessionEpochRef.current !== myEpoch || !hasAuthenticatedSession()) return;
      fallbackPollTickRef.current += 1;
      if (fallbackPollTickRef.current % 3 === 1) {
        await Promise.allSettled([
          fetchAuthoritativeUsers(),
          refreshSliceByDomain('leads', myEpoch),
          refreshSliceByDomain('customers', myEpoch),
          refreshSliceByDomain('tasks', myEpoch),
          refreshSliceByDomain('opportunities', myEpoch),
          refreshSliceByDomain('quotations', myEpoch),
          refreshSliceByDomain('orders', myEpoch),
          refreshSliceByDomain('purchaseOrders', myEpoch),
        ]);
      }
    };

    const pollTimer = setInterval(syncActiveDataFromDatabase, 4000);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        void syncActiveDataFromDatabase();
      }
    };
    const handleWindowFocus = () => {
      void syncActiveDataFromDatabase();
    };
    const handleOnline = () => {
      void syncActiveDataFromDatabase();
    };
    const handleAuthUpdate = () => {
      if (hasAuthenticatedSession()) {
        const activeUser = authMockService.getCurrentUser();
        if (loadedForUserIdRef.current !== (activeUser?.id || null)) {
          clearAllData();
        }
        void loadAllDataFromDatabase(true);
        void fetchAuthoritativeUsers(true);
      } else {
        clearAllData();
        setUsers([]);
      }
    };
    const handleUsersUpdate = () => {
      void fetchAuthoritativeUsers(true);
    };

    const unsubCrossTab = subscribeCrossTabSync((eventName) => {
      const myEpoch = sessionEpochRef.current;
      dispatchLocalOnly(eventName);
      Object.entries(DOMAIN_TO_EVENTS).forEach(([domain, evts]) => {
        if (evts.includes(eventName)) {
          void refreshSliceByDomain(domain, myEpoch);
        }
      });
    });

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('focus', handleWindowFocus);
      window.addEventListener('online', handleOnline);
      window.addEventListener('crm_auth_updated', handleAuthUpdate);
      window.addEventListener('crm_users_updated', handleUsersUpdate);
    }

    return () => {
      clearInterval(pollTimer);
      unsubCrossTab();
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      if (typeof window !== 'undefined') {
        window.removeEventListener('focus', handleWindowFocus);
        window.removeEventListener('online', handleOnline);
        window.removeEventListener('crm_auth_updated', handleAuthUpdate);
        window.removeEventListener('crm_users_updated', handleUsersUpdate);
      }
    };
  }, []);

  // =========================================================================
  // TASK HANDLERS (Strict D1)
  // =========================================================================
  const addTask = (taskData: Omit<CrmTask, 'id' | 'slNo'>) => {
    const uniqueId = `TSK-${Date.now().toString().slice(-4)}${Math.floor(100 + Math.random() * 900)}`;
    const creator = (taskData.assignedBy || taskData.createdBy || '').toLowerCase();
    const isShemin = creator.includes('shemin');
    const isLateTask = taskData.dueTime === '06:00 PM' || taskData.dueTime === '18:00';
    const newTask: CrmTask = {
      ...taskData,
      id: uniqueId,
      slNo: tasks.length + 1,
      createdAt: (taskData as any).createdAt || new Date().toISOString(),
      progress: taskData.progress ?? 0,
      assignedEmployee: taskData.assignedEmployee || taskData.assignee?.name,
      department: taskData.department || (isShemin ? 'Executive' : 'Operations Desk'),
      dueTime: isLateTask || !taskData.dueTime ? '10:00 AM' : taskData.dueTime,
    };
    const prevTasks = tasks;
    setTasks((prev) => [newTask, ...prev.filter((t) => t.id !== uniqueId)]);
    taskApiService
      .createTask(newTask)
      .then((res) => {
        if (res?.task) {
          setTasks((prev) => prev.map((t) => (t.id === uniqueId ? res.task : t)));
        }
        emitUpdate('crm_tasks_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createTask failed on D1:', err);
        setTasks(prevTasks);
      });
  };

  const createTask = (taskData: Partial<CrmTask> & { taskDetails: string }) => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const assigneeName = taskData.assignedEmployee || taskData.assignee?.name || 'Assigned Employee';
    const managerName = taskData.assignedBy || taskData.createdBy || 'shemin';
    const isShemin = managerName.toLowerCase().includes('shemin');
    const defaultRole = isShemin ? 'CEO' : 'Manager';
    const defaultDept = isShemin ? 'Executive' : 'Operations Desk';
    const uniqueId = taskData.id || `TSK-${Date.now().toString().slice(-4)}${Math.floor(100 + Math.random() * 900)}`;
    const isLateTask = taskData.dueTime === '06:00 PM' || taskData.dueTime === '18:00';

    const newTask: CrmTask = {
      description: '',
      customer: 'Client Facility',
      taskUnder: 'General Maintenance',
      taskType: 'Service Order',
      dueDate: new Date().toISOString().split('T')[0],
      dueTime: isLateTask || !taskData.dueTime ? '10:00 AM' : taskData.dueTime,
      priority: 'Normal',
      assignedEmployee: assigneeName,
      assignedBy: managerName,
      createdBy: managerName,
      department: taskData.department || defaultDept,
      assignee: {
        name: assigneeName,
        role: 'Employee',
        avatar: undefined,
      },
      ...taskData,
      id: uniqueId,
      slNo: tasks.length + 1,
      status: taskData.status || 'Assigned',
      progress: taskData.progress || 0,
      createdAt: new Date().toISOString(),
      history: [
        {
          id: `log-${Date.now()}`,
          timestamp: `${now} - ${new Date().toLocaleDateString()}`,
          user: managerName,
          userRole: defaultRole,
          action: 'Created & Assigned',
          note: `Task assigned to ${assigneeName}`,
        },
      ],
      comments: taskData.comments || [],
    };
    const prevTasks = tasks;
    setTasks((prev) => [newTask, ...prev.filter((t) => t.id !== uniqueId)]);
    taskApiService
      .createTask(newTask)
      .then((res) => {
        if (res?.task) {
          setTasks((prev) => prev.map((t) => (t.id === uniqueId ? res.task : t)));
        }
        emitUpdate('crm_tasks_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createTask failed on D1:', err);
        setTasks(prevTasks);
      });
    return newTask;
  };

  const assignTask = (taskId: string, employeeName: string, managerName = 'Operations Manager') => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          assignedEmployee: employeeName,
          assignee: { ...t.assignee, name: employeeName },
          status: 'Assigned',
          history: [
            ...(t.history || []),
            {
              id: `log-${Date.now()}`,
              timestamp: `${now} - ${new Date().toLocaleDateString()}`,
              user: managerName,
              userRole: 'Manager',
              action: 'Assigned',
              note: `Assigned to ${employeeName}`,
            },
          ],
        };
      })
    );
    taskApiService
      .updateTask(taskId, {
        assignedEmployee: employeeName,
        assignee: { name: employeeName },
        status: 'Assigned',
      })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] assignTask failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const acceptTask = (taskId: string, employeeName = 'Employee') => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'Accepted',
              history: [
                ...(t.history || []),
                {
                  id: `log-${Date.now()}`,
                  timestamp: `${now} - ${new Date().toLocaleDateString()}`,
                  user: employeeName,
                  userRole: 'Employee',
                  action: 'Accepted',
                  note: 'Employee accepted the task',
                },
              ],
            }
          : t
      )
    );
    taskApiService
      .updateTaskStatus(taskId, { status: 'Accepted', notes: `Accepted by ${employeeName}` })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] acceptTask failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const startTask = (taskId: string, employeeName = 'Employee') => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    const nextProgress = Math.max(existing?.progress || 0, 15);
    setTasks((prev) =>
      prev.map((t) => {
        if (t.id !== taskId) return t;
        return {
          ...t,
          status: 'In Progress',
          progress: nextProgress,
          history: [
            ...(t.history || []),
            {
              id: `log-${Date.now()}`,
              timestamp: `${now} - ${new Date().toLocaleDateString()}`,
              user: employeeName,
              userRole: 'Employee',
              action: 'Started',
              note: 'Work started on task',
            },
          ],
        };
      })
    );
    taskApiService
      .updateTaskStatus(taskId, { status: 'In Progress', progress: nextProgress, notes: 'Work started on task' })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] startTask failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const updateTaskProgress = (taskId: string, progress: number, employeeName = 'Employee', note?: string) => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    const nextStatus: TaskStatus = progress === 100 ? 'Completed' : 'In Progress';
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              progress,
              status: nextStatus,
              history: [
                ...(t.history || []),
                {
                  id: `log-${Date.now()}`,
                  timestamp: `${now} - ${new Date().toLocaleDateString()}`,
                  user: employeeName,
                  userRole: 'Employee',
                  action: 'Progress Update',
                  progress,
                  note: note || `Updated progress to ${progress}%`,
                },
              ],
            }
          : t
      )
    );
    taskApiService
      .updateTaskStatus(taskId, {
        status: nextStatus,
        progress,
        notes: note || `Updated progress to ${progress}%`,
      })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateTaskProgress failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const completeTask = (taskId: string, employeeName = 'Employee', notes?: string) => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'Completed',
              progress: 100,
              completedAt: new Date().toISOString(),
              history: [
                ...(t.history || []),
                {
                  id: `log-${Date.now()}`,
                  timestamp: `${now} - ${new Date().toLocaleDateString()}`,
                  user: employeeName,
                  userRole: 'Employee',
                  action: 'Completed',
                  note: notes || 'Task completed by employee',
                },
              ],
            }
          : t
      )
    );
    taskApiService
      .updateTaskStatus(taskId, {
        status: 'Completed',
        progress: 100,
        notes: notes || 'Task completed by employee',
      })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] completeTask failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const reviewTask = (taskId: string, managerName = 'Sales Manager', notes?: string) => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status: 'Reviewed',
              reviewedAt: new Date().toISOString(),
              reviewedBy: managerName,
              history: [
                ...(t.history || []),
                {
                  id: `log-${Date.now()}`,
                  timestamp: `${now} - ${new Date().toLocaleDateString()}`,
                  user: managerName,
                  userRole: 'Manager',
                  action: 'Reviewed',
                  note: notes || 'Manager approved & signed off on task completion',
                },
              ],
            }
          : t
      )
    );
    taskApiService
      .updateTaskStatus(taskId, {
        status: 'Reviewed',
        notes: notes || 'Manager approved & signed off on task completion',
      })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] reviewTask failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const addCommentToTask = (taskId: string, text: string, author = 'User', role = 'Employee') => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              comments: [
                ...(t.comments || []),
                { id: `cmt-${Date.now()}`, author, role, text, timestamp: `${now} - ${new Date().toLocaleDateString()}` },
              ],
              history: [
                ...(t.history || []),
                {
                  id: `log-${Date.now()}`,
                  timestamp: `${now} - ${new Date().toLocaleDateString()}`,
                  user: author,
                  userRole: role,
                  action: 'Comment Added',
                  note: text,
                },
              ],
            }
          : t
      )
    );
    taskApiService
      .addComment(taskId, text)
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] addComment failed:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const updateTaskStatusWorkflow = (taskId: string, status: TaskStatus, actor = 'User', role = 'Manager', note?: string) => {
    const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    const existing = tasks.find((t) => t.id === taskId);
    setTasks((prev) =>
      prev.map((t) =>
        t.id === taskId
          ? {
              ...t,
              status,
              history: [
                ...(t.history || []),
                {
                  id: `log-${Date.now()}`,
                  timestamp: `${now} - ${new Date().toLocaleDateString()}`,
                  user: actor,
                  userRole: role,
                  action: `Status: ${status}`,
                  note: note || `Status updated to ${status}`,
                },
              ],
            }
          : t
      )
    );
    taskApiService
      .updateTaskStatus(taskId, { status, notes: note })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateTaskStatusWorkflow failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === taskId ? existing : t)));
      });
  };

  const updateTask = (id: string, updated: Partial<CrmTask>) => {
    const enriched: Partial<CrmTask> = {
      ...updated,
      ...(updated.assignee?.name && !updated.assignedEmployee ? { assignedEmployee: updated.assignee.name } : {}),
      ...(updated.assignedEmployee && !updated.assignee ? { assignee: { name: updated.assignedEmployee } } : {}),
    };
    const existingTask = tasks.find((t) => t.id === id);
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, ...enriched } : t)));
    taskApiService
      .updateTask(id, enriched)
      .then((res) => {
        if (res?.task) setTasks((prev) => prev.map((t) => (t.id === id ? res.task : t)));
        emitUpdate('crm_tasks_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateTask failed on D1:', err);
        if (existingTask) setTasks((prev) => prev.map((t) => (t.id === id ? existingTask : t)));
      });
  };

  const toggleTaskStatus = (id: string) => {
    const existing = tasks.find((t) => t.id === id);
    const nextStatus: TaskStatus = existing?.status === 'Completed' ? 'Pending' : 'Completed';
    setTasks((prev) => prev.map((t) => (t.id === id ? { ...t, status: nextStatus } : t)));
    taskApiService
      .updateTaskStatus(id, { status: nextStatus })
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] toggleTaskStatus failed on D1:', err);
        if (existing) setTasks((prev) => prev.map((t) => (t.id === id ? existing : t)));
      });
  };

  const deleteTask = (id: string) => {
    const prevTasks = tasks;
    setTasks((prev) => prev.filter((t) => t.id !== id));
    taskApiService
      .deleteTask(id)
      .then(() => emitUpdate('crm_tasks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteTask failed on D1:', err);
        setTasks(prevTasks);
      });
  };

  // =========================================================================
  // LEAD HANDLERS (Strict D1)
  // =========================================================================
  const refreshLeads = async (): Promise<void> => {
    setIsLeadsLoading(true);
    try {
      const res = await leadApiService.getLeads({ limit: 100 });
      if (res && Array.isArray(res.leads)) {
        setLeads(res.leads);
        setLeadsError(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch leads from CRM database';
      setLeadsError(msg);
    } finally {
      setIsLeadsLoading(false);
    }
  };

  const addLead = async (leadData: Omit<CrmLead, 'id' | 'slNo'>): Promise<CrmLead> => {
    const created = await leadApiService.createLead(leadData);
    setLeads((prev) => [created, ...prev.filter((l) => l.id !== created.id)]);
    emitUpdate('crm_leads_updated');
    await refreshLeads();
    if ((created as any)?.__autoCreatedCustomer) {
      refreshCustomers().catch(() => {});
    }
    return created;
  };

  const assignLead = async (
    leadId: string,
    employeeName: string,
    managerName = 'Sales Manager',
    ownerId?: string
  ): Promise<void> => {
    setLeads((prev) =>
      prev.map((l) =>
        l.id === leadId
          ? {
              ...l,
              assignedEmployee: employeeName,
              assignedManager: managerName,
              owner: employeeName,
              ownerId: ownerId || l.ownerId,
              leadAssigned: { name: employeeName, avatar: l.leadAssigned?.avatar },
              status: l.status === 'New' ? 'Qualified' : l.status,
              lastActivity: `Assigned to ${employeeName}`,
              lastActivityDate: new Date().toISOString().split('T')[0],
            }
          : l
      )
    );
    await leadApiService.updateLead(leadId, {
      assignedEmployee: employeeName,
      assignedManager: managerName,
      owner: employeeName,
      ownerId,
      lastActivity: `Assigned to ${employeeName}`,
    });
    emitUpdate('crm_leads_updated');
  };

  const updateLead = async (id: string, updated: Partial<CrmLead>): Promise<CrmLead | void> => {
    setLeads((prev) => prev.map((l) => (l.id === id ? { ...l, ...updated } : l)));
    const saved = await leadApiService.updateLead(id, updated);
    setLeads((prev) => prev.map((l) => (l.id === id ? saved : l)));
    emitUpdate('crm_leads_updated');
    return saved;
  };

  const updateLeadStatus = async (
    id: string,
    data: { status?: LeadStatus; rating?: LeadRating; comments?: string; addNote?: boolean }
  ): Promise<CrmLead | void> => {
    setLeads((prev) =>
      prev.map((l) =>
        l.id === id
          ? {
              ...l,
              status: data.status || l.status,
              rating: data.rating || l.rating,
              comments: data.comments !== undefined ? data.comments : l.comments,
              lastActivity: `Status updated to ${data.status || l.status}`,
              lastActivityDate: new Date().toISOString().split('T')[0],
            }
          : l
      )
    );
    const saved = await leadApiService.updateLeadStatus(id, data);
    setLeads((prev) => prev.map((l) => (l.id === id ? saved : l)));
    emitUpdate('crm_leads_updated');
    return saved;
  };

  const deleteLead = async (id: string): Promise<void> => {
    setLeads((prev) => prev.filter((l) => l.id !== id));
    await leadApiService.deleteLead(id);
    emitUpdate('crm_leads_updated');
  };

  // =========================================================================
  // CUSTOMER HANDLERS (Strict D1)
  // =========================================================================
  const refreshCustomers = async (): Promise<void> => {
    setIsCustomersLoading(true);
    try {
      const res = await customerApiService.getCustomers({ limit: 100 });
      if (res && Array.isArray(res.customers)) {
        setCustomers(res.customers);
        setCustomersError(null);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to fetch customers from CRM database';
      setCustomersError(msg);
    } finally {
      setIsCustomersLoading(false);
    }
  };

  const addCustomer = async (custData: Omit<CrmCustomer, 'id' | 'slNo'>): Promise<CrmCustomer | void> => {
    const created = await customerApiService.createCustomer(custData);
    setCustomers((prev) => [created, ...prev.filter((c) => c.id !== created.id)]);
    emitUpdate('crm_customers_updated');
    return created;
  };

  const assignCustomer = async (customerId: string, employeeName: string): Promise<void> => {
    const updated = await customerApiService.updateCustomer(customerId, {
      owner: employeeName,
      lastActivity: `Assigned to ${employeeName}`,
    });
    setCustomers((prev) =>
      prev.map((c) => (c.id === customerId || String(c.slNo) === customerId ? updated : c))
    );
    emitUpdate('crm_customers_updated');
  };

  const updateCustomer = async (id: string, updatedData: Partial<CrmCustomer>): Promise<CrmCustomer | void> => {
    const saved = await customerApiService.updateCustomer(id, updatedData);
    setCustomers((prev) => prev.map((c) => (c.id === id || String(c.slNo) === id ? saved : c)));
    emitUpdate('crm_customers_updated');
    return saved;
  };

  const deleteCustomer = async (id: string): Promise<void> => {
    setCustomers((prev) => prev.filter((c) => c.id !== id && String(c.slNo) !== id));
    await customerApiService.deleteCustomer(id);
    emitUpdate('crm_customers_updated');
  };

  // =========================================================================
  // OPPORTUNITY HANDLERS (Strict D1)
  // =========================================================================
  const addOpportunity = async (oppData: Omit<CrmSalesOpportunity, 'id' | 'createdAt'>): Promise<CrmSalesOpportunity | void> => {
    if (oppData.createdFromLeadId) {
      const existing = salesOpportunities.find((o) => o.createdFromLeadId === oppData.createdFromLeadId);
      if (existing) return existing;
    }

    const uniqueId = `opp-${Date.now()}`;
    const code = oppData.opportunityCode || `CTEQ#${Math.floor(7100 + Math.random() * 800)}`;
    const newOpp: CrmSalesOpportunity = {
      ...oppData,
      id: uniqueId,
      createdAt: new Date().toISOString().split('T')[0],
      opportunityCode: code,
    };
    setSalesOpportunities((prev) => [newOpp, ...prev]);

    try {
      const res = await opportunityApiService.createOpportunity(newOpp);
      const savedOpp = res?.opportunity
        ? {
            ...res.opportunity,
            opportunityCode: res.opportunity.opportunityCode || code,
          }
        : newOpp;

      if (res?.opportunity) {
        setSalesOpportunities((prev) =>
          prev.map((o) =>
            o.id === uniqueId
              ? { ...res.opportunity, opportunityCode: o.opportunityCode || res.opportunity.opportunityCode || code }
              : o
          )
        );
      }

      emitUpdate('crm_opportunities_updated');
      return savedOpp;
    } catch (err) {
      console.error('[EnterpriseCrmContext] createOpportunity failed on D1:', err);
      setSalesOpportunities((prev) => prev.filter((o) => o.id !== uniqueId));
      throw err;
    }
  };

  const updateOpportunity = async (id: string, updated: Partial<CrmSalesOpportunity>): Promise<CrmSalesOpportunity | void> => {
    const existing = salesOpportunities.find((o) => o.id === id);
    setSalesOpportunities((prev) => prev.map((o) => (o.id === id ? { ...o, ...updated } : o)));

    try {
      const savedOpp = await opportunityApiService.updateOpportunity(id, updated);
      if (savedOpp) {
        setSalesOpportunities((prev) => prev.map((o) => (o.id === id ? savedOpp : o)));
      }
      emitUpdate('crm_opportunities_updated');
      return savedOpp;
    } catch (err) {
      console.error('[EnterpriseCrmContext] updateOpportunity failed on D1:', err);
      if (existing) {
        setSalesOpportunities((prev) => prev.map((o) => (o.id === id ? existing : o)));
      }
      throw err;
    }
  };

  const updateOpportunityStage = async (id: string, newStage: DealStage) => {
    const existing = salesOpportunities.find((opp) => opp.id === id);
    setSalesOpportunities((prev) => prev.map((opp) => (opp.id === id ? { ...opp, stage: newStage } : opp)));

    try {
      await opportunityApiService.updateOpportunity(id, { stage: newStage });
      emitUpdate('crm_opportunities_updated');
    } catch (err) {
      console.error('[EnterpriseCrmContext] updateOpportunityStage failed on D1:', err);
      if (existing) {
        setSalesOpportunities((prev) => prev.map((opp) => (opp.id === id ? existing : opp)));
      }
    }
  };

  const deleteOpportunity = (id: string) => {
    const prevOpps = salesOpportunities;
    setSalesOpportunities((prev) => prev.filter((opp) => opp.id !== id));
    opportunityApiService
      .deleteOpportunity(id)
      .then(() => emitUpdate('crm_opportunities_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteOpportunity failed on D1:', err);
        setSalesOpportunities(prevOpps);
      });
  };

  // =========================================================================
  // QUOTATION HANDLERS (Strict D1)
  // =========================================================================
  const addQuotation = async (quoteData: Omit<CrmQuotation, 'id'>): Promise<CrmQuotation | void> => {
    const uniqueId = `quote-${Date.now()}`;
    const newQuote: CrmQuotation = {
      ...quoteData,
      id: uniqueId,
      quotationNumber: quoteData.quotationNumber || `QT-${Date.now().toString().slice(-4)}`,
    };
    setQuotations((prev) => [newQuote, ...prev]);

    try {
      const created = await quotationApiService.createQuotation(newQuote);
      const savedQuote = created || newQuote;
      if (created) {
        setQuotations((prev) => prev.map((q) => (q.id === uniqueId ? created : q)));
      }
      emitUpdate('crm_quotations_updated');
      return savedQuote;
    } catch (err) {
      console.error('[EnterpriseCrmContext] createQuotation failed on D1:', err);
      setQuotations((prev) => prev.filter((q) => q.id !== uniqueId));
      throw err;
    }
  };

  const updateQuotation = async (idOrObj: string | CrmQuotation, updated?: Partial<CrmQuotation>): Promise<CrmQuotation | void> => {
    const targetId = typeof idOrObj === 'object' && idOrObj !== null ? idOrObj.id : idOrObj;
    const targetPayload = typeof idOrObj === 'object' && idOrObj !== null ? idOrObj : updated || {};
    const existing = quotations.find((q) => q.id === targetId);

    setQuotations((prev) => prev.map((q) => (q.id === targetId ? { ...q, ...targetPayload, id: targetId } : q)));

    try {
      const savedQuote = await quotationApiService.updateQuotation(targetId, targetPayload);
      if (savedQuote) {
        setQuotations((prev) => prev.map((q) => (q.id === targetId ? savedQuote : q)));
      }
      emitUpdate('crm_quotations_updated');
      return savedQuote;
    } catch (err) {
      console.error('[EnterpriseCrmContext] updateQuotation failed on D1:', err);
      if (existing) {
        setQuotations((prev) => prev.map((q) => (q.id === targetId ? existing : q)));
      }
      throw err;
    }
  };

  const deleteQuotation = (id: string) => {
    const prevQuotes = quotations;
    setQuotations((prev) => prev.filter((q) => q.id !== id));
    quotationApiService
      .deleteQuotation(id)
      .then(() => emitUpdate('crm_quotations_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteQuotation failed on D1:', err);
        setQuotations(prevQuotes);
      });
  };

  const convertQuotationToSalesOrder = async (quotationId: string): Promise<CrmSalesOrder | null> => {
    const quote = quotations.find((q) => q.id === quotationId);
    if (!quote) return null;

    const existingOrder = salesOrders.find(
      (o) =>
        o.id === quote.convertedOrderId ||
        o.quotationRef === quote.quotationNumber ||
        (o as any).quotationId === quotationId
    );
    if (existingOrder || quote.convertedOrderId) {
      const match = existingOrder || salesOrders.find((o) => o.id === quote.convertedOrderId);
      if (match) return match;
    }

    const orderNumber = `SO-${Date.now().toString().slice(-4)}`;
    const uniqueOrderId = `ord-${Date.now()}`;
    const newOrder: CrmSalesOrder = {
      id: uniqueOrderId,
      slNo: salesOrders.length + 1,
      orderNumber,
      quotationRef: quote.quotationNumber,
      quotationId: quote.id,
      opportunityRef: quote.opportunityCode || '',
      customer: quote.customer,
      contactPerson: quote.contactPerson || '',
      orderDate: new Date().toISOString().split('T')[0],
      amount: quote.subtotal || quote.totalAmount || 0,
      vatAmount: quote.vatAmount || 0,
      totalAmount: quote.totalAmount || 0,
      status: 'Confirmed',
      assignedTo: quote.assignedTo || quote.owner || '',
      billingAddress: quote.billingAddress || '',
      shippingAddress: quote.shippingAddress || '',
      notes: quote.customerNotes || '',
      paymentTerms: quote.paymentTerms || '',
      deliveryTerms: quote.deliveryTerms || '',
      items: quote.items || [],
    };

    setSalesOrders((prev) => [newOrder, ...prev]);

    try {
      const orderRes = await salesOrderApiService.createSalesOrder({ ...newOrder, quotationId: quote.id });
      const savedOrder = orderRes?.order || newOrder;
      if (orderRes?.order) {
        setSalesOrders((prev) => prev.map((o) => (o.id === uniqueOrderId ? orderRes.order : o)));
      }

      const now = new Date().toISOString();
      setQuotations((prev) =>
        prev.map((q) =>
          q.id === quotationId
            ? {
                ...q,
                status: 'Converted' as const,
                salesOrderId: savedOrder.id,
                salesOrderNumber: savedOrder.orderNumber,
                convertedOrderId: savedOrder.id,
                convertedAt: now,
                history: [
                  ...(q.history || []),
                  {
                    id: `hist-${Date.now()}`,
                    action: `Converted to Sales Order ${savedOrder.orderNumber}`,
                    date: now,
                    user: 'System',
                    role: 'User',
                    remarks: `Generated Sales Order Ref: ${savedOrder.orderNumber}`,
                  },
                ],
              }
            : q
        )
      );

      await quotationApiService.updateQuotation(quote.id, {
        status: 'Converted',
        convertedOrderId: savedOrder.id,
        salesOrderNumber: savedOrder.orderNumber,
      });

      emitUpdate('crm_orders_updated');
      emitUpdate('crm_quotations_updated');
      return savedOrder;
    } catch (err) {
      console.error('[EnterpriseCrmContext] convertQuotationToSalesOrder failed on D1:', err);
      setSalesOrders((prev) => prev.filter((o) => o.id !== uniqueOrderId));
      throw err;
    }
  };

  // =========================================================================
  // SALES ORDER HANDLERS (Strict D1)
  // =========================================================================
  const addSalesOrder = async (orderData: Omit<CrmSalesOrder, 'id'>): Promise<CrmSalesOrder | void> => {
    const uniqueId = `ord-${Date.now()}`;
    const newOrder: CrmSalesOrder = {
      ...orderData,
      id: uniqueId,
      orderNumber: orderData.orderNumber || `SO-${Date.now().toString().slice(-4)}`,
    };
    setSalesOrders((prev) => [newOrder, ...prev]);

    const custName = (orderData.customer || '').trim();
    if (custName) {
      setCustomers((prev) => {
        const exists = prev.some(
          (c) => (c.customerName || c.companyName || '').trim().toLowerCase() === custName.toLowerCase()
        );
        if (!exists) {
          const totalAmt = Number(orderData.totalAmount) || Number(orderData.amount) || 2100;
          const autoCust: CrmCustomer = {
            id: (orderData as any).customerId || `cust-${Date.now()}`,
            slNo: prev.length + 1,
            customerName: custName,
            companyName: custName,
            contactPerson: (orderData as any).pointOfContact || (orderData as any).contactPerson || custName,
            phone: (orderData as any).phone || '+971 50 123 4567',
            email: (orderData as any).email || `${custName.toLowerCase().replace(/[^a-z0-9]/g, '')}@cooltechcrm.com`,
            owner: orderData.owner || 'Tariq',
            status: 'Active',
            type: 'Customer',
            date: orderData.orderDate || new Date().toISOString().split('T')[0],
            createdDate: new Date().toISOString(),
            lastActivity: `Sales Order ${newOrder.orderNumber} placed`,
            companyGroup: 'Commercial Engineering',
            totalDeals: 1,
            totalSpend: totalAmt,
            outstanding: totalAmt,
            lastOrder: orderData.orderDate || 'Today',
            openEnquiries: 1,
            lastEnquiry: orderData.orderDate || 'Today',
          };
          customerApiService.createCustomer(autoCust).catch(() => {});
          return [autoCust, ...prev];
        }
        return prev;
      });
    }

    try {
      const res = await salesOrderApiService.createSalesOrder(newOrder);
      const savedOrder = res?.order || newOrder;
      if (res?.order) {
        setSalesOrders((prev) => prev.map((o) => (o.id === uniqueId ? res.order : o)));
      }

      if (!savedOrder.status || savedOrder.status === 'Pending') {
        notificationService.addLocalNotification({
          recipientId: 'arafath',
          recipientRole: 'sales_manager',
          title: 'Sales Order Awaiting Approval',
          message: `${savedOrder.owner || 'Sales Rep'} submitted Sales Order ${savedOrder.orderNumber} for ${savedOrder.customer}. Awaiting your commercial sign-off.`,
          type: 'approval',
          linkUrl: `/sales?tab=orders&viewOrder=${savedOrder.id}`,
          metadata: { orderId: savedOrder.id, orderNumber: savedOrder.orderNumber },
        });
      }

      emitUpdate('crm_sales_updated');
      emitUpdate('crm_notification_updated');
      return savedOrder;
    } catch (err) {
      console.error('[EnterpriseCrmContext] createSalesOrder failed on D1:', err);
      setSalesOrders((prev) => prev.filter((o) => o.id !== uniqueId));
      throw err;
    }
  };

  const updateSalesOrder = async (id: string, updated: Partial<CrmSalesOrder>): Promise<CrmSalesOrder | void> => {
    const existing = salesOrders.find((o) => o.id === id);
    setSalesOrders((prev) => prev.map((o) => (o.id === id ? { ...o, ...updated } : o)));

    try {
      const savedOrder = await salesOrderApiService.updateSalesOrder(id, updated);
      if (savedOrder) {
        setSalesOrders((prev) => prev.map((o) => (o.id === id ? savedOrder : o)));
      }

      if (updated.status === 'Approved') {
        notificationService.addLocalNotification({
          recipientId: (existing as any)?.ownerId || existing?.owner || 'tariq',
          recipientRole: 'sales',
          title: 'Sales Order Approved',
          message: `Sales Order ${existing?.orderNumber || id} for ${existing?.customer || 'Customer'} has been approved.`,
          type: 'approval',
          linkUrl: `/sales?tab=orders&viewOrder=${id}`,
          metadata: { orderId: id, orderNumber: existing?.orderNumber },
        });
      }

      emitUpdate('crm_sales_updated');
      emitUpdate('crm_notification_updated');
      return savedOrder;
    } catch (err) {
      console.error('[EnterpriseCrmContext] updateSalesOrder failed on D1:', err);
      if (existing) {
        setSalesOrders((prev) => prev.map((o) => (o.id === id ? existing : o)));
      }
      throw err;
    }
  };

  const deleteSalesOrder = (id: string) => {
    const prevOrders = salesOrders;
    setSalesOrders((prev) => prev.filter((o) => o.id !== id));
    salesOrderApiService
      .deleteSalesOrder(id)
      .then(() => emitUpdate('crm_orders_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteSalesOrder failed on D1:', err);
        setSalesOrders(prevOrders);
      });
  };

  // =========================================================================
  // INVOICE HANDLERS (Strict D1)
  // =========================================================================
  const addInvoice = (invData: Omit<CrmInvoice, 'id'>) => {
    const totalAmt = Number(invData.totalAmount) || Number(invData.amount) || 0;
    const paidAmt = Number(invData.paidAmount) || 0;
    const balanceAmt = Math.max(0, totalAmt - paidAmt);
    let derivedStatus = invData.status;
    if (!derivedStatus || derivedStatus === 'Pending' || derivedStatus === 'Unpaid') {
      if (paidAmt >= totalAmt && totalAmt > 0) derivedStatus = 'Paid';
      else if (paidAmt > 0 && paidAmt < totalAmt) derivedStatus = 'Partially Paid';
      else derivedStatus = 'Due';
    }

    const uniqueId = `inv-${Date.now()}`;
    const newInv: CrmInvoice = {
      ...invData,
      id: uniqueId,
      slNo: invData.slNo || invoices.length + 1,
      invoiceNumber: invData.invoiceNumber || `INV-${Date.now().toString().slice(-4)}`,
      paidAmount: paidAmt,
      balanceAmount: balanceAmt,
      status: derivedStatus,
    };
    setInvoices((prev) => [newInv, ...prev.filter((inv) => inv.id !== newInv.id)]);

    invoiceApiService
      .createInvoice(newInv)
      .then((created) => {
        if (created) {
          setInvoices((prev) => prev.map((inv) => (inv.id === uniqueId ? created : inv)));
        }
        emitUpdate('crm_invoices_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createInvoice failed on D1:', err);
        setInvoices((prev) => prev.filter((inv) => inv.id !== uniqueId));
      });
  };

  const updateInvoice = (id: string, updated: Partial<CrmInvoice>) => {
    const existing = invoices.find((inv) => inv.id === id);
    setInvoices((prev) =>
      prev.map((inv) => {
        if (inv.id !== id) return inv;
        const total =
          updated.totalAmount !== undefined
            ? Number(updated.totalAmount)
            : Number(inv.totalAmount) || Number(inv.amount) || 0;
        const paid = updated.paidAmount !== undefined ? Number(updated.paidAmount) : Number(inv.paidAmount || 0);
        const balance = Math.max(0, total - paid);
        let status = updated.status !== undefined ? updated.status : inv.status;
        if (updated.paidAmount !== undefined || updated.totalAmount !== undefined) {
          if (paid >= total && total > 0) status = 'Paid';
          else if (paid > 0 && paid < total) status = 'Partially Paid';
          else status = 'Due';
        }
        if (status === 'Unpaid') status = 'Due';

        return { ...inv, ...updated, id, paidAmount: paid, balanceAmount: balance, status };
      })
    );

    invoiceApiService
      .updateInvoice(id, updated)
      .then((saved) => {
        if (saved) setInvoices((prev) => prev.map((inv) => (inv.id === id ? saved : inv)));
        emitUpdate('crm_invoices_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateInvoice failed on D1:', err);
        if (existing) setInvoices((prev) => prev.map((inv) => (inv.id === id ? existing : inv)));
      });
  };

  const deleteInvoice = (id: string) => {
    const prevInvoices = invoices;
    setInvoices((prev) => prev.filter((inv) => inv.id !== id));
    invoiceApiService
      .deleteInvoice(id)
      .then(() => emitUpdate('crm_invoices_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteInvoice failed on D1:', err);
        setInvoices(prevInvoices);
      });
  };

  // =========================================================================
  // PROFORMA, RECEIPT, DELIVERY NOTE HANDLERS (Strict D1)
  // =========================================================================
  const addProforma = (piData: Omit<CrmProformaInvoice, 'id' | 'slNo'>) => {
    const newPi: CrmProformaInvoice = {
      ...piData,
      id: `pi_${Date.now()}`,
      slNo: proformas.length + 1,
      piNumber: piData.piNumber || `CTPI#${Date.now().toString().slice(-4)}`,
    };
    setProformas((prev) => [newPi, ...prev]);
    proformaApiService
      .createProforma(newPi)
      .then((res) => {
        if (res?.proforma) setProformas((prev) => prev.map((p) => (p.id === newPi.id ? res.proforma! : p)));
        emitUpdate('crm_proforma_invoices_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createProforma failed on D1:', err);
        setProformas((prev) => prev.filter((p) => p.id !== newPi.id));
      });
  };

  const updateProforma = (id: string, updatedFields: Partial<CrmProformaInvoice>) => {
    const existing = proformas.find((p) => p.id === id);
    setProformas((prev) => prev.map((p) => (p.id === id ? { ...p, ...updatedFields } : p)));
    proformaApiService
      .updateProforma(id, updatedFields)
      .then(() => emitUpdate('crm_proforma_invoices_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateProforma failed on D1:', err);
        if (existing) setProformas((prev) => prev.map((p) => (p.id === id ? existing : p)));
      });
  };

  const deleteProforma = (id: string) => {
    const prevList = proformas;
    setProformas((prev) => prev.filter((p) => p.id !== id));
    proformaApiService
      .deleteProforma(id)
      .then(() => emitUpdate('crm_proforma_invoices_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteProforma failed on D1:', err);
        setProformas(prevList);
      });
  };

  const addReceipt = (recData: Omit<CrmReceipt, 'id'>) => {
    const newRec: CrmReceipt = {
      ...recData,
      id: `rec-${Date.now()}`,
      receiptNumber: recData.receiptNumber || `REC-${Date.now().toString().slice(-4)}`,
    };
    setReceipts((prev) => [newRec, ...prev]);
    receiptApiService
      .createReceipt(newRec)
      .then((res) => {
        if (res?.receipt) setReceipts((prev) => prev.map((r) => (r.id === newRec.id ? res.receipt! : r)));
        emitUpdate('crm_receipts_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createReceipt failed on D1:', err);
        setReceipts((prev) => prev.filter((r) => r.id !== newRec.id));
      });
  };

  const updateReceipt = (id: string, updatedFields: Partial<CrmReceipt>) => {
    const existing = receipts.find((r) => r.id === id);
    setReceipts((prev) => prev.map((r) => (r.id === id ? { ...r, ...updatedFields } : r)));
    receiptApiService
      .updateReceipt(id, updatedFields)
      .then(() => emitUpdate('crm_receipts_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateReceipt failed on D1:', err);
        if (existing) setReceipts((prev) => prev.map((r) => (r.id === id ? existing : r)));
      });
  };

  const deleteReceipt = (id: string) => {
    const prevList = receipts;
    setReceipts((prev) => prev.filter((r) => r.id !== id));
    receiptApiService
      .deleteReceipt(id)
      .then(() => emitUpdate('crm_receipts_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteReceipt failed on D1:', err);
        setReceipts(prevList);
      });
  };

  const addDeliveryNote = (dnData: Omit<CrmDeliveryNote, 'id'>) => {
    const newDn: CrmDeliveryNote = {
      ...dnData,
      id: `dn-${Date.now()}`,
      deliveryNoteNumber: dnData.deliveryNoteNumber || `DN-${Date.now().toString().slice(-4)}`,
    };
    setDeliveryNotes((prev) => [newDn, ...prev]);
    deliveryNoteApiService
      .createDeliveryNote(newDn)
      .then((res) => {
        if (res?.deliveryNote) {
          setDeliveryNotes((prev) => prev.map((d) => (d.id === newDn.id ? res.deliveryNote! : d)));
        }
        emitUpdate('crm_delivery_notes_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createDeliveryNote failed on D1:', err);
        setDeliveryNotes((prev) => prev.filter((d) => d.id !== newDn.id));
      });
  };

  const updateDeliveryNote = (id: string, updatedFields: Partial<CrmDeliveryNote>) => {
    const existing = deliveryNotes.find((d) => d.id === id);
    setDeliveryNotes((prev) => prev.map((d) => (d.id === id ? { ...d, ...updatedFields } : d)));
    deliveryNoteApiService
      .updateDeliveryNote(id, updatedFields)
      .then(() => emitUpdate('crm_delivery_notes_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateDeliveryNote failed on D1:', err);
        if (existing) setDeliveryNotes((prev) => prev.map((d) => (d.id === id ? existing : d)));
      });
  };

  const deleteDeliveryNote = (id: string) => {
    const prevList = deliveryNotes;
    setDeliveryNotes((prev) => prev.filter((d) => d.id !== id));
    deliveryNoteApiService
      .deleteDeliveryNote(id)
      .then(() => emitUpdate('crm_delivery_notes_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteDeliveryNote failed on D1:', err);
        setDeliveryNotes(prevList);
      });
  };

  // =========================================================================
  // PROCUREMENT & INVENTORY HANDLERS (Strict D1)
  // =========================================================================
  const addStockItem = (itemData: Omit<CrmPurchaseStock, 'id' | 'slNo'>) => {
    const newItem: CrmPurchaseStock = {
      ...itemData,
      id: `stk-${Date.now()}`,
      slNo: purchaseStocks.length + 1,
    };
    setPurchaseStocks((prev) => [newItem, ...prev]);
    crmInventoryApiService
      .createInventoryItem({
        id: newItem.id,
        name: newItem.productName,
        code: newItem.sku,
        store: newItem.store,
        supplier: newItem.supplier,
        stock: newItem.quantity,
        purchaseRate: newItem.unitPrice,
      } as any)
      .then(() => emitUpdate('crm_stocks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createInventoryItem failed on D1:', err);
        setPurchaseStocks((prev) => prev.filter((s) => s.id !== newItem.id));
      });
  };

  const updateStockItem = (id: string, updated: Partial<CrmPurchaseStock>) => {
    const existing = purchaseStocks.find((s) => s.id === id);
    setPurchaseStocks((prev) => prev.map((s) => (s.id === id ? { ...s, ...updated } : s)));
    crmInventoryApiService
      .updateInventoryItem(id, {
        name: updated.productName,
        code: updated.sku,
        store: updated.store,
        stock: updated.quantity,
        purchaseRate: updated.unitPrice,
      } as any)
      .then(() => emitUpdate('crm_stocks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateInventoryItem failed on D1:', err);
        if (existing) setPurchaseStocks((prev) => prev.map((s) => (s.id === id ? existing : s)));
      });
  };

  const deleteStockItem = (id: string) => {
    const prevList = purchaseStocks;
    setPurchaseStocks((prev) => prev.filter((s) => s.id !== id));
    crmInventoryApiService
      .deleteInventoryItem(id)
      .then(() => emitUpdate('crm_stocks_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteInventoryItem failed on D1:', err);
        setPurchaseStocks(prevList);
      });
  };

  const addSupplier = (supData: Omit<CrmSupplier, 'id' | 'slNo'>) => {
    const supplierName = supData.supplierName || (supData as any).name || 'Unnamed Supplier';
    const newSup: CrmSupplier = {
      ...supData,
      id: (supData as any).id || `sup-${Date.now()}`,
      slNo: suppliers.length + 1,
      supplierName,
      name: (supData as any).name || supplierName,
      phone: supData.phone || (supData as any).contact || '',
    };
    setSuppliers((prev) => [newSup, ...prev]);
    supplierApiService
      .createSupplier(newSup)
      .then(() => emitUpdate('crm_suppliers_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createSupplier failed on D1:', err);
        setSuppliers((prev) => prev.filter((s) => s.id !== newSup.id));
      });
  };

  const updateSupplier = (id: string, updated: Partial<CrmSupplier>) => {
    const existing = suppliers.find((s) => s.id === id);
    setSuppliers((prev) => prev.map((s) => (s.id === id ? { ...s, ...updated } : s)));
    supplierApiService
      .updateSupplier(id, updated)
      .then(() => emitUpdate('crm_suppliers_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateSupplier failed on D1:', err);
        if (existing) setSuppliers((prev) => prev.map((s) => (s.id === id ? existing : s)));
      });
  };

  const deleteSupplier = (id: string) => {
    const prevList = suppliers;
    setSuppliers((prev) => prev.filter((s) => s.id !== id));
    supplierApiService
      .deleteSupplier(id)
      .then(() => emitUpdate('crm_suppliers_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteSupplier failed on D1:', err);
        setSuppliers(prevList);
      });
  };

  const addPurchaseOrder = (poData: Omit<CrmPurchaseOrder, 'id' | 'slNo'>) => {
    const existingPoNum = (poData as any).poNumber;
    const existingId = (poData as any).id;
    if (existingPoNum && purchaseOrders.some((p) => p.poNumber === existingPoNum)) return;
    if (existingId && purchaseOrders.some((p) => p.id === existingId)) return;

    const newPo: CrmPurchaseOrder = {
      ...poData,
      id: existingId || `po-${Date.now()}`,
      slNo: purchaseOrders.length + 1,
      approval: 'Waiting for Final Approval',
    };
    setPurchaseOrders((prev) => [newPo, ...prev.filter((p) => p.id !== newPo.id && p.poNumber !== newPo.poNumber)]);
    purchaseOrderApiService
      .createPurchaseOrder(newPo)
      .then((res) => {
        if (res?.order) {
          setPurchaseOrders((prev) => prev.map((p) => (p.id === newPo.id ? res.order! : p)));
        }
        emitUpdate('crm_purchase_orders_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createPurchaseOrder failed on D1:', err);
        setPurchaseOrders((prev) => prev.filter((p) => p.id !== newPo.id));
      });
  };

  const updatePurchaseOrder = (id: string, updated: Partial<CrmPurchaseOrder>) => {
    const existing = purchaseOrders.find((p) => p.id === id || p.poNumber === id);
    setPurchaseOrders((prev) => prev.map((p) => (p.id === id || p.poNumber === id ? { ...p, ...updated } : p)));
    purchaseOrderApiService
      .updatePurchaseOrder(id, updated)
      .then(() => emitUpdate('crm_purchase_orders_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updatePurchaseOrder failed on D1:', err);
        if (existing) {
          setPurchaseOrders((prev) => prev.map((p) => (p.id === id || p.poNumber === id ? existing : p)));
        }
      });
  };

  const deletePurchaseOrder = (id: string) => {
    const prevOrders = purchaseOrders;
    const matched = purchaseOrders.find((p) => p.id === id || p.poNumber === id);
    setPurchaseOrders((prev) => prev.filter((p) => p.id !== id && p.poNumber !== id));
    purchaseOrderApiService
      .deletePurchaseOrder(id)
      .then(() => emitUpdate('crm_purchase_orders_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deletePurchaseOrder failed on D1:', err);
        setPurchaseOrders(prevOrders);
      });
    if (matched?.poNumber && matched.poNumber !== id) {
      purchaseOrderApiService.deletePurchaseOrder(matched.poNumber).catch(() => {});
    }
  };

  const addStockTransfer = (stData: Omit<CrmStockTransfer, 'id' | 'slNo'>) => {
    const newSt: CrmStockTransfer = {
      ...stData,
      id: `st-${Date.now()}`,
      slNo: stockTransfers.length + 1,
    };
    setStockTransfers((prev) => [newSt, ...prev]);
    stockTransferApiService
      .createStockTransfer(newSt)
      .then(() => emitUpdate('crm_stock_transfers_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createStockTransfer failed on D1:', err);
        setStockTransfers((prev) => prev.filter((st) => st.id !== newSt.id));
      });
  };

  const deleteStockTransfer = (id: string) => {
    const prevList = stockTransfers;
    setStockTransfers((prev) => prev.filter((st) => st.id !== id));
    stockTransferApiService
      .deleteStockTransfer(id)
      .then(() => emitUpdate('crm_stock_transfers_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteStockTransfer failed on D1:', err);
        setStockTransfers(prevList);
      });
  };

  // =========================================================================
  // USER HANDLERS (Strict D1)
  // =========================================================================
  const addUser = (userData: Omit<CrmUser, 'id' | 'lastLogin'>) => {
    const newUser: CrmUser = {
      ...userData,
      id: `usr-${Date.now()}`,
      lastLogin: 'Never',
    };
    setUsers((prev) => [newUser, ...prev]);
  };

  const deleteUser = (id: string) => {
    const prevUsers = users;
    setUsers((prev) => prev.filter((u) => u.id !== id));
    userApiService
      .deleteUser(id)
      .then(() => emitUpdate('crm_users_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteUser failed on D1:', err);
        setUsers(prevUsers);
      });
  };

  // =========================================================================
  // CAMPAIGN HANDLERS (Strict D1 via /api/campaigns)
  // =========================================================================
  const addCampaign = (campaignData: Omit<CrmCampaign, 'id' | 'slNo'>) => {
    const newCmp: CrmCampaign = {
      ...campaignData,
      id: `cmp-${Date.now()}`,
      slNo: campaigns.length + 1,
    };
    setCampaigns((prev) => [newCmp, ...prev]);
    campaignApiService
      .createCampaign(newCmp)
      .then((created) => {
        if (created) setCampaigns((prev) => prev.map((c) => (c.id === newCmp.id ? created : c)));
        emitUpdate('crm_campaigns_updated');
      })
      .catch((err) => {
        console.error('[EnterpriseCrmContext] createCampaign failed on D1:', err);
        setCampaigns((prev) => prev.filter((c) => c.id !== newCmp.id));
      });
  };

  const updateCampaign = (id: string, updated: Partial<CrmCampaign>) => {
    const existing = campaigns.find((c) => c.id === id);
    setCampaigns((prev) => prev.map((c) => (c.id === id ? { ...c, ...updated } : c)));
    campaignApiService
      .updateCampaign(id, updated)
      .then(() => emitUpdate('crm_campaigns_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] updateCampaign failed on D1:', err);
        if (existing) setCampaigns((prev) => prev.map((c) => (c.id === id ? existing : c)));
      });
  };

  const toggleCampaignListing = (id: string) => {
    const existing = campaigns.find((c) => c.id === id);
    setCampaigns((prev) => prev.map((c) => (c.id === id ? { ...c, listing: !c.listing } : c)));
    campaignApiService
      .toggleListing(id)
      .then(() => emitUpdate('crm_campaigns_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] toggleCampaignListing failed on D1:', err);
        if (existing) setCampaigns((prev) => prev.map((c) => (c.id === id ? existing : c)));
      });
  };

  const deleteCampaign = (id: string) => {
    const prevCampaigns = campaigns;
    setCampaigns((prev) => prev.filter((c) => c.id !== id));
    campaignApiService
      .deleteCampaign(id)
      .then(() => emitUpdate('crm_campaigns_updated'))
      .catch((err) => {
        console.error('[EnterpriseCrmContext] deleteCampaign failed on D1:', err);
        setCampaigns(prevCampaigns);
      });
  };

  return (
    <EnterpriseCrmContext.Provider
      value={{
        currentRole,
        setCurrentRole,
        tasks,
        leads,
        customers,
        salesOpportunities,
        quotations,
        salesOrders,
        invoices,
        proformas,
        receipts,
        deliveryNotes,
        purchaseStocks,
        campaigns,
        users,
        rbacRules,
        globalSearch,
        setGlobalSearch,
        addTask,
        createTask,
        assignTask,
        acceptTask,
        startTask,
        updateTaskProgress,
        completeTask,
        reviewTask,
        addCommentToTask,
        updateTaskStatusWorkflow,
        updateTask,
        toggleTaskStatus,
        deleteTask,
        addLead,
        assignLead,
        updateLead,
        updateLeadStatus,
        deleteLead,
        isLeadsLoading,
        leadsError,
        refreshLeads,
        addCustomer,
        assignCustomer,
        updateCustomer,
        deleteCustomer,
        isCustomersLoading,
        customersError,
        refreshCustomers,
        addOpportunity,
        updateOpportunity,
        updateOpportunityStage,
        deleteOpportunity,
        addQuotation,
        updateQuotation,
        deleteQuotation,
        convertQuotationToSalesOrder,
        addSalesOrder,
        updateSalesOrder,
        deleteSalesOrder,
        addInvoice,
        updateInvoice,
        deleteInvoice,
        addProforma,
        updateProforma,
        deleteProforma,
        addReceipt,
        updateReceipt,
        deleteReceipt,
        addDeliveryNote,
        updateDeliveryNote,
        deleteDeliveryNote,
        addStockItem,
        updateStockItem,
        deleteStockItem,
        suppliers,
        purchaseOrders,
        stockTransfers,
        addSupplier,
        updateSupplier,
        deleteSupplier,
        addPurchaseOrder,
        updatePurchaseOrder,
        deletePurchaseOrder,
        addStockTransfer,
        deleteStockTransfer,
        addUser,
        deleteUser,
        refreshUsers: fetchAuthoritativeUsers,
        addCampaign,
        updateCampaign,
        toggleCampaignListing,
        deleteCampaign,
        clearAllData,
      }}
    >
      {children}
    </EnterpriseCrmContext.Provider>
  );
}

export function useEnterpriseCrm() {
  const context = useContext(EnterpriseCrmContext);
  if (!context) {
    throw new Error('useEnterpriseCrm must be used within EnterpriseCrmProvider');
  }
  return context;
}
