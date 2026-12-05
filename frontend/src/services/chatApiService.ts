/**
 * Live Chat API Service (Cool Technologies CRM)
 *
 * Strictly backed by Cloudflare D1 (/api/chat/*) and Cloudflare Durable Object WebSockets.
 * Zero business-data localStorage persistence; only reads active auth session (cool_crm_auth / crm_auth_user)
 * to identify the signed-in user.
 */

import { apiClient, validateAndGetBaseUrl } from '@/lib/apiClient';
import { auth } from '@/firebase/config';
import { getEmployeePhoto } from '@/data/mockEnterpriseData';
import type {
  ChatConversation,
  ChatMessage,
  ChatUser,
  ChatSocketEvent,
} from '@/types/chat';

let inMemoryColleagues: ChatUser[] = [];
const inMemoryMessages = new Map<string, ChatMessage[]>();
let activeChatSocket: WebSocket | null = null;

export function getAllCrmColleagues(): ChatUser[] {
  return inMemoryColleagues;
}

export function getDirectConversationId(userId1: string, userId2: string): string {
  const clean1 = String(userId1 || '').replace(/^usr_/, '');
  const clean2 = String(userId2 || '').replace(/^usr_/, '');
  const sorted = [clean1, clean2].sort();
  return `conv_dm_${sorted[0]}_${sorted[1]}`;
}

export function isExecutive(roleOrPos?: string, dept?: string): boolean {
  const r = (roleOrPos || '').toLowerCase();
  const d = (dept || '').toLowerCase();
  return (
    r.includes('ceo') ||
    r.includes('coo') ||
    r.includes('super_admin') ||
    r.includes('superadmin') ||
    r.includes('admin') ||
    d.includes('executive') ||
    d.includes('management')
  );
}

export function getScopedColleagues(currentUser: {
  id: string;
  name: string;
  role: string;
  department?: string;
  email?: string;
}): ChatUser[] {
  const cleanCurrentId = (currentUser.id || '').replace(/^usr_/, '').toLowerCase();
  const currentName = (currentUser.name || '').toLowerCase().trim();
  const currentEmail = (currentUser.email || '').toLowerCase().trim();

  return inMemoryColleagues.filter((c) => {
    const cleanCId = (c.id || '').replace(/^usr_/, '').toLowerCase();
    const cName = (c.name || '').toLowerCase().trim();
    const cEmail = (c.email || '').toLowerCase().trim();
    if (cleanCurrentId && cleanCId === cleanCurrentId) return false;
    if (currentEmail && cEmail && currentEmail === cEmail) return false;
    if (currentName && cName && currentName === cName) return false;
    return true;
  });
}

export function getScopedChannels(_currentUser: {
  id: string;
  name: string;
  role: string;
  department?: string;
}): ChatConversation[] {
  return [];
}

export function getLiveUserAvatar(name?: string, email?: string, id?: string): string {
  const cleanName = (name || '').trim().toLowerCase();
  const cleanEmail = (email || '').trim().toLowerCase();
  const cleanId = (id || '').trim();

  if (
    cleanName === 'shemin' ||
    cleanName.includes('shemin') ||
    cleanEmail.includes('shemin') ||
    cleanId === 'usr_superadmin_001'
  ) {
    return '/avatars/shemin.jpg';
  }

  if (
    cleanName === 'tariq' ||
    cleanName.includes('tariq') ||
    cleanEmail.includes('tariq') ||
    cleanId === 'usr_1792753099441' ||
    cleanId === 'usr_1793271379515'
  ) {
    return '/avatars/tariq.jpg';
  }

  const matched = inMemoryColleagues.find(
    (u) =>
      (cleanName && u.name?.toLowerCase().trim() === cleanName) ||
      (cleanEmail && u.email?.toLowerCase().trim() === cleanEmail) ||
      (cleanId && u.id === cleanId)
  );
  if (matched?.avatar && !matched.avatar.includes('unsplash.com') && !matched.avatar.includes('photo-')) {
    return matched.avatar;
  }

  try {
    const p = getEmployeePhoto(name);
    if (p && !p.includes('unsplash.com') && !p.includes('photo-')) return p;
  } catch {}

  return '';
}

