/**
 * Extended CRM Modules Router for cool-tech-crm-api
 *
 * Provides Cloudflare D1 persistence for modules that previously stored data in localStorage:
 * - /api/campaigns         (Marketing Campaigns)
 * - /api/customer-groups   (Customer Groups)
 * - /api/rbac              (Role-Based Access Control Matrix)
 * - /api/crm-catalog       (Product Units, Brands, Categories, and Custom Products)
 * - /api/app-configs       (Shared key-value configuration backed by system_settings)
 */

import { Hono } from 'hono';
import type { Env, AppVariables } from './types.ts';
import { authMiddleware } from './auth.ts';

// ============================================================================
// 1. MARKETING CAMPAIGNS (/api/campaigns)
// ============================================================================
export const campaignsApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();
campaignsApp.use('*', authMiddleware);

function mapCampaignRow(row: any) {
  return {
    id: row.id,
    slNo: row.sl_no ?? 1,
    name: row.name,
    owner: row.owner_name
      ? { name: row.owner_name, avatar: row.owner_avatar || undefined }
      : undefined,
    channel: row.channel || undefined,
    type: row.type || undefined,
    budget: Number(row.budget ?? 0),
    leadsGenerated: Number(row.leads_generated ?? 0),
    conversionRate: row.conversion_rate || '0%',
    status: row.status || 'Draft',
    startDate: row.start_date || undefined,
    endDate: row.end_date || undefined,
    listing: Boolean(row.listing),
  };
}

