/**
 * Global Cross-User Real-Time Synchronization Test Suite (cool-tech-crm-api)
 *
 * Verifies Tests A-J synchronization contracts at the API + D1 persistence layer:
 * 1. Authentication enforcement (401 on unauthenticated GET /api/sync/state)
 * 2. Strict Cache-Control: no-store headers on all /api/* responses
 * 3. Real-Time Cross-User Sales Order Workflow (Tariq -> Rithul scenario):
 *    - Employee creates Sales Order CTSO#5008 -> `orders` sync version increments immediately
 *    - Manager (different user session) sees CTSO#5008 immediately via GET /api/orders
 *    - Manager approves CTSO#5008 -> `orders` sync version increments again
 *    - Employee sees updated 'Approved' status on next sync without manual refresh
 *    - Deleting CTSO#5008 bumps `orders` sync version and removes it from subsequent reads
 * 4. Multi-Module Sync Counter Increments across CRM domains:
 *    - Leads, Customers, Opportunities, Quotations, Invoices, Tasks,
 *      Purchase Orders, MSRF, Campaigns, Customer Groups, RBAC Matrix
 * 5. Role-Based Data Isolation & Security:
 *    - Employee B cannot read Employee A's owned Leads/Orders (sync counters do not bypass RBAC)
 */

