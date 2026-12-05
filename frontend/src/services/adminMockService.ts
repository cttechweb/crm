/**
 * Admin Management Service
 * Provides reactive persistence in Cloudflare D1 via appConfigApiService & userApiService
 * designed for seamless 1:1 backend integration:
 * - POST /api/auth/login
 * - POST /api/admins
 * - GET /api/admins
 * - GET /api/admins/:id
 * - PUT /api/admins/:id
 * - PATCH /api/admins/:id/status
 * - DELETE /api/admins/:id
 */

import { appConfigApiService } from '@/services/extendedApiService';
import { userApiService } from '@/services/userApiService';

export type UserRole = 'super_admin' | 'admin' | 'manager' | 'employee' | 'worker';
export type AdminStatus = 'Active' | 'Inactive';

export interface AdminAccount {
  id: string;
  name: string;
  email: string;
  username: string;
  password?: string;
  phone: string;
  role: 'Admin';
  organizationId: string;
  organizationName: string;
  status: AdminStatus;
  avatar?: string;
  designation: string;
  department: string;
  createdAt: string;
  updatedAt: string;
}

export interface AdminListParams {
  search?: string;
  status?: string;
  page?: number;
  limit?: number;
}

export interface AdminListResponse {
  admins: AdminAccount[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

// Initial Seed Admins
const INITIAL_ADMINS: AdminAccount[] = [
  {
    id: 'adm_shemin_001',
    name: 'Muhammed shemin',
    email: 'shemin@gmail.com',
    username: 'shemin',
    password: 'password@123',
    phone: '+971 50 123 4567',
    role: 'Admin',
    organizationId: 'org_cool_tech_001',
    organizationName: 'Cool Technologies LLC',
    status: 'Active',
    avatar: '/avatars/shemin.jpg',
    designation: 'Managing Director / Business Admin',
    department: 'Executive Operations',
    createdAt: '2026-01-15',
    updatedAt: '2026-10-01',
  },
];

const STORAGE_KEY = 'crm_admin_accounts_list';
let memAdmins: AdminAccount[] = [...INITIAL_ADMINS];
let memAdminsLoaded = false;

export function resetAdminMockCache() {
  memAdmins = [...INITIAL_ADMINS];
  memAdminsLoaded = false;
}

async function fetchStoredAdmins(): Promise<AdminAccount[]> {
  if (typeof window === 'undefined') return INITIAL_ADMINS;
  try {
    const remote = await appConfigApiService.getConfig<AdminAccount[]>(STORAGE_KEY);
    if (Array.isArray(remote) && remote.length > 0) {
      memAdmins = remote;
      memAdminsLoaded = true;
      return remote;
    }
    if (!memAdminsLoaded) {
      await appConfigApiService.setConfig(STORAGE_KEY, INITIAL_ADMINS, 'admins');
      memAdminsLoaded = true;
    }
    return memAdmins;
  } catch {
    return memAdmins;
  }
}

async function syncAdminsToD1Users(admins: AdminAccount[]): Promise<void> {
  try {
    const userListResp = await userApiService.getUsers({ limit: 500 });
    const existingUsers = userListResp.users || [];
    for (const admin of admins) {
      const existing = existingUsers.find(
        (u) => (u.email && u.email.toLowerCase() === admin.email.toLowerCase()) || u.id === admin.id
      );
      if (existing) {
        await userApiService.updateUser(existing.id, {
          full_name: admin.name,
          email: admin.email,
          role: 'ADMIN',
          designation: admin.designation || 'Admin',
          department: admin.department || 'Administration',
          phone: admin.phone || '+971 55 485 3829',
          is_active: admin.status === 'Active' ? 1 : 0,
        }).catch(() => {});
      } else {
        await userApiService.createUser({
          firebase_uid: admin.id || `crm_adm_${Date.now()}`,
          full_name: admin.name,
          email: admin.email,
          username: admin.username,
          role: 'ADMIN',
          designation: admin.designation || 'Admin',
          department: admin.department || 'Administration',
          phone: admin.phone || '+971 55 485 3829',
          is_active: admin.status === 'Active' ? 1 : 0,
        }).catch(() => {});
      }
    }
  } catch (err) {
    console.error('Failed to sync admins to D1 users:', err);
  }
}

async function saveStoredAdmins(admins: AdminAccount[]): Promise<void> {
  memAdmins = admins;
  memAdminsLoaded = true;
  if (typeof window === 'undefined') return;
  try {
    await appConfigApiService.setConfig(STORAGE_KEY, admins, 'admins');
    await syncAdminsToD1Users(admins);
    window.dispatchEvent(new Event('crm_admins_updated'));
    window.dispatchEvent(new Event('crm_users_updated'));
  } catch (err) {
    console.error('Failed to save admins to backend:', err);
  }
}

export const adminMockService = {
  /**
   * GET /api/admins
   * Retrieves paginated, filtered, and searched Admins list
   */
  async getAdmins(params: AdminListParams = {}): Promise<AdminListResponse> {
    const all = await fetchStoredAdmins();
    const search = (params.search || '').trim().toLowerCase();
    const status = params.status || 'All';
    const page = params.page || 1;
    const limit = params.limit || 10;

    const filtered = all.filter((admin) => {
      const matchesSearch =
        !search ||
        admin.name.toLowerCase().includes(search) ||
        admin.email.toLowerCase().includes(search) ||
        admin.username.toLowerCase().includes(search) ||
        admin.phone.toLowerCase().includes(search);

      const matchesStatus = status === 'All' || admin.status === status;

      return matchesSearch && matchesStatus;
    });

    const total = filtered.length;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const startIndex = (page - 1) * limit;
    const paginated = filtered.slice(startIndex, startIndex + limit);

    return {
      admins: paginated,
      total,
      page,
      limit,
      totalPages,
    };
  },

  /**
   * GET /api/admins/:id
   */
  async getAdminById(id: string): Promise<AdminAccount | null> {
    const all = await fetchStoredAdmins();
    return all.find((a) => a.id === id) || null;
  },

  /**
   * POST /api/admins
   * Creates a new Admin user with validation
   */
  async createAdmin(
    data: Omit<AdminAccount, 'id' | 'createdAt' | 'updatedAt' | 'role'>
  ): Promise<{ success: boolean; admin?: AdminAccount; error?: string }> {
    const all = await fetchStoredAdmins();

    // Check duplicate email or username
    const normalizedEmail = data.email.trim().toLowerCase();
    const normalizedUsername = data.username.trim().toLowerCase();

    const emailExists = all.some((a) => a.email.toLowerCase() === normalizedEmail);
    if (emailExists) {
      return { success: false, error: 'An admin with this email address already exists.' };
    }

    const usernameExists = all.some((a) => a.username.toLowerCase() === normalizedUsername);
    if (usernameExists) {
      return { success: false, error: 'An admin with this username already exists.' };
    }

    const now = new Date().toISOString().split('T')[0];
    const newAdmin: AdminAccount = {
      ...data,
      id: `adm_${Date.now()}`,
      role: 'Admin',
      email: normalizedEmail,
      username: normalizedUsername,
      createdAt: now,
      updatedAt: now,
    };

    const updatedList = [newAdmin, ...all];
    await saveStoredAdmins(updatedList);

    return { success: true, admin: newAdmin };
  },

  /**
   * PUT /api/admins/:id
   * Updates an existing Admin account
   */
  async updateAdmin(
    id: string,
    updates: Partial<Omit<AdminAccount, 'id' | 'role' | 'createdAt'>>
  ): Promise<{ success: boolean; admin?: AdminAccount; error?: string }> {
    const all = await fetchStoredAdmins();
    const index = all.findIndex((a) => a.id === id);

    if (index === -1) {
      return { success: false, error: 'Admin record not found.' };
    }

    const updatedRecord: AdminAccount = {
      ...all[index],
      ...updates,
      updatedAt: new Date().toISOString().split('T')[0],
    };

    all[index] = updatedRecord;
    await saveStoredAdmins(all);

    return { success: true, admin: updatedRecord };
  },

  /**
   * PATCH /api/admins/:id/status
   * Toggles an Admin between Active and Inactive
   */
  async toggleAdminStatus(id: string): Promise<{ success: boolean; newStatus?: AdminStatus; error?: string }> {
    const all = await fetchStoredAdmins();
    const target = all.find((a) => a.id === id);

    if (!target) {
      return { success: false, error: 'Admin record not found.' };
    }

    const newStatus: AdminStatus = target.status === 'Active' ? 'Inactive' : 'Active';
    target.status = newStatus;
    target.updatedAt = new Date().toISOString().split('T')[0];
    await saveStoredAdmins(all);

    return { success: true, newStatus };
  },

  /**
   * DELETE /api/admins/:id
   */
  async deleteAdmin(id: string): Promise<{ success: boolean; error?: string }> {
    const all = await fetchStoredAdmins();
    const filtered = all.filter((a) => a.id !== id);

    if (filtered.length === all.length) {
      return { success: false, error: 'Admin record not found.' };
    }

    await saveStoredAdmins(filtered);
    return { success: true };
  },

  /**
   * POST /api/auth/login
   * Authenticates using Email OR Username + Password
   */
  async login(
    identifier: string,
    password: string,
    rememberMe = false
  ): Promise<{ success: boolean; admin?: AdminAccount; role?: string; redirectUrl?: string; error?: string }> {
    await new Promise((res) => setTimeout(res, 450));

    const cleanIdentifier = identifier.trim().toLowerCase();
    const cleanPassword = password.trim();

    // Check Super Admin static fallback
    if (
      (cleanIdentifier === 'superadmin@gmail.com' || cleanIdentifier === 'superadmin') &&
      cleanPassword === 'super@123'
    ) {
      const superAdminUser = {
        id: 'usr_superadmin',
        name: 'Nafal',
        email: 'superadmin@gmail.com',
        username: 'superadmin',
        phone: '+971 50 123 4567',
        role: 'Admin' as const,
        position: 'CEO',
        organizationId: 'org_platform_root',
        organizationName: 'Global Platform',
        status: 'Active' as const,
        designation: 'CEO / Super Administrator',
        department: 'Platform Engineering',
        createdAt: '2026-01-01',
        updatedAt: '2026-09-25',
      };
      if (typeof window !== 'undefined') {
        localStorage.setItem(
          'cool_crm_auth',
          JSON.stringify({ authenticated: true, user: superAdminUser, role: 'super_admin', timestamp: Date.now() })
        );
      }
      return {
        success: true,
        admin: superAdminUser,
        role: 'super_admin',
        redirectUrl: '/dashboard',
      };
    }

    // Lookup in Dynamic Admin Accounts List
    const allAdmins = await fetchStoredAdmins();
    const match = allAdmins.find(
      (a) =>
        (a.email.toLowerCase() === cleanIdentifier || a.username.toLowerCase() === cleanIdentifier) &&
        a.password === cleanPassword
    );

    if (!match) {
      return {
        success: false,
        error: 'Invalid email/username or password. Please verify your credentials.',
      };
    }

    if (match.status === 'Inactive') {
      return {
        success: false,
        error: 'Your Admin account is currently inactive. Please contact the Super Administrator.',
      };
    }

    // Set active auth session
    if (typeof window !== 'undefined') {
      try {
        localStorage.setItem(
          'cool_crm_auth',
          JSON.stringify({
            authenticated: true,
            user: match,
            role: 'admin',
            rememberMe,
            timestamp: Date.now(),
          })
        );
      } catch (e) {
        console.error('Storage error:', e);
      }
    }

    return {
      success: true,
      admin: match,
      role: 'admin',
      redirectUrl: '/admin/dashboard',
    };
  },
};
