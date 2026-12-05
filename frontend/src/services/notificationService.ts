'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { apiClient } from '@/lib/apiClient';
import { MockAuthUser } from './authMockService';
import { broadcastCrmEvent } from './syncService';

export interface CrmNotification {
  id: string;
  recipientId?: string | null;
  recipientRole?: string | null;
  title: string;
  message: string;
  type: 'msrf' | 'shortage' | 'po' | 'grn' | 'approval' | 'closure' | 'stock_available' | 'info' | 'chat';
  linkUrl?: string | null;
  isRead: boolean;
  metadata?: any;
  createdAt: string;
}

export function syncChatNotifications(_currentUser: MockAuthUser | null) {
  // Chat unread notifications are fetched directly from backend D1 (/api/chat and /api/notifications)
}

function filterNotificationsForUser(combined: CrmNotification[], user: MockAuthUser | null): CrmNotification[] {
  const userId = user?.id || '';
  const userName = user?.name || '';
  const role = user?.role || '';
  const department = user?.department || '';

  const normalizedRole = role.toLowerCase();
  const normalizedDept = department.toLowerCase();
  const normalizedUserId = userId.toLowerCase();
  const normalizedUserName = userName.toLowerCase();
  const userPosition = (user?.position || '').toLowerCase();
  const userDesignation = (user?.designation || '').toLowerCase();
  const isAdmin = normalizedRole.includes('admin') || normalizedRole === 'super_admin';

  const isFinanceController =
    normalizedUserName === 'hamdan' ||
    userPosition.includes('finance') ||
    userDesignation.includes('finance') ||
    userPosition.includes('controller') ||
    userDesignation.includes('controller') ||
    normalizedDept.includes('finance') ||
    normalizedRole.includes('finance');

  const isCoo =
    normalizedUserName === 'coo' ||
    userPosition.includes('coo') ||
    userDesignation.includes('coo') ||
    userPosition.includes('chief operating officer') ||
    userDesignation.includes('chief operating officer') ||
    normalizedRole === 'coo';

  const isSalesManager =
    (normalizedRole.includes('manager') &&
      (normalizedDept.includes('sales') || userPosition.includes('sales') || userDesignation.includes('sales'))) ||
    normalizedRole === 'sales_manager' ||
    normalizedRole === 'manager' ||
    normalizedUserName === 'arafath';

  const filtered = combined.filter((n) => {
    const nRecId = (n.recipientId || '').toLowerCase();
    const nRecRole = (n.recipientRole || '').toLowerCase();

    const matchesUser =
      (normalizedUserId &&
        (nRecId === normalizedUserId || nRecId.includes(normalizedUserId) || normalizedUserId.includes(nRecId))) ||
      (normalizedUserName &&
        (nRecId === normalizedUserName || nRecId.includes(normalizedUserName) || normalizedUserName.includes(nRecId)));

    if (n.type === 'chat') {
      return Boolean(matchesUser || (!n.recipientId && isAdmin));
    }

    if (isAdmin) return true;
    if (!n.recipientId && !n.recipientRole) return true;

    const matchesRole =
      (normalizedRole &&
        (nRecRole === normalizedRole || nRecRole.includes(normalizedRole) || normalizedRole.includes(nRecRole))) ||
      (normalizedDept &&
        (nRecRole === normalizedDept || nRecRole.includes(normalizedDept) || normalizedDept.includes(nRecRole))) ||
      (isSalesManager && (nRecRole === 'sales_manager' || nRecRole === 'manager' || nRecRole.includes('sales')));

    const matchesFinance =
      isFinanceController &&
      (nRecRole.includes('finance') ||
        nRecRole.includes('controller') ||
        nRecId === 'hamdan' ||
        nRecId === 'finance_controller');

    const matchesCoo = isCoo && (nRecRole.includes('coo') || nRecId.includes('coo'));

    return Boolean(matchesUser || matchesRole || matchesFinance || matchesCoo);
  });

  filtered.sort((a, b) => new Date(b.createdAt || 0).getTime() - new Date(a.createdAt || 0).getTime());
  return filtered;
}

