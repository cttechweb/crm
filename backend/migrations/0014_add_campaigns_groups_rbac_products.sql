-- Migration 0014: Campaigns, Customer Groups, RBAC Rules, and CRM Catalog Settings
-- Target Database: cool-tech-crm-db (Cloudflare D1)

-- 1. MARKETING CAMPAIGNS TABLE
CREATE TABLE IF NOT EXISTS campaigns (
  id TEXT PRIMARY KEY,
  sl_no INTEGER,
  name TEXT NOT NULL,
  owner_name TEXT,
  owner_avatar TEXT,
  channel TEXT,
  type TEXT,
  budget REAL NOT NULL DEFAULT 0,
  leads_generated INTEGER NOT NULL DEFAULT 0,
  conversion_rate TEXT DEFAULT '0%',
  status TEXT NOT NULL DEFAULT 'Draft',
  start_date TEXT,
  end_date TEXT,
  listing INTEGER NOT NULL DEFAULT 1 CHECK (listing IN (0, 1)),
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  created_by_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_campaigns_status ON campaigns(status);
CREATE INDEX IF NOT EXISTS idx_campaigns_deleted ON campaigns(is_deleted);

-- 2. CUSTOMER GROUPS TABLE
CREATE TABLE IF NOT EXISTS customer_groups (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  industry TEXT DEFAULT 'General Corporate Sector',
  companies_count INTEGER NOT NULL DEFAULT 0,
  total_annual_spend REAL NOT NULL DEFAULT 0,
  credit_terms TEXT DEFAULT 'Net 30 Days',
  discount_rate REAL NOT NULL DEFAULT 0,
  priority_tier TEXT DEFAULT 'Gold',
  color_badge TEXT DEFAULT 'bg-amber-100 text-amber-800 border-amber-200',
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_customer_groups_deleted ON customer_groups(is_deleted);

-- 3. RBAC MATRIX RULES TABLE
CREATE TABLE IF NOT EXISTS rbac_rules (
  module TEXT PRIMARY KEY,
  can_view INTEGER NOT NULL DEFAULT 1 CHECK (can_view IN (0, 1)),
  can_create INTEGER NOT NULL DEFAULT 1 CHECK (can_create IN (0, 1)),
  can_edit INTEGER NOT NULL DEFAULT 1 CHECK (can_edit IN (0, 1)),
  can_delete INTEGER NOT NULL DEFAULT 0 CHECK (can_delete IN (0, 1)),
  can_assign INTEGER NOT NULL DEFAULT 0 CHECK (can_assign IN (0, 1)),
  can_approve INTEGER NOT NULL DEFAULT 0 CHECK (can_approve IN (0, 1)),
  can_export INTEGER NOT NULL DEFAULT 1 CHECK (can_export IN (0, 1)),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

INSERT OR IGNORE INTO rbac_rules (module, can_view, can_create, can_edit, can_delete, can_assign, can_approve, can_export) VALUES
('Dashboard', 1, 0, 0, 0, 0, 0, 1),
('Tasks', 1, 1, 1, 1, 1, 1, 1),
('Leads', 1, 1, 1, 1, 1, 0, 1),
('Customers', 1, 1, 1, 1, 1, 1, 1),
('Sales & Quotations', 1, 1, 1, 1, 1, 1, 1),
('Purchase & Inventory', 1, 1, 1, 1, 1, 1, 1),
('Marketing', 1, 1, 1, 1, 0, 0, 1),
('Reports', 1, 0, 0, 0, 0, 0, 1),
('Settings & RBAC', 1, 1, 1, 1, 1, 1, 1);

-- 4. CRM PRODUCT UNITS, BRANDS & CATEGORIES MASTER TABLES
CREATE TABLE IF NOT EXISTS crm_product_units (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  abbreviation TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS crm_product_brands (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS crm_product_categories (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  code TEXT,
  active INTEGER NOT NULL DEFAULT 1 CHECK (active IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- 5. CRM CUSTOM / LOCAL PRODUCTS OVERRIDES TABLE
CREATE TABLE IF NOT EXISTS crm_products (
  id TEXT PRIMARY KEY,
  serial_no TEXT,
  code TEXT NOT NULL,
  sku TEXT,
  name TEXT NOT NULL,
  type TEXT DEFAULT 'Product',
  unit TEXT DEFAULT 'Pcs',
  brand TEXT,
  category TEXT,
  purchase_rate REAL DEFAULT 0,
  selling_price REAL DEFAULT 0,
  store TEXT,
  current_stock REAL DEFAULT 0,
  min_stock REAL DEFAULT 0,
  additional_description TEXT,
  thumbnail_image TEXT,
  status INTEGER NOT NULL DEFAULT 1 CHECK (status IN (0, 1)),
  is_deleted INTEGER NOT NULL DEFAULT 0 CHECK (is_deleted IN (0, 1)),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
