import {
  WorkerTask,
  WorkerShiftAttendance,
  WorkerMaterialRequest,
  WorkerTimesheetEntry,
  WorkerProfileData,
  WorkerTaskStatus,
} from '@/types/worker';

import { authMockService, MockAuthUser } from '@/services/authMockService';
import { workerApiService } from '@/services/workerApiService';
import { taskApiService } from '@/services/taskApiService';
import { appConfigApiService } from '@/services/extendedApiService';
import { broadcastCrmEvent } from '@/services/syncService';

const INITIAL_WORKER_TASKS: WorkerTask[] = [];
const INITIAL_MATERIAL_REQUESTS: WorkerMaterialRequest[] = [];
const INITIAL_TIMESHEET: WorkerTimesheetEntry[] = [];

let memTasks: WorkerTask[] = [...INITIAL_WORKER_TASKS];
let memRequests: WorkerMaterialRequest[] = [...INITIAL_MATERIAL_REQUESTS];
let memTimesheet: WorkerTimesheetEntry[] = [...INITIAL_TIMESHEET];
let memAttendance: WorkerShiftAttendance = {
  isClockedIn: false,
  clockInTime: '',
  activeDurationSeconds: 0,
  currentLocation: 'Downtown Dubai Depot & Field Unit',
  todayDate: new Date().toLocaleDateString('en-GB'),
  breakDurationMinutes: 0,
};
const memProfiles = new Map<string, WorkerProfileData>();
let backendHydrated = false;

export function resetWorkerMockCaches() {
  memTasks = [];
  memRequests = [];
  memTimesheet = [];
  memAttendance = {
    isClockedIn: false,
    clockInTime: '',
    activeDurationSeconds: 0,
    currentLocation: 'Downtown Dubai Depot & Field Unit',
    todayDate: new Date().toLocaleDateString('en-GB'),
    breakDurationMinutes: 0,
  };
  memProfiles.clear();
  backendHydrated = false;
}

function mapBackendTaskToWorkerTask(t: any): WorkerTask {
  return {
    id: t.id,
    taskNumber: t.id,
    title: t.taskDetails || t.title || `Task #${t.id}`,
    serviceType: t.taskType || 'Service Order',
    priority: (t.priority === 'Urgent' ? 'Urgent' : t.priority === 'High' ? 'High' : 'Normal') as any,
    status: (t.status === 'In Progress' ? 'In Progress' : t.status === 'Accepted' ? 'Accepted' : t.status === 'Completed' ? 'Completed' : 'Pending') as any,
    clientName: t.customer || t.taskUnder || 'Client Facility',
    clientCompany: t.customer || t.taskUnder || 'Client Facility',
    clientPhone: t.workerContact || '+971 50 123 4567',
    clientEmail: 'service@cooltechuae.com',
    address: t.location || t.siteLocation || t.description || 'Job Site Location',
    cityArea: t.department || 'Operations Desk',
    scheduledDate: t.dueDate || 'Today',
    scheduledTime: t.dueTime || '04:00 PM',
    assignedTime: t.createdAt || 'Today',
    estimatedHours: 2.0,
    assignedManager: t.assignedBy || t.createdBy || 'Manager',
    department: t.department || 'Operations Desk',
    description: t.description || t.taskDetails || '',
    checklist: t.checklist || [],
    partsUsed: t.partsUsed || [],
  };
}

function triggerWorkerHydration() {
  if (typeof window === 'undefined' || backendHydrated) return;
  backendHydrated = true;
  Promise.allSettled([
    taskApiService.getTasks(),
    workerApiService.getAttendance(),
    workerApiService.getMaterialRequests(),
    workerApiService.getTimesheets(),
  ]).then(([tasksRes, attRes, reqRes, tsRes]) => {
    if (tasksRes.status === 'fulfilled' && Array.isArray(tasksRes.value)) {
      memTasks = tasksRes.value.map(mapBackendTaskToWorkerTask);
    }
    if (attRes.status === 'fulfilled' && attRes.value) {
      memAttendance = { ...memAttendance, ...attRes.value };
    }
    if (reqRes.status === 'fulfilled' && Array.isArray(reqRes.value)) {
      memRequests = reqRes.value as WorkerMaterialRequest[];
    }
    if (tsRes.status === 'fulfilled' && Array.isArray(tsRes.value)) {
      memTimesheet = tsRes.value as WorkerTimesheetEntry[];
    }
    window.dispatchEvent(new Event('crm_worker_data_hydrated'));
  }).catch(() => {});
}