function getSessionUser(): {
  id: string;
  name: string;
  role: string;
  department?: string;
  email?: string;
} {
  if (typeof window !== 'undefined') {
    try {
      const authRaw = localStorage.getItem('cool_crm_auth') || localStorage.getItem('crm_auth_user');
      if (authRaw) {
        const parsed = JSON.parse(authRaw);
        const u = parsed.user || parsed;
        return {
          id: String(u.id || u.uid || 'usr_current'),
          name: u.name || u.displayName || 'Team Member',
          role: u.position || u.designation || u.role || 'Staff',
          department: u.department || 'General',
          email: u.email || '',
        };
      }
    } catch {}
  }
  return { id: 'usr_current', name: 'Team Member', role: 'Staff' };
}

export const chatApiService = {
  /**
   * List active CRM colleagues strictly from Cloudflare D1 (/api/chat/users)
   */
  async getAvailableUsers(): Promise<ChatUser[]> {
    const res = await apiClient.get<{ success: boolean; users: ChatUser[] }>('/api/chat/users');
    const currentUser = getSessionUser();
    const list = (res?.users || []).map((u: any) => ({
      id: String(u.id),
      name: u.full_name || u.name || 'Team Member',
      email: u.email || '',
      role: u.position || u.designation || u.role || 'Staff',
      department: u.department || 'General',
      avatar: u.avatar_image || u.avatar || getLiveUserAvatar(u.full_name || u.name, u.email, u.id) || null,
      is_active: u.is_active ?? 1,
    }));
    inMemoryColleagues = list;
    return getScopedColleagues(currentUser);
  },

  /**
   * List all conversations accessible to the current user strictly from D1
   */
  async getConversations(): Promise<ChatConversation[]> {
    const res = await apiClient.get<{ success: boolean; conversations: ChatConversation[] }>(
      '/api/chat/conversations'
    );
    return res?.conversations || [];
  },

  /**
   * Get single conversation details & member roster strictly from D1
   */
  async getConversation(id: string): Promise<ChatConversation | null> {
    const res = await apiClient.get<{ success: boolean; conversation: ChatConversation }>(
      `/api/chat/conversations/${encodeURIComponent(id)}`
    );
    return res?.conversation || null;
  },

  /**
   * Start a direct conversation, create a group, or create a channel in D1
   */
  async createConversation(data: {
    type: 'direct' | 'group' | 'channel';
    target_user_id?: string;
    target_user_name?: string;
    target_user_role?: string;
    target_user_email?: string;
    title?: string;
    slug?: string;
    description?: string;
    is_private?: boolean | number;
    member_ids?: string[];
  }): Promise<{ conversation: ChatConversation; isExisting?: boolean }> {
    const res = await apiClient.post<{
      success: boolean;
      conversation: ChatConversation;
      is_existing?: boolean;
    }>('/api/chat/conversations', data);

    return {
      conversation: res.conversation,
      isExisting: res.is_existing,
    };
  },

  async addMember(conversationId: string, userId: string): Promise<boolean> {
    const res = await apiClient.post<{ success: boolean }>(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/members`,
      { user_id: userId }
    );
    return Boolean(res?.success);
  },

  async removeMember(conversationId: string, userId: string): Promise<boolean> {
    const res = await apiClient.delete<{ success: boolean }>(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/members/${encodeURIComponent(userId)}`
    );
    return Boolean(res?.success);
  },

  getLocalMessages(conversationId: string): ChatMessage[] {
    return inMemoryMessages.get(conversationId) || [];
  },

  /**
   * Fetch paginated messages for a conversation strictly from D1
   */
  async getMessages(
    conversationId: string,
    params: { limit?: number; before?: string } = {}
  ): Promise<{ messages: ChatMessage[]; hasMore: boolean }> {
    const res = await apiClient.get<{
      success: boolean;
      messages: ChatMessage[];
      has_more: boolean;
    }>(`/api/chat/conversations/${encodeURIComponent(conversationId)}/messages`, {
      params: {
        limit: params.limit || 50,
        before: params.before,
      },
    });

    const msgs = res?.messages || [];
    inMemoryMessages.set(conversationId, msgs);
    return {
      messages: msgs,
      hasMore: Boolean(res?.has_more),
    };
  },

  /**
   * Send a new message in a conversation directly to D1
   */
  async sendMessage(
    conversationId: string,
    payload: {
      message_text: string;
      attachments?: any[];
      message_type?: 'text' | 'file' | 'image';
    }
  ): Promise<ChatMessage> {
    const res = await apiClient.post<{ success: boolean; message: ChatMessage }>(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages`,
      payload
    );

    if (res?.message && typeof window !== 'undefined') {
      const prev = inMemoryMessages.get(conversationId) || [];
      inMemoryMessages.set(conversationId, [...prev, res.message]);
      window.dispatchEvent(new CustomEvent('cooltech_chat_message_received', { detail: res.message }));
    }
    return res.message;
  },

  async editMessage(conversationId: string, messageId: string, newText: string): Promise<ChatMessage> {
    const res = await apiClient.put<{ success: boolean; message: ChatMessage }>(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`,
      { message_text: newText }
    );
    return res.message;
  },

  async deleteMessage(conversationId: string, messageId: string): Promise<boolean> {
    const res = await apiClient.delete<{ success: boolean }>(
      `/api/chat/conversations/${encodeURIComponent(conversationId)}/messages/${encodeURIComponent(messageId)}`
    );
    return Boolean(res?.success);
  },

  async markRead(conversationId: string): Promise<boolean> {
    const currentUser = getSessionUser();
    try {
      await apiClient.post(`/api/chat/conversations/${encodeURIComponent(conversationId)}/read`, {});
    } catch {}
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cooltech_chat_read_updated', {
          detail: { conversationId, userId: currentUser.id },
        })
      );
      window.dispatchEvent(new Event('crm_notification_updated'));
    }
    return true;
  },

  async deleteConversation(conversationId: string): Promise<boolean> {
    const currentUser = getSessionUser();
    await apiClient.delete(`/api/chat/conversations/${encodeURIComponent(conversationId)}`);
    inMemoryMessages.delete(conversationId);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(
        new CustomEvent('cooltech_chat_conversation_deleted', {
          detail: { conversationId, userId: currentUser.id },
        })
      );
    }
    return true;
  },

  async getUnreadCount(): Promise<number> {
    try {
      const res = await apiClient.get<{ success: boolean; unread_count: number }>('/api/chat/unread');
      return Number(res?.unread_count || 0);
    } catch {
      return 0;
    }
  },

  connectWebSocket(
    conversationId: string,
    onEvent: (event: ChatSocketEvent) => void
  ): () => void {
    let ws: WebSocket | null = null;
    let pingTimer: any = null;
    let isCancelled = false;

    const startConnection = async () => {
      if (isCancelled) return;

      try {
        const baseUrl = validateAndGetBaseUrl();
        const wsProto = baseUrl.startsWith('https') ? 'wss:' : 'ws:';
        const host = baseUrl.replace(/^https?:\/\//, '');

        let token = '';
        if (auth?.currentUser) {
          try {
            token = await auth.currentUser.getIdToken();
          } catch {}
        }

        if (!token && typeof window !== 'undefined') {
          const stored = localStorage.getItem('crm_auth_user') || localStorage.getItem('cool_crm_auth');
          if (stored) {
            try {
              const parsed = JSON.parse(stored);
              if (typeof parsed?.token === 'string' && parsed.token.trim()) {
                token = parsed.token.trim();
              }
            } catch {}
          }
        }

        const wsUrl = `${wsProto}//${host}/api/chat/ws?conversationId=${encodeURIComponent(
          conversationId
        )}&token=${encodeURIComponent(token)}`;

        ws = new WebSocket(wsUrl);
        activeChatSocket = ws;

        ws.onopen = () => {
          pingTimer = setInterval(() => {
            if (ws && ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (evt) => {
          try {
            const parsed = JSON.parse(evt.data) as ChatSocketEvent;
            onEvent(parsed);
          } catch {}
        };

        ws.onclose = () => {
          if (activeChatSocket === ws) activeChatSocket = null;
          if (pingTimer) clearInterval(pingTimer);
          if (!isCancelled) {
            setTimeout(startConnection, 5000);
          }
        };

        ws.onerror = () => {
          if (ws) ws.close();
        };
      } catch {
        if (!isCancelled) {
          setTimeout(startConnection, 5000);
        }
      }
    };

    startConnection();

    return () => {
      isCancelled = true;
      if (pingTimer) clearInterval(pingTimer);
      if (ws) {
        if (activeChatSocket === ws) activeChatSocket = null;
        try {
          ws.close();
        } catch {}
      }
    };
  },

  sendTypingIndicator(conversationId: string, isTyping: boolean) {
    if (activeChatSocket && activeChatSocket.readyState === WebSocket.OPEN) {
      try {
        activeChatSocket.send(JSON.stringify({ type: 'typing', conversationId, isTyping }));
      } catch {}
    }
  },

  resetSessionCache() {
    inMemoryColleagues = [];
    inMemoryMessages.clear();
    if (activeChatSocket) {
      try {
        activeChatSocket.onclose = null;
        activeChatSocket.close();
      } catch {}
      activeChatSocket = null;
    }
  },
};
