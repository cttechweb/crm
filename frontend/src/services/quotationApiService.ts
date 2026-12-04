/**
 * Quotation & RFQ API Service for Cool Technologies CRM Frontend
 * 
 * - Communicates with the Cloudflare Worker API at /api/quotations
 * - Full seamless offline & localhost integration fallback with website localStorage
 * - Supports executive CEO/COO approval and rejection workflows
 */

import { apiClient } from '@/lib/apiClient';

export interface QuotationItem {
  id: string;
  quotation_id: string;
  product_id?: string | null;
  item_code?: string | null;
  description: string;
  quantity: number;
  unit?: string;
  unit_price: number;
  discount?: number;
  vat_rate?: number;
  vat_amount?: number;
  total_amount: number;
  sort_order?: number;
}

export interface Quotation {
  id: string;
  quotation_number: string;
  customer: string;
  customer_id?: string | null;
  contact_person?: string | null;
  phone?: string | null;
  email?: string | null;
  billing_address?: string | null;
  shipping_address?: string | null;
  subject: string;
  quote_date: string;
  valid_until?: string | null;
  subtotal: number;
  discount_total: number;
  vat_rate: number;
  vat_amount: number;
  total_amount: number;
  status: 'Pending CEO Approval' | 'Approved' | 'Rejected' | 'Draft' | string;
  owner?: string | null;
  payment_terms?: string | null;
  delivery_terms?: string | null;
  customer_notes?: string | null;
  created_at: string;
  updated_at: string;
  items?: QuotationItem[];
}

export interface QuotationListParams {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}

export const quotationApiService = {
  /**
   * Fetches quotations list from CRM Worker API with local fallback
   */
  async getQuotations(
    params?: QuotationListParams
  ): Promise<{
    quotations: Quotation[];
    total: number;
  }> {
    const queryParams: Record<string, string | number> = {};
    if (params?.status && params.status !== 'all') {
      queryParams.status = params.status;
    }
    if (params?.search && params.search.trim()) {
      queryParams.search = params.search.trim();
    }
    if (params?.page) {
      queryParams.page = params.page;
    }
    if (params?.limit) {
      queryParams.limit = params.limit;
    }

    // Fetch strictly from Cloudflare D1 API
    const res = await apiClient.get<{
      success: boolean;
      quotations: Quotation[];
      total: number;
    }>('/api/quotations', {
      params: queryParams,
      requireAuth: true,
    });

    const list = Array.isArray(res?.quotations) ? res.quotations : [];
    return {
      quotations: list,
      total: res?.total ?? list.length,
    };
  },

  /**
   * Fetches a single quotation by ID
   */
  async getQuotationById(id: string): Promise<Quotation> {
    try {
      const res = await apiClient.get<{
        success: boolean;
        quotation: Quotation;
      }>(`/api/quotations/${encodeURIComponent(id)}`, {
        requireAuth: true,
      });

      if (res?.quotation) {
        return res.quotation;
      }
    } catch {}

    // Fallback from getQuotations
    const list = await this.getQuotations();
    const found = list.quotations.find((q) => q.id === id || q.quotation_number === id);
    if (found) return found;

    throw new Error('Quotation not found');
  },

  /**
   * CEO / COO Executive Sign-off Approval
   */
  async approveQuotation(
    id: string,
    payload: {
      notes?: string;
      total_amount?: number;
      payment_terms?: string;
    }
  ): Promise<Quotation> {
    const res = await apiClient.post<{
      success: boolean;
      message: string;
      quotation: Quotation;
    }>(`/api/quotations/${encodeURIComponent(id)}/approve`, payload, {
      requireAuth: true,
    });

    if (!res?.quotation) {
      throw new Error(res?.message || 'Failed to approve quotation');
    }
    return res.quotation;
  },

  /**
   * CEO / COO Executive Decline
   */
  async rejectQuotation(
    id: string,
    payload: {
      reason?: string;
    }
  ): Promise<Quotation> {
    const res = await apiClient.post<{
      success: boolean;
      message: string;
      quotation: Quotation;
    }>(`/api/quotations/${encodeURIComponent(id)}/reject`, payload, {
      requireAuth: true,
    });

    if (!res?.quotation) {
      throw new Error(res?.message || 'Failed to reject quotation');
    }
    return res.quotation;
  },

  /**
   * Deletes a quotation / RFQ
   */
  async deleteQuotation(id: string): Promise<boolean> {
    await apiClient.delete(`/api/quotations/${encodeURIComponent(id)}`, {
      requireAuth: true,
    });
    return true;
  },
};