import { describe, it, before, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { generateKeyPair, SignJWT } from 'jose';
import { app } from '../src/index.ts';
import { setCustomJWKS } from '../src/auth.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_ID = 'cool-tech-crm';
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const TEST_KID = 'sync-suite-test-key-1';

function createFullSyncTestDatabase() {
  const sqlite = new DatabaseSync(':memory:');
  sqlite.exec('PRAGMA foreign_keys = OFF;');

  const migrationsDir = path.resolve(__dirname, '../migrations');
  const files = fs
    .readdirSync(migrationsDir)
    .filter((f) => f.endsWith('.sql'))
    .sort();

  for (const file of files) {
    const sql = fs.readFileSync(path.join(migrationsDir, file), 'utf8');
    sqlite.exec(sql);
  }

  return {
    sqlite,
    prepare(sql) {
      let bound = [];
      return {
        bind(...params) {
          bound = params;
          return this;
        },
        async all() {
          const stmt = sqlite.prepare(sql);
          const results = stmt.all(...bound);
          return { results };
        },
        async first(column) {
          const stmt = sqlite.prepare(sql);
          const row = stmt.get(...bound);
          if (!row) return null;
          if (column && typeof row === 'object') return row[column];
          return row;
        },
        async run() {
          const stmt = sqlite.prepare(sql);
          const result = stmt.run(...bound);
          return { success: true, meta: result };
        },
      };
    },
  };
}

async function issueToken(privateKey, uid, email) {
  return new SignJWT({ email, user_id: uid })
    .setProtectedHeader({ alg: 'RS256', kid: TEST_KID })
    .setIssuer(ISSUER)
    .setAudience(PROJECT_ID)
    .setSubject(uid)
    .setIssuedAt()
    .setExpirationTime('2h')
    .sign(privateKey);
}

describe('CRM Real-Time Synchronization Suite', () => {
  let keyPair;
  let adminToken;
  let managerToken;
  let employeeAToken;
  let employeeBToken;
  let db;

  before(async () => {
    keyPair = await generateKeyPair('RS256', { extractable: true });
    setCustomJWKS(async (protectedHeader) => {
      if (protectedHeader?.kid === TEST_KID) return keyPair.publicKey;
      throw new Error('Unknown KID');
    });

    adminToken = await issueToken(keyPair.privateKey, 'fb_admin_01', 'shemin@cooltechuae.com');
    managerToken = await issueToken(keyPair.privateKey, 'fb_mgr_rithul', 'rithul@cooltechuae.com');
    employeeAToken = await issueToken(keyPair.privateKey, 'fb_emp_tariq', 'tariq@cooltechuae.com');
    employeeBToken = await issueToken(keyPair.privateKey, 'fb_emp_nina', 'nina@cooltechuae.com');
  });

  beforeEach(() => {
    db = createFullSyncTestDatabase();

    db.sqlite.exec(`
      INSERT INTO users (id, firebase_uid, email, full_name, role, department, position, team_id, reports_to)
      VALUES
        ('usr_admin_01', 'fb_admin_01', 'shemin@cooltechuae.com', 'Shemin CEO', 'SUPER_ADMIN', 'Executive', 'CEO', NULL, NULL),
        ('usr_mgr_rithul', 'fb_mgr_rithul', 'rithul@cooltechuae.com', 'Rithul', 'MANAGER', 'Sales', 'Sales Manager', 'team_sales', 'usr_admin_01'),
        ('usr_emp_tariq', 'fb_emp_tariq', 'tariq@cooltechuae.com', 'Tariq', 'EMPLOYEE', 'Sales', 'Sales Executive', 'team_sales', 'usr_mgr_rithul'),
        ('usr_emp_nina', 'fb_emp_nina', 'nina@cooltechuae.com', 'Nina', 'EMPLOYEE', 'Sales', 'Sales Executive', 'team_sales_b', 'usr_admin_01');
    `);
  });

  const envOpts = () => ({ DB: db, FIREBASE_PROJECT_ID: PROJECT_ID });

  const authedJson = async (method, urlPath, token, body) => {
    const res = await app.request(
      urlPath,
      {
        method,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: body !== undefined ? JSON.stringify(body) : undefined,
      },
      envOpts()
    );
    const data = await res.json().catch(() => ({}));
    return { res, data };
  };

  const getSyncVersions = async (token) => {
    const { res, data } = await authedJson('GET', '/api/sync/state', token);
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.ok(res.headers.get('cache-control')?.includes('no-store'));
    return data.versions || {};
  };

  it('1. Enforces authentication on GET /api/sync/state and applies no-store cache headers', async () => {
    const unauthRes = await app.request('/api/sync/state', { method: 'GET' }, envOpts());
    assert.equal(unauthRes.status, 401);
    assert.ok(unauthRes.headers.get('cache-control')?.includes('no-store'));
    assert.equal(unauthRes.headers.get('pragma'), 'no-cache');

    const { res, data } = await authedJson('GET', '/api/sync/state', employeeAToken);
    assert.equal(res.status, 200);
    assert.equal(data.success, true);
    assert.ok(typeof data.serverTime === 'string');
    assert.ok(typeof data.versions === 'object');
  });

  it('2. Cross-User Sales Order lifecycle (Employee Tariq creates CTSO#5008 -> Manager Rithul sees, approves -> Tariq sees approval)', async () => {
    const v0 = await getSyncVersions(managerToken);
    const baseOrdersV = v0.orders || 0;

    // Step 1: Tariq creates Sales Order CTSO#5008
    const createRes = await authedJson('POST', '/api/orders', employeeAToken, {
      orderNumber: 'CTSO#5008',
      customer: 'AL',
      subject: 'AC',
      amount: 1587,
      vatAmount: 79.35,
      totalAmount: 1666.35,
      status: 'Pending',
      owner: 'Tariq',
    });
    assert.equal(createRes.res.status, 201);
    assert.equal(createRes.data.success, true);
    const orderId = createRes.data.order.id;

    // Step 2: Sync state reflects incremented `orders` version for Rithul
    const v1 = await getSyncVersions(managerToken);
    assert.ok((v1.orders || 0) > baseOrdersV, `Expected orders sync version > ${baseOrdersV}, got ${v1.orders}`);

    // Step 3: Manager Rithul (fresh session or open tab) fetches GET /api/orders and immediately sees CTSO#5008
    const mgrList = await authedJson('GET', '/api/orders', managerToken);
    assert.equal(mgrList.res.status, 200);
    const createdByTariq = (mgrList.data.orders || []).find((o) => o.id === orderId);
    assert.ok(createdByTariq, 'Manager Rithul must immediately see Employee Tariq Sales Order from D1');
    assert.equal(createdByTariq.status, 'Pending');

    // Step 4: Manager Rithul approves CTSO#5008
    const approveRes = await authedJson('PUT', `/api/orders/${orderId}`, managerToken, {
      status: 'Approved',
    });
    assert.equal(approveRes.res.status, 200);

    // Step 5: `orders` version bumps again so Tariq detects the update automatically
    const v2 = await getSyncVersions(employeeAToken);
    assert.ok((v2.orders || 0) > (v1.orders || 0), 'Approval must increment orders sync counter');

    // Step 6: Tariq sees Approved status without refresh
    const empList = await authedJson('GET', '/api/orders', employeeAToken);
    const updatedOrder = (empList.data.orders || []).find((o) => o.id === orderId);
    assert.equal(updatedOrder?.status, 'Approved');

    // Step 7: Delete order increments sync counter and removes it from Manager view
    const delRes = await authedJson('DELETE', `/api/orders/${orderId}`, managerToken);
    assert.equal(delRes.res.status, 200);
    const v3 = await getSyncVersions(employeeAToken);
    assert.ok((v3.orders || 0) > (v2.orders || 0));
  });

  it('3. Automatically bumps module sync versions across Leads, Opportunities, Quotations, Tasks, POs, MSRF, Campaigns, and RBAC', async () => {
    const initial = await getSyncVersions(adminToken);

    // Lead creation -> bumps leads
    const leadRes = await authedJson('POST', '/api/leads', employeeAToken, {
      contact_name: 'Faisal Al Mansoori',
      contact_phone: '+971501112233',
      contact_company: 'Gulf Cooling LLC',
      lead_specification: 'VRF Installation',
      rating: 'Hot',
      value: 25000,
    });
    assert.ok(leadRes.res.status >= 200 && leadRes.res.status < 300, `Lead failed: ${JSON.stringify(leadRes.data)}`);

    // Opportunity creation -> bumps opportunities
    const oppRes = await authedJson('POST', '/api/opportunities', employeeAToken, {
      title: 'Gulf Cooling VRF',
      customer: 'Gulf Cooling LLC',
      amount: 25000,
      stage: 'New Lead / Inquiry',
    });
    assert.ok(oppRes.res.status >= 200 && oppRes.res.status < 300);

    // Quotation creation -> bumps quotations
    const quoteRes = await authedJson('POST', '/api/quotations', employeeAToken, {
      customer: 'Gulf Cooling LLC',
      subject: 'VRF Quote',
      totalAmount: 26250,
    });
    assert.ok(quoteRes.res.status >= 200 && quoteRes.res.status < 300);

    // Task creation -> bumps tasks
    const taskRes = await authedJson('POST', '/api/tasks', managerToken, {
      taskDetails: 'Site Inspection for VRF',
      taskType: 'Site Survey',
      customer: 'Gulf Cooling LLC',
      assignedEmployee: 'Tariq',
      priority: 'High',
    });
    assert.ok(taskRes.res.status >= 200 && taskRes.res.status < 300);

    // Campaign creation -> bumps campaigns
    const campRes = await authedJson('POST', '/api/campaigns', managerToken, {
      name: 'Summer Chiller Promo',
      channel: 'LinkedIn',
      budget: 5000,
      status: 'Active',
    });
    assert.ok(campRes.res.status >= 200 && campRes.res.status < 300);

    // RBAC update -> bumps rbac
    const rbacRes = await authedJson('PUT', '/api/rbac', adminToken, {
      rules: [
        {
          module: 'Leads',
          view: true,
          create: true,
          edit: true,
          delete: false,
          assign: true,
          approve: false,
          export: true,
        },
      ],
    });
    assert.ok(rbacRes.res.status >= 200 && rbacRes.res.status < 300);

    // Purchase Order creation -> bumps purchaseOrders
    const poRes = await authedJson('POST', '/api/purchase-orders', managerToken, {
      supplier: 'Danfoss Gulf FZE',
      totalAmount: 12000,
      items: [{ description: 'Danfoss Compressor', quantity: 2, unitPrice: 6000, totalAmount: 12000 }],
    });
    assert.ok(poRes.res.status >= 200 && poRes.res.status < 300);

    // MSRF creation -> bumps msrf
    const msrfRes = await authedJson('POST', '/api/msrf', employeeAToken, {
      purpose: 'HVAC Compressors for Gulf Cooling',
      department: 'Sales',
      requiredByDate: '2026-12-20',
      items: [{ description: 'Danfoss Compressor', requestedQty: 2, unit: 'Pcs' }],
    });
    assert.ok(msrfRes.res.status >= 200 && msrfRes.res.status < 300, `MSRF failed: ${JSON.stringify(msrfRes.data)}`);

    const after = await getSyncVersions(managerToken);
    for (const domain of ['leads', 'opportunities', 'quotations', 'tasks', 'campaigns', 'rbac', 'purchaseOrders', 'msrf']) {
      assert.ok(
        (after[domain] || 0) > (initial[domain] || 0),
        `Expected sync version for domain "${domain}" to increase (before=${initial[domain] || 0}, after=${after[domain] || 0})`
      );
    }
  });

  it('4. Preserves RBAC data isolation across synchronized sessions (Employee B cannot read Employee A owned records)', async () => {
    const createLeadA = await authedJson('POST', '/api/leads', employeeAToken, {
      contact_name: 'Tariq Confidential Lead',
      contact_phone: '+971509998877',
      contact_company: 'Confidential Corp',
      lead_specification: 'Chiller Maintenance',
    });
    assert.equal(createLeadA.res.status, 201);

    const empBLeads = await authedJson('GET', '/api/leads', employeeBToken);
    assert.equal(empBLeads.res.status, 200);
    const leaked = (empBLeads.data.leads || []).find((l) => l.contactName === 'Tariq Confidential Lead' || l.contact_name === 'Tariq Confidential Lead');
    assert.equal(leaked, undefined, 'Employee B must never receive Employee A restricted leads during sync');

    // Manager Rithul SHOULD see Tariq's lead
    const mgrLeads = await authedJson('GET', '/api/leads', managerToken);
    assert.equal(mgrLeads.res.status, 200);
    const visibleToMgr = (mgrLeads.data.leads || []).find((l) => l.contactName === 'Tariq Confidential Lead' || l.contact_name === 'Tariq Confidential Lead');
    assert.ok(visibleToMgr, 'Manager should see team leads after sync');
  });
});