export const WORKER_PROFILE_DEFAULT: WorkerProfileData = {
  id: 'usr_worker_001',
  workerCode: 'EMP-1049',
  name: 'Employee',
  email: 'employee@cooltechuae.com',
  phone: '+971 50 123 4567',
  role: 'Technician',
  skillLevel: 'Field Service Specialist',
  department: 'Field HVAC Operations & Maintenance',
  assignedManager: 'Operations Manager',
  assignedVehicle: 'Toyota HiAce Service Van #07 (DXB 48291)',
  driverLicenseNumber: 'UAE-DXB-994821',
  emergencyContact: {
    name: 'Emergency Contact',
    relationship: 'Family Member',
    phone: '+971 50 987 6543',
  },
  metrics: {
    completedJobs: 0,
    onTimeRate: 100,
    averageRating: 5.0,
    hoursThisMonth: 0,
    safetyScore: 100,
  },
};

export const workerMockService = {
  // ── TASKS ──
  getTasks(): WorkerTask[] {
    triggerWorkerHydration();
    return memTasks;
  },

  getTaskById(id: string): WorkerTask | undefined {
    const tasks = this.getTasks();
    return tasks.find((t) => t.id === id || t.taskNumber === id);
  },

  updateTaskStatus(taskId: string, newStatus: WorkerTaskStatus, notes?: string): WorkerTask | null {
    const idx = memTasks.findIndex((t) => t.id === taskId || t.taskNumber === taskId);
    if (idx === -1) return null;

    memTasks[idx].status = newStatus;
    if (notes !== undefined) {
      memTasks[idx].technicianNotes = notes;
    }
    taskApiService
      .updateTaskStatus(taskId, { status: newStatus as any, notes })
      .then(() => broadcastCrmEvent('crm_tasks_updated'))
      .catch(() => {});
    return memTasks[idx];
  },

  updateTaskChecklist(taskId: string, checklistItemId: string, completed: boolean): WorkerTask | null {
    const idx = memTasks.findIndex((t) => t.id === taskId || t.taskNumber === taskId);
    if (idx === -1) return null;

    memTasks[idx].checklist = memTasks[idx].checklist.map((item) =>
      item.id === checklistItemId ? { ...item, completed } : item
    );
    appConfigApiService.setConfig(`cool_worker_task_meta_${taskId}`, {
      checklist: memTasks[idx].checklist,
      partsUsed: memTasks[idx].partsUsed,
    }, 'worker').catch(() => {});
    return memTasks[idx];
  },

  addPartUsed(taskId: string, part: { partCode: string; partName: string; quantity: number; unitCost: number }): WorkerTask | null {
    const idx = memTasks.findIndex((t) => t.id === taskId || t.taskNumber === taskId);
    if (idx === -1) return null;

    const newPart = {
      id: `p_${Date.now()}`,
      ...part,
    };
    memTasks[idx].partsUsed.push(newPart);
    appConfigApiService.setConfig(`cool_worker_task_meta_${taskId}`, {
      checklist: memTasks[idx].checklist,
      partsUsed: memTasks[idx].partsUsed,
    }, 'worker').catch(() => {});
    return memTasks[idx];
  },

  completeTaskWithSignOff(
    taskId: string,
    data: {
      customerSignedBy: string;
      customerSignature: string;
      notes: string;
      rating?: number;
      actualHoursSpent?: number;
    }
  ): WorkerTask | null {
    const idx = memTasks.findIndex((t) => t.id === taskId || t.taskNumber === taskId);
    if (idx === -1) return null;

    memTasks[idx].status = 'Completed';
    memTasks[idx].customerSignedBy = data.customerSignedBy;
    memTasks[idx].customerSignature = data.customerSignature;
    memTasks[idx].technicianNotes = data.notes;
    memTasks[idx].rating = data.rating || 5;
    memTasks[idx].actualHoursSpent = data.actualHoursSpent || memTasks[idx].estimatedHours;
    memTasks[idx].signedAt = new Date().toISOString().replace('T', ' ').slice(0, 16);

    taskApiService.updateTaskStatus(taskId, {
      status: 'Completed',
      notes: data.notes,
      customerSignature: data.customerSignature,
      customerSignedBy: data.customerSignedBy,
      rating: data.rating,
    })
      .then(() => broadcastCrmEvent('crm_tasks_updated'))
      .catch(() => {});
    return memTasks[idx];
  },

  // ── ATTENDANCE & LIVE CLOCK-IN ──
  getAttendance(): WorkerShiftAttendance {
    triggerWorkerHydration();
    return memAttendance;
  },

  toggleClockIn(): WorkerShiftAttendance {
    const current = this.getAttendance();
    const now = new Date();
    const timeStr = now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    const updated: WorkerShiftAttendance = {
      ...current,
      isClockedIn: !current.isClockedIn,
      clockInTime: !current.isClockedIn ? timeStr : current.clockInTime,
      clockOutTime: current.isClockedIn ? timeStr : undefined,
    };

    memAttendance = updated;
    if (updated.isClockedIn) {
      workerApiService.clockIn(current.currentLocation).then(() => broadcastCrmEvent('crm_worker_updated')).catch(() => {});
    } else {
      workerApiService.clockOut().then(() => broadcastCrmEvent('crm_worker_updated')).catch(() => {});
    }
    return updated;
  },

  // ── MATERIAL REQUESTS ──
  getMaterialRequests(): WorkerMaterialRequest[] {
    triggerWorkerHydration();
    return memRequests;
  },

  createMaterialRequest(request: Omit<WorkerMaterialRequest, 'id' | 'requestNumber' | 'requestedAt' | 'status'>): WorkerMaterialRequest {
    const newReq: WorkerMaterialRequest = {
      id: `req_${Date.now()}`,
      requestNumber: `REQ-${Math.floor(1000 + Math.random() * 9000)}`,
      requestedAt: new Date().toISOString().replace('T', ' ').slice(0, 16),
      status: 'Pending Approval',
      ...request,
    };

    memRequests = [newReq, ...memRequests];
    workerApiService
      .createMaterialRequest(request)
      .then(() => {
        broadcastCrmEvent('crm_worker_updated');
        broadcastCrmEvent('crm_msrf_updated');
      })
      .catch(() => {});
    return newReq;
  },

  // ── TIMESHEET ──
  getTimesheet(): WorkerTimesheetEntry[] {
    triggerWorkerHydration();
    return memTimesheet;
  },

  addTimesheetEntry(entry: Omit<WorkerTimesheetEntry, 'id' | 'status'>): WorkerTimesheetEntry {
    const newEntry: WorkerTimesheetEntry = {
      id: `ts_${Date.now()}`,
      status: 'Submitted',
      ...entry,
    };
    memTimesheet = [newEntry, ...memTimesheet];
    workerApiService
      .addTimesheetEntry(entry)
      .then(() => broadcastCrmEvent('crm_worker_updated'))
      .catch(() => {});
    return newEntry;
  },

  deleteTimesheetEntry(id: string): void {
    memTimesheet = memTimesheet.filter((e) => e.id !== id);
  },

  // ── PROFILE ──
  getProfile(currentUser?: MockAuthUser | null): WorkerProfileData {
    const authUser = currentUser || (typeof window !== 'undefined' ? authMockService.getCurrentUser() : null);
    const userId = authUser?.id || 'default_worker';

    const defaultData: WorkerProfileData = {
      id: authUser?.id || 'usr_worker_001',
      workerCode: authUser?.id ? `EMP-${authUser.id.replace(/\D/g, '').slice(-4) || '1049'}` : 'EMP-1049',
      name: authUser?.name || 'Employee',
      email: authUser?.email || 'employee@cooltechuae.com',
      phone: '+971 50 123 4567',
      role: authUser?.role || 'Technician',
      skillLevel: authUser?.designation || 'Field Service Specialist',
      department: authUser?.department || 'Field HVAC Operations & Maintenance',
      assignedManager: authUser?.managerType || 'Operations Manager',
      assignedVehicle: 'Toyota HiAce Service Van #07 (DXB 48291)',
      driverLicenseNumber: 'UAE-DXB-994821',
      emergencyContact: {
        name: 'Emergency Contact',
        relationship: 'Family Member',
        phone: '+971 50 987 6543',
      },
      metrics: {
        completedJobs: 0,
        onTimeRate: 100,
        averageRating: 5.0,
        hoursThisMonth: 0,
        safetyScore: 100,
      },
    };

    const cached = memProfiles.get(userId);
    if (cached) {
      if (authUser?.name) cached.name = authUser.name;
      if (authUser?.email) cached.email = authUser.email;
      if (authUser?.designation) cached.skillLevel = authUser.designation;
      if (authUser?.department) cached.department = authUser.department;
      return cached;
    }

    memProfiles.set(userId, defaultData);
    if (typeof window !== 'undefined') {
      appConfigApiService.getConfig<WorkerProfileData>(`cool_worker_profile_${userId}`).then((remote) => {
        if (remote) {
          memProfiles.set(userId, { ...defaultData, ...remote });
          window.dispatchEvent(new Event('crm_worker_data_hydrated'));
        }
      }).catch(() => {});
    }
    return defaultData;
  },

  updateProfile(updates: Partial<WorkerProfileData>, userId?: string): WorkerProfileData {
    const current = this.getProfile();
    const id = userId || current.id || 'default_worker';
    const updated: WorkerProfileData = { ...current, ...updates };
    memProfiles.set(id, updated);
    if (typeof window !== 'undefined') {
      appConfigApiService.setConfig(`cool_worker_profile_${id}`, updated, 'worker').catch(() => {});
    }
    return updated;
  },
};