export const notificationService = {
  /**
   * Fetches live notifications targeted at the current authenticated user strictly from D1.
   */
  async getNotifications(user: MockAuthUser | null): Promise<{
    notifications: CrmNotification[];
    unreadCount: number;
  }> {
    if (!user) {
      return { notifications: [], unreadCount: 0 };
    }

    const params = new URLSearchParams();
    if (user.id) params.append('userId', user.id);
    if (user.name) params.append('userName', user.name);
    if (user.role) params.append('role', user.role);
    if (user.department) params.append('department', user.department);

    try {
      const res = await apiClient.get<{
        success: boolean;
        notifications: any[];
        unreadCount: number;
      }>(`/api/notifications?${params.toString()}`, { requireAuth: false });

      if (res.success && Array.isArray(res.notifications)) {
        const mapped: CrmNotification[] = res.notifications.map((n) => ({
          id: n.id,
          recipientId: n.recipient_id,
          recipientRole: n.recipient_role,
          title: n.title,
          message: n.message,
          type: n.type || 'info',
          linkUrl: n.link_url,
          isRead: Boolean(n.is_read),
          metadata: n.metadata ? (typeof n.metadata === 'string' ? JSON.parse(n.metadata) : n.metadata) : null,
          createdAt: n.created_at,
        }));

        const filtered = filterNotificationsForUser(mapped, user);
        return {
          notifications: filtered,
          unreadCount: filtered.filter((m) => !m.isRead).length,
        };
      }
    } catch (err) {
      console.warn('Backend notification fetch warning:', err);
    }

    return { notifications: [], unreadCount: 0 };
  },

  async markAsRead(id: string): Promise<boolean> {
    try {
      await apiClient.patch(`/api/notifications/${id}/read`, {}, { requireAuth: false });
    } catch (err) {
      console.warn('Failed to mark notification read on backend:', err);
    }
    if (typeof window !== 'undefined') {
      broadcastCrmEvent('crm_notification_updated');
    }
    return true;
  },

  async markAllAsRead(user: MockAuthUser | null, notificationIds?: string[]): Promise<boolean> {
    try {
      await apiClient.post(
        '/api/notifications/mark-all-read',
        {
          userId: user?.id,
          userName: user?.name,
          role: user?.role,
          department: user?.department,
          notificationIds,
        },
        { requireAuth: false }
      );
    } catch (err) {
      console.warn('Failed to mark all notifications read on backend:', err);
    }
    if (typeof window !== 'undefined') {
      broadcastCrmEvent('crm_notification_updated');
    }
    return true;
  },

  /**
   * Persists a notification directly to backend D1 and broadcasts UI refresh.
   */
  addLocalNotification(
    notif: Omit<CrmNotification, 'id' | 'createdAt' | 'isRead'> & {
      id?: string;
      createdAt?: string;
      isRead?: boolean;
    }
  ) {
    if (typeof window === 'undefined') return;
    if (notif.type === 'chat') {
      broadcastCrmEvent('crm_notification_updated');
      return;
    }

    apiClient
      .post(
        '/api/notifications',
        {
          recipientId: notif.recipientId || null,
          recipientRole: notif.recipientRole || null,
          title: notif.title,
          message: notif.message,
          type: notif.type,
          linkUrl: notif.linkUrl || null,
          metadata: notif.metadata
            ? typeof notif.metadata === 'string'
              ? notif.metadata
              : JSON.stringify(notif.metadata)
            : undefined,
        },
        { requireAuth: false }
      )
      .then(() => {
        broadcastCrmEvent('crm_notification_updated');
      })
      .catch((err) => {
        console.warn('[notificationService] Failed to persist notification to backend:', err);
      });
  },

  emitNotificationChange() {
    if (typeof window !== 'undefined') {
      broadcastCrmEvent('crm_notification_updated');
    }
  },
};

export function useCrmNotifications(currentUser: MockAuthUser | null) {
  const [notifications, setNotifications] = useState<CrmNotification[]>([]);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [loading, setLoading] = useState<boolean>(true);
  const isMountedRef = useRef(true);

  const refresh = useCallback(async () => {
    if (!currentUser) {
      if (isMountedRef.current) {
        setNotifications([]);
        setUnreadCount(0);
        setLoading(false);
      }
      return;
    }
    try {
      const data = await notificationService.getNotifications(currentUser);
      if (isMountedRef.current) {
        setNotifications(data.notifications);
        setUnreadCount(data.unreadCount);
      }
    } catch (err) {
      console.warn('Notification sync error:', err);
    } finally {
      if (isMountedRef.current) {
        setLoading(false);
      }
    }
  }, [currentUser]);

  useEffect(() => {
    isMountedRef.current = true;
    refresh();

    const handleUpdate = () => refresh();
    const handleChatRead = (e: Event) => {
      const convId = (e as CustomEvent)?.detail?.conversationId;
      setNotifications((prev) => {
        let changed = false;
        const updated = prev.map((n) => {
          if (
            !n.isRead &&
            (!convId || n.metadata?.conversationId === convId || (n.linkUrl && n.linkUrl.includes(convId)))
          ) {
            changed = true;
            return { ...n, isRead: true };
          }
          return n;
        });
        if (changed) {
          setUnreadCount(updated.filter((n) => !n.isRead).length);
          return updated;
        }
        return prev;
      });
    };

    const handleChatMessage = () => {
      refresh();
    };

    window.addEventListener('crm_notification_updated', handleUpdate);
    window.addEventListener('crm_msrf_updated', handleUpdate);
    window.addEventListener('crm_orders_updated', handleUpdate);
    window.addEventListener('crm_purchase_orders_updated', handleUpdate);
    window.addEventListener('crm_auth_updated', handleUpdate);
    window.addEventListener('cooltech_chat_read_updated', handleChatRead);
    window.addEventListener('cooltech_chat_message_received', handleChatMessage);

    const interval = setInterval(refresh, 25000);

    return () => {
      isMountedRef.current = false;
      window.removeEventListener('crm_notification_updated', handleUpdate);
      window.removeEventListener('crm_msrf_updated', handleUpdate);
      window.removeEventListener('crm_orders_updated', handleUpdate);
      window.removeEventListener('crm_purchase_orders_updated', handleUpdate);
      window.removeEventListener('crm_auth_updated', handleUpdate);
      window.removeEventListener('cooltech_chat_read_updated', handleChatRead);
      window.removeEventListener('cooltech_chat_message_received', handleChatMessage);
      clearInterval(interval);
    };
  }, [refresh]);

  const markAsRead = async (id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, isRead: true } : n)));
    setUnreadCount((prev) => Math.max(0, prev - 1));
    await notificationService.markAsRead(id);
  };

  const markAllAsRead = async () => {
    const ids = notifications.map((n) => n.id);
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
    setUnreadCount(0);
    await notificationService.markAllAsRead(currentUser, ids);
  };

  return {
    notifications,
    unreadCount,
    loading,
    refresh,
    markAsRead,
    markAllAsRead,
  };
}