campaignsApp.get('/', async (c) => {
  try {
    const { results } = await c.env.DB.prepare(
      'SELECT * FROM campaigns WHERE is_deleted = 0 ORDER BY created_at DESC'
    ).all<any>();

    return c.json({
      success: true,
      campaigns: (results || []).map(mapCampaignRow),
    });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

campaignsApp.post('/', async (c) => {
  const user = c.get('user');
  const body = await c.req.json().catch(() => ({} as any));
  const name = String(body.name || '').trim();
  if (!name) {
    return c.json({ success: false, message: 'Campaign name is required.' }, 400);
  }

  const id = String(body.id || `cmp-${Date.now()}`).trim();
  const countRow = await c.env.DB.prepare('SELECT COUNT(*) as total FROM campaigns').first<{ total: number }>();
  const slNo = Number(body.slNo || (countRow?.total || 0) + 1);
  const ownerName = typeof body.owner === 'string' ? body.owner : body.owner?.name || user.full_name;
  const ownerAvatar = typeof body.owner === 'object' ? body.owner?.avatar || null : null;
  const listing = body.listing === false ? 0 : 1;

  try {
    await c.env.DB.prepare(`
      INSERT INTO campaigns (
        id, sl_no, name, owner_name, owner_avatar, channel, type, budget,
        leads_generated, conversion_rate, status, start_date, end_date, listing,
        is_deleted, created_by_id, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?, datetime('now'), datetime('now'))
    `).bind(
      id,
      slNo,
      name,
      ownerName || null,
      ownerAvatar,
      body.channel || null,
      body.type || null,
      Number(body.budget || 0),
      Number(body.leadsGenerated || 0),
      String(body.conversionRate || '0%'),
      String(body.status || 'Draft'),
      body.startDate || null,
      body.endDate || null,
      listing,
      user.id
    ).run();

    const created = await c.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(id).first<any>();
    return c.json({ success: true, campaign: mapCampaignRow(created) }, 201);
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

campaignsApp.put('/:id', async (c) => {
  const id = c.req.param('id');
  const body = await c.req.json().catch(() => ({} as any));

  try {
    const existing = await c.env.DB.prepare('SELECT * FROM campaigns WHERE id = ? AND is_deleted = 0').bind(id).first<any>();
    if (!existing) return c.json({ success: false, message: 'Campaign not found.' }, 404);

    const ownerName = body.owner !== undefined
      ? (typeof body.owner === 'string' ? body.owner : body.owner?.name || null)
      : existing.owner_name;
    const ownerAvatar = body.owner !== undefined && typeof body.owner === 'object'
      ? (body.owner?.avatar || null)
      : existing.owner_avatar;

    await c.env.DB.prepare(`
      UPDATE campaigns SET
        name = ?, owner_name = ?, owner_avatar = ?, channel = ?, type = ?,
        budget = ?, leads_generated = ?, conversion_rate = ?, status = ?,
        start_date = ?, end_date = ?, listing = ?, updated_at = datetime('now')
      WHERE id = ?
    `).bind(
      body.name ?? existing.name,
      ownerName,
      ownerAvatar,
      body.channel !== undefined ? body.channel : existing.channel,
      body.type !== undefined ? body.type : existing.type,
      body.budget !== undefined ? Number(body.budget) : existing.budget,
      body.leadsGenerated !== undefined ? Number(body.leadsGenerated) : existing.leads_generated,
      body.conversionRate !== undefined ? body.conversionRate : existing.conversion_rate,
      body.status ?? existing.status,
      body.startDate !== undefined ? body.startDate : existing.start_date,
      body.endDate !== undefined ? body.endDate : existing.end_date,
      body.listing !== undefined ? (body.listing ? 1 : 0) : existing.listing,
      id
    ).run();

    const updated = await c.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(id).first<any>();
    return c.json({ success: true, campaign: mapCampaignRow(updated) });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

campaignsApp.patch('/:id/listing', async (c) => {
  const id = c.req.param('id');
  try {
    const existing = await c.env.DB.prepare('SELECT * FROM campaigns WHERE id = ? AND is_deleted = 0').bind(id).first<any>();
    if (!existing) return c.json({ success: false, message: 'Campaign not found.' }, 404);

    const nextListing = existing.listing ? 0 : 1;
    await c.env.DB.prepare('UPDATE campaigns SET listing = ?, updated_at = datetime(\'now\') WHERE id = ?')
      .bind(nextListing, id)
      .run();

    const updated = await c.env.DB.prepare('SELECT * FROM campaigns WHERE id = ?').bind(id).first<any>();
    return c.json({ success: true, campaign: mapCampaignRow(updated) });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

campaignsApp.delete('/:id', async (c) => {
  const id = c.req.param('id');
  try {
    await c.env.DB.prepare('UPDATE campaigns SET is_deleted = 1, updated_at = datetime(\'now\') WHERE id = ?')
      .bind(id)
      .run();
    return c.json({ success: true, deletedId: id });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

// ============================================================================
// 2. CUSTOMER GROUPS (/api/customer-groups)
// ============================================================================
export const customerGroupsApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();
customerGroupsApp.use('*', authMiddleware);

function mapCustomerGroupRow(row: any) {
  return {
    id: row.id,
    name: row.name,
    industry: row.industry || 'General Corporate Sector',
    companiesCount: Number(row.companies_count ?? 0),
    totalAnnualSpend: Number(row.total_annual_spend ?? 0),
    creditTerms: row.credit_terms || 'Net 30 Days',
    discountRate: Number(row.discount_rate ?? 0),
    priorityTier: row.priority_tier || 'Gold',
    colorBadge: row.color_badge || 'bg-amber-100 text-amber-800 border-amber-200',
  };
}

customerGroupsApp.get('/', async (c) => {
  try {
    const { results } = await c.env.DB.prepare(
      'SELECT * FROM customer_groups WHERE is_deleted = 0 ORDER BY created_at DESC'
    ).all<any>();
    return c.json({
      success: true,
      groups: (results || []).map(mapCustomerGroupRow),
    });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

customerGroupsApp.post('/', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const name = String(body.name || '').trim();
  if (!name) {
    return c.json({ success: false, message: 'Group name is required.' }, 400);
  }

  const id = String(body.id || `GRP-${Date.now().toString().slice(-5)}`).trim();
  try {
    await c.env.DB.prepare(`
      INSERT INTO customer_groups (
        id, name, industry, companies_count, total_annual_spend, credit_terms,
        discount_rate, priority_tier, color_badge, is_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
    `).bind(
      id,
      name,
      body.industry || 'General Corporate Sector',
      Number(body.companiesCount || 0),
      Number(body.totalAnnualSpend || 0),
      body.creditTerms || 'Net 30 Days',
      Number(body.discountRate || 0),
      body.priorityTier || 'Gold',
      body.colorBadge || 'bg-amber-100 text-amber-800 border-amber-200'
    ).run();

    const created = await c.env.DB.prepare('SELECT * FROM customer_groups WHERE id = ?').bind(id).first<any>();
    return c.json({ success: true, group: mapCustomerGroupRow(created) }, 201);
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

customerGroupsApp.delete('/:id', async (c) => {
  const id = c.req.param('id');
  try {
    await c.env.DB.prepare('UPDATE customer_groups SET is_deleted = 1, updated_at = datetime(\'now\') WHERE id = ?')
      .bind(id)
      .run();
    return c.json({ success: true, deletedId: id });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

// ============================================================================
// 3. RBAC MATRIX RULES (/api/rbac)
// ============================================================================
export const rbacApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();
rbacApp.use('*', authMiddleware);

rbacApp.get('/', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM rbac_rules ORDER BY module ASC').all<any>();
    const rules = (results || []).map((r: any) => ({
      module: r.module,
      view: Boolean(r.can_view),
      create: Boolean(r.can_create),
      edit: Boolean(r.can_edit),
      delete: Boolean(r.can_delete),
      assign: Boolean(r.can_assign),
      approve: Boolean(r.can_approve),
      export: Boolean(r.can_export),
    }));
    return c.json({ success: true, rules });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

rbacApp.put('/', async (c) => {
  const user = c.get('user');
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return c.json({ success: false, message: 'Only Administrators can update RBAC matrix.' }, 403);
  }

  const body = await c.req.json().catch(() => ({} as any));
  const rules = Array.isArray(body.rules) ? body.rules : [];

  try {
    for (const rule of rules) {
      if (!rule.module) continue;
      await c.env.DB.prepare(`
        INSERT INTO rbac_rules (
          module, can_view, can_create, can_edit, can_delete, can_assign, can_approve, can_export, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, datetime('now'))
        ON CONFLICT(module) DO UPDATE SET
          can_view = excluded.can_view,
          can_create = excluded.can_create,
          can_edit = excluded.can_edit,
          can_delete = excluded.can_delete,
          can_assign = excluded.can_assign,
          can_approve = excluded.can_approve,
          can_export = excluded.can_export,
          updated_at = excluded.updated_at
      `).bind(
        String(rule.module),
        rule.view ? 1 : 0,
        rule.create ? 1 : 0,
        rule.edit ? 1 : 0,
        rule.delete ? 1 : 0,
        rule.assign ? 1 : 0,
        rule.approve ? 1 : 0,
        rule.export ? 1 : 0
      ).run();
    }

    const { results } = await c.env.DB.prepare('SELECT * FROM rbac_rules ORDER BY module ASC').all<any>();
    return c.json({
      success: true,
      rules: (results || []).map((r: any) => ({
        module: r.module,
        view: Boolean(r.can_view),
        create: Boolean(r.can_create),
        edit: Boolean(r.can_edit),
        delete: Boolean(r.can_delete),
        assign: Boolean(r.can_assign),
        approve: Boolean(r.can_approve),
        export: Boolean(r.can_export),
      })),
    });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

// ============================================================================
// 4. CRM CATALOG SETTINGS (/api/crm-catalog: units, brands, categories, custom products)
// ============================================================================
export const crmCatalogApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();
crmCatalogApp.use('*', authMiddleware);

crmCatalogApp.get('/units', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM crm_product_units ORDER BY name ASC').all<any>();
    return c.json({
      success: true,
      units: (results || []).map((u: any) => ({
        id: u.id,
        name: u.name,
        abbreviation: u.abbreviation,
        active: Boolean(u.active),
      })),
    });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.post('/units', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const id = String(body.id || `unit_${Date.now()}`);
  try {
    await c.env.DB.prepare(
      'INSERT OR REPLACE INTO crm_product_units (id, name, abbreviation, active) VALUES (?, ?, ?, ?)'
    ).bind(id, String(body.name || ''), String(body.abbreviation || ''), body.active === false ? 0 : 1).run();
    return c.json({ success: true, unit: { id, name: body.name, abbreviation: body.abbreviation, active: body.active !== false } }, 201);
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.delete('/units/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM crm_product_units WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ success: true });
});

crmCatalogApp.get('/brands', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM crm_product_brands ORDER BY name ASC').all<any>();
    return c.json({
      success: true,
      brands: (results || []).map((b: any) => ({
        id: b.id,
        name: b.name,
        code: b.code || '',
        active: Boolean(b.active),
      })),
    });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.post('/brands', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const id = String(body.id || `brand_${Date.now()}`);
  try {
    await c.env.DB.prepare(
      'INSERT OR REPLACE INTO crm_product_brands (id, name, code, active) VALUES (?, ?, ?, ?)'
    ).bind(id, String(body.name || ''), String(body.code || ''), body.active === false ? 0 : 1).run();
    return c.json({ success: true, brand: { id, name: body.name, code: body.code || '', active: body.active !== false } }, 201);
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.delete('/brands/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM crm_product_brands WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ success: true });
});

crmCatalogApp.get('/categories', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM crm_product_categories ORDER BY name ASC').all<any>();
    return c.json({
      success: true,
      categories: (results || []).map((cat: any) => ({
        id: cat.id,
        name: cat.name,
        code: cat.code || '',
        active: Boolean(cat.active),
      })),
    });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.post('/categories', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const id = String(body.id || `cat_${Date.now()}`);
  try {
    await c.env.DB.prepare(
      'INSERT OR REPLACE INTO crm_product_categories (id, name, code, active) VALUES (?, ?, ?, ?)'
    ).bind(id, String(body.name || ''), String(body.code || ''), body.active === false ? 0 : 1).run();
    return c.json({ success: true, category: { id, name: body.name, code: body.code || '', active: body.active !== false } }, 201);
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.delete('/categories/:id', async (c) => {
  await c.env.DB.prepare('DELETE FROM crm_product_categories WHERE id = ?').bind(c.req.param('id')).run();
  return c.json({ success: true });
});

crmCatalogApp.get('/products', async (c) => {
  try {
    const { results } = await c.env.DB.prepare('SELECT * FROM crm_products WHERE is_deleted = 0 ORDER BY created_at DESC').all<any>();
    return c.json({
      success: true,
      products: (results || []).map((p: any) => ({
        id: p.id,
        serialNo: p.serial_no || '',
        code: p.code,
        sku: p.sku || p.code,
        name: p.name,
        type: p.type || 'Product',
        unit: p.unit || 'Pcs',
        brand: p.brand || '',
        category: p.category || '',
        purchaseRate: Number(p.purchase_rate || 0) || undefined,
        sellingPrice: Number(p.selling_price || 0),
        store: p.store || '',
        currentStock: Number(p.current_stock || 0),
        minStock: Number(p.min_stock || 0),
        additionalDescription: p.additional_description || '',
        thumbnailImage: p.thumbnail_image || '',
        status: Boolean(p.status),
      })),
    });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.post('/products', async (c) => {
  const body = await c.req.json().catch(() => ({} as any));
  const id = String(body.id || `prod_${Date.now()}`);
  try {
    await c.env.DB.prepare(`
      INSERT INTO crm_products (
        id, serial_no, code, sku, name, type, unit, brand, category,
        purchase_rate, selling_price, store, current_stock, min_stock,
        additional_description, thumbnail_image, status, is_deleted, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, datetime('now'), datetime('now'))
      ON CONFLICT(id) DO UPDATE SET
        serial_no = excluded.serial_no,
        code = excluded.code,
        sku = excluded.sku,
        name = excluded.name,
        type = excluded.type,
        unit = excluded.unit,
        brand = excluded.brand,
        category = excluded.category,
        purchase_rate = excluded.purchase_rate,
        selling_price = excluded.selling_price,
        store = excluded.store,
        current_stock = excluded.current_stock,
        min_stock = excluded.min_stock,
        additional_description = excluded.additional_description,
        thumbnail_image = excluded.thumbnail_image,
        status = excluded.status,
        updated_at = datetime('now')
    `).bind(
      id,
      body.serialNo || '',
      String(body.code || body.sku || id),
      String(body.sku || body.code || id),
      String(body.name || 'Unnamed Product'),
      body.type || 'Product',
      body.unit || 'Pcs',
      body.brand || '',
      body.category || '',
      Number(body.purchaseRate || 0),
      Number(body.sellingPrice || 0),
      body.store || '',
      Number(body.currentStock || 0),
      Number(body.minStock || 0),
      body.additionalDescription || '',
      body.thumbnailImage || '',
      body.status === false ? 0 : 1
    ).run();
    return c.json({ success: true, id }, 201);
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

crmCatalogApp.delete('/products/:id', async (c) => {
  await c.env.DB.prepare('UPDATE crm_products SET is_deleted = 1, updated_at = datetime(\'now\') WHERE id = ?')
    .bind(c.req.param('id'))
    .run();
  return c.json({ success: true });
});

// ============================================================================
// 5. SHARED APP CONFIGS (/api/app-configs/:key) backed by system_settings
// ============================================================================
export const appConfigsApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();
appConfigsApp.use('*', authMiddleware);

appConfigsApp.get('/:key', async (c) => {
  const key = c.req.param('key');
  try {
    const row = await c.env.DB.prepare('SELECT * FROM system_settings WHERE key = ? LIMIT 1')
      .bind(key)
      .first<{ key: string; value: string; category: string }>();

    if (!row) {
      return c.json({ success: true, exists: false, value: null });
    }

    let parsed: unknown = row.value;
    try {
      parsed = JSON.parse(row.value);
    } catch {
      // plain string
    }

    return c.json({ success: true, exists: true, value: parsed });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});

appConfigsApp.put('/:key', async (c) => {
  const user = c.get('user');
  const key = c.req.param('key');
  const body = await c.req.json().catch(() => ({} as any));
  const rawVal = body.value !== undefined ? body.value : body;
  const serialized = typeof rawVal === 'string' ? rawVal : JSON.stringify(rawVal);
  const category = String(body.category || 'app_config');
  const now = new Date().toISOString();

  try {
    await c.env.DB.prepare(`
      INSERT INTO system_settings (key, value, category, updated_by, updated_by_id, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET
        value = excluded.value,
        category = excluded.category,
        updated_by = excluded.updated_by,
        updated_by_id = excluded.updated_by_id,
        updated_at = excluded.updated_at
    `).bind(key, serialized, category, user.full_name || user.email, user.id, now, now).run();

    return c.json({ success: true, key });
  } catch (err: unknown) {
    return c.json({ success: false, message: err instanceof Error ? err.message : 'Database error' }, 500);
  }
});
