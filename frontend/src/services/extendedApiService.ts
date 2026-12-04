import { apiClient } from '@/lib/apiClient';
import type { CrmCampaign, PermissionRule } from '@/types/enterprise-crm';
import type {
  ProductSettingItem,
  ProductUnitItem,
  ProductBrandItem,
  ProductCategoryItem,
} from '@/types/settings';

export interface CustomerGroupItem {
  id: string;
  name: string;
  industry: string;
  companiesCount: number;
  totalAnnualSpend: number;
  creditTerms: string;
  discountRate: number;
  priorityTier: 'Platinum' | 'Gold' | 'Silver' | 'Standard' | 'Tier 1 Enterprise' | 'Strategic Account';
  colorBadge: string;
}

export const campaignApiService = {
  async getCampaigns(): Promise<CrmCampaign[]> {
    const res = await apiClient.get<{ success: boolean; campaigns: CrmCampaign[] }>('/api/campaigns');
    return res.campaigns || [];
  },

  async createCampaign(data: Partial<CrmCampaign>): Promise<CrmCampaign> {
    const res = await apiClient.post<{ success: boolean; campaign: CrmCampaign }>('/api/campaigns', { body: data });
    return res.campaign;
  },

  async updateCampaign(id: string, data: Partial<CrmCampaign>): Promise<CrmCampaign> {
    const res = await apiClient.put<{ success: boolean; campaign: CrmCampaign }>(
      `/api/campaigns/${encodeURIComponent(id)}`,
      { body: data }
    );
    return res.campaign;
  },

  async toggleListing(id: string): Promise<CrmCampaign> {
    const res = await apiClient.patch<{ success: boolean; campaign: CrmCampaign }>(
      `/api/campaigns/${encodeURIComponent(id)}/listing`,
      {}
    );
    return res.campaign;
  },

  async deleteCampaign(id: string): Promise<void> {
    await apiClient.delete(`/api/campaigns/${encodeURIComponent(id)}`);
  },
};

export const customerGroupApiService = {
  async getGroups(): Promise<CustomerGroupItem[]> {
    const res = await apiClient.get<{ success: boolean; groups: CustomerGroupItem[] }>('/api/customer-groups');
    return res.groups || [];
  },

  async createGroup(data: Partial<CustomerGroupItem>): Promise<CustomerGroupItem> {
    const res = await apiClient.post<{ success: boolean; group: CustomerGroupItem }>('/api/customer-groups', {
      body: data,
    });
    return res.group;
  },

  async deleteGroup(id: string): Promise<void> {
    await apiClient.delete(`/api/customer-groups/${encodeURIComponent(id)}`);
  },
};

export const rbacApiService = {
  async getRules(): Promise<PermissionRule[]> {
    const res = await apiClient.get<{ success: boolean; rules: PermissionRule[] }>('/api/rbac');
    return res.rules || [];
  },

  async saveRules(rules: PermissionRule[]): Promise<PermissionRule[]> {
    const res = await apiClient.put<{ success: boolean; rules: PermissionRule[] }>('/api/rbac', {
      body: { rules },
    });
    return res.rules || [];
  },
};

export const crmCatalogApiService = {
  async getUnits(): Promise<ProductUnitItem[]> {
    const res = await apiClient.get<{ success: boolean; units: ProductUnitItem[] }>('/api/crm-catalog/units');
    return res.units || [];
  },
  async saveUnit(unit: Partial<ProductUnitItem>): Promise<ProductUnitItem> {
    const res = await apiClient.post<{ success: boolean; unit: ProductUnitItem }>('/api/crm-catalog/units', {
      body: unit,
    });
    return res.unit;
  },
  async deleteUnit(id: string | number): Promise<void> {
    await apiClient.delete(`/api/crm-catalog/units/${encodeURIComponent(String(id))}`);
  },

  async getBrands(): Promise<ProductBrandItem[]> {
    const res = await apiClient.get<{ success: boolean; brands: ProductBrandItem[] }>('/api/crm-catalog/brands');
    return res.brands || [];
  },
  async saveBrand(brand: Partial<ProductBrandItem>): Promise<ProductBrandItem> {
    const res = await apiClient.post<{ success: boolean; brand: ProductBrandItem }>('/api/crm-catalog/brands', {
      body: brand,
    });
    return res.brand;
  },
  async deleteBrand(id: string | number): Promise<void> {
    await apiClient.delete(`/api/crm-catalog/brands/${encodeURIComponent(String(id))}`);
  },

  async getCategories(): Promise<ProductCategoryItem[]> {
    const res = await apiClient.get<{ success: boolean; categories: ProductCategoryItem[] }>(
      '/api/crm-catalog/categories'
    );
    return res.categories || [];
  },
  async saveCategory(category: Partial<ProductCategoryItem>): Promise<ProductCategoryItem> {
    const res = await apiClient.post<{ success: boolean; category: ProductCategoryItem }>(
      '/api/crm-catalog/categories',
      { body: category }
    );
    return res.category;
  },
  async deleteCategory(id: string | number): Promise<void> {
    await apiClient.delete(`/api/crm-catalog/categories/${encodeURIComponent(String(id))}`);
  },

  async getCustomProducts(): Promise<ProductSettingItem[]> {
    const res = await apiClient.get<{ success: boolean; products: ProductSettingItem[] }>('/api/crm-catalog/products');
    return res.products || [];
  },
  async saveProduct(product: Partial<ProductSettingItem>): Promise<void> {
    await apiClient.post('/api/crm-catalog/products', { body: product });
  },
  async deleteProduct(id: string | number): Promise<void> {
    await apiClient.delete(`/api/crm-catalog/products/${encodeURIComponent(String(id))}`);
  },
};

export const appConfigApiService = {
  async getConfig<T = unknown>(key: string): Promise<T | null> {
    try {
      const res = await apiClient.get<{ success: boolean; exists: boolean; value: T | null }>(
        `/api/app-configs/${encodeURIComponent(key)}`
      );
      return res.exists ? res.value : null;
    } catch {
      return null;
    }
  },

  async setConfig<T = unknown>(key: string, value: T, category: string = 'app_config'): Promise<void> {
    await apiClient.put(`/api/app-configs/${encodeURIComponent(key)}`, {
      body: { value, category },
    });
  },
};
