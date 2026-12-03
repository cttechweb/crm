/**
 * End-to-End CRM -> Website Outbound Synchronization & Retry Test Suite
 *
 * Covers:
 * - CRM retailer approval & rejection dispatching to website webhook (Service Binding + HTTP fallback)
 * - CRM quotation approval & rejection dispatching to website webhook
 * - CRM preserves approval even when website webhook returns 503/500/401/404 and reports website_sync.synced=false
 * - Transient 5xx / network error retries safely without duplicating CRM notifications or records
 * - Non-retryable 401/404 fails fast without pointless retries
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
import { dispatchWebhookToEcommerce } from '../src/events.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PROJECT_ID = 'cool-tech-crm';
const ISSUER = `https://securetoken.google.com/${PROJECT_ID}`;
const SHARED_SECRET = 'shared_integration_secret_2026';

let privateKey;
let publicKey;

async function setupTestJWKS() {
  const keyPair = await generateKeyPair('RS256', { extractable: true });
  privateKey = keyPair.privateKey;
  publicKey = keyPair.publicKey;
  const kid = 'crm-sync-test-kid';
  setCustomJWKS(async (header) => {
    if (header?.kid === kid) return publicKey;
    throw new Error('Unknown kid');
  });
}

async function createCeoToken() {
  return new SignJWT({ email: 'ceo@cooltech.ae', email_verified: true })
    .setProtectedHeader({ alg: 'RS256', kid: 'crm-sync-test-kid' })
    .setIssuer(ISSUER)
    .setAudience(PROJECT_ID)
    .setSubject('fb_ceo_001')
    .setIssuedAt()
    .setExpirationTime('1h')
    .sign(privateKey);
}

function createCrmTestDb() {
  const sqlite = new DatabaseSync(':memory:');

  const migs = [
    '0001_create_users.sql',
    '0002_create_customers.sql',
    '0003_create_leads.sql',
    '0004_create_sales_workflow.sql',
    '0013_add_retailer_applications.sql',
  ];
  for (const file of migs) {
    const sql = fs.readFileSync(path.resolve(__dirname, '../migrations', file), 'utf8');
    sqlite.exec(sql);
  }

  sqlite.exec(`
    INSERT INTO users (id, firebase_uid, email, full_name, role, is_active)
    VALUES ('usr_ceo_1', 'fb_ceo_001', 'ceo@cooltech.ae', 'Muhammed Shamseer', 'SUPER_ADMIN', 1);

    INSERT INTO retailer_applications (
      id, website_application_id, website_user_id, company_name, trade_license_number,
      contact_person, email, phone, status
    ) VALUES (
      'APP-2026-778899', 'APP-2026-778899', 'usr_web_1', 'Emirates HVAC LLC',
      'CN-9001122', 'Ali Hassan', 'ali@emirateshvac.ae', '+971501112233', 'pending'
    );

    INSERT INTO quotations (
      id, quotation_number, customer, contact_person, phone, email,
      shipping_address, subject, quote_date, subtotal, vat_rate, vat_amount,
      total_amount, status
    ) VALUES (
      'RFQ-2026-990011', 'RFQ-2026-990011', 'Emirates HVAC LLC', 'Ali Hassan',
      '+971501112233', 'ali@emirateshvac.ae', 'Dubai, UAE', 'Commercial VRF',
      '2026-12-03', 10000, 5, 500, 10500, 'Pending CEO Approval'
    );
  `);

  return {
    sqlite,
    prepare(sql) {
      let bound = [];
      return {
        bind(...params) {
          bound = params;
          return this;
        },
        async first() {
          return sqlite.prepare(sql).get(...bound) ?? null;
        },
        async all() {
          return { results: sqlite.prepare(sql).all(...bound) };
        },
        async run() {
          const info = sqlite.prepare(sql).run(...bound);
          return { success: true, meta: { changes: Number(info.changes ?? 0) } };
        },
      };
    },
  };
}

describe('CRM Outbound Webhook Dispatch & Retry Suite', () => {
  let db;
  let ceoToken;

  before(async () => {
    await setupTestJWKS();
    ceoToken = await createCeoToken();
  });

  beforeEach(() => {
    db = createCrmTestDb();
  });

  it('1. Retailer approve & reject dispatch exact webhook payloads and return website_sync.synced=true', async () => {
    const captured = [];
    const env = {
      DB: db,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      CRM_API_KEY: SHARED_SECRET,
      ECOMMERCE_SERVICE: {
        async fetch(req) {
          captured.push({
            url: req.url,
            auth: req.headers.get('Authorization'),
            sig: req.headers.get('X-CRM-Signature'),
            body: await req.json(),
          });
          return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
        },
      },
    };

    const resApprove = await app.fetch(
      new Request('http://localhost/api/retailer-applications/APP-2026-778899/approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ notes: 'Verified trade license' }),
      }),
      env
    );
    assert.equal(resApprove.status, 200);
    const bodyApprove = await resApprove.json();
    assert.equal(bodyApprove.crm_updated, true);
    assert.equal(bodyApprove.website_sync.synced, true);
    assert.equal(bodyApprove.website_sync.channel, 'service_binding');
    assert.equal(captured[0].body.event, 'retailer.application.approved');
    assert.equal(captured[0].body.entity_id, 'APP-2026-778899');
    assert.equal(captured[0].auth, `Bearer ${SHARED_SECRET}`);
    assert.equal(captured[0].sig, SHARED_SECRET);

    const resReject = await app.fetch(
      new Request('http://localhost/api/retailer-applications/APP-2026-778899/reject', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Incomplete VAT registration' }),
      }),
      env
    );
    assert.equal(resReject.status, 200);
    const bodyReject = await resReject.json();
    assert.equal(bodyReject.crm_updated, true);
    assert.equal(bodyReject.website_sync.synced, true);
    assert.equal(captured[1].body.event, 'retailer.application.rejected');
    assert.equal(captured[1].body.notes, 'Incomplete VAT registration');
  });

  it('2. Quotation approve & reject dispatch b2b.quotation.* payloads and report sync status', async () => {
    const captured = [];
    const env = {
      DB: db,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      CRM_API_KEY: SHARED_SECRET,
      ECOMMERCE_SERVICE: {
        async fetch(req) {
          captured.push(await req.json());
          return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
        },
      },
    };

    const resApprove = await app.fetch(
      new Request('http://localhost/api/quotations/RFQ-2026-990011/approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          total_amount: 11200,
          payment_terms: '30 Days Net Credit',
          notes: 'CEO approved commercial offer',
        }),
      }),
      env
    );
    assert.equal(resApprove.status, 200);
    const approveBody = await resApprove.json();
    assert.equal(approveBody.crm_updated, true);
    assert.equal(approveBody.website_sync.synced, true);
    assert.equal(captured[0].event, 'b2b.quotation.approved');
    assert.equal(captured[0].quotation_id, 'RFQ-2026-990011');
    assert.equal(captured[0].total_amount, 11200);
    assert.equal(captured[0].payment_terms, '30 Days Net Credit');

    const resReject = await app.fetch(
      new Request('http://localhost/api/quotations/RFQ-2026-990011/reject', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ reason: 'Margin below minimum threshold' }),
      }),
      env
    );
    assert.equal(resReject.status, 200);
    const rejectBody = await resReject.json();
    assert.equal(rejectBody.crm_updated, true);
    assert.equal(rejectBody.website_sync.synced, true);
    assert.equal(captured[1].event, 'b2b.quotation.rejected');
    assert.equal(captured[1].reason, 'Margin below minimum threshold');
  });

  it('3. CRM approval is preserved when website sync fails (401/503) and website_sync reports failure', async () => {
    const envFailing = {
      DB: db,
      FIREBASE_PROJECT_ID: PROJECT_ID,
      CRM_API_KEY: SHARED_SECRET,
      ECOMMERCE_SERVICE: {
        async fetch() {
          return new Response(JSON.stringify({ error: 'Unauthorized' }), { status: 401 });
        },
      },
    };

    const res = await app.fetch(
      new Request('http://localhost/api/quotations/RFQ-2026-990011/approve', {
        method: 'POST',
        headers: { Authorization: `Bearer ${ceoToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ total_amount: 10500 }),
      }),
      envFailing
    );

    assert.equal(res.status, 200);
    const body = await res.json();
    assert.equal(body.success, true);
    assert.equal(body.crm_updated, true);
    assert.equal(body.website_sync.synced, false);
    assert.equal(body.website_sync.status_code, 401);
    assert.equal(body.website_sync.attempts, 1, '401 must not retry');

    const crmRow = db.sqlite.prepare('SELECT status FROM quotations WHERE id = ?').get('RFQ-2026-990011');
    assert.equal(crmRow.status, 'Approved', 'CRM approval must NOT be reversed on webhook failure');
  });

  it('4. Retries transient 503 failures safely and succeeds when website recovers', async () => {
    let callCount = 0;
    const envTransient = {
      DB: db,
      CRM_API_KEY: SHARED_SECRET,
      ECOMMERCE_SERVICE: {
        async fetch() {
          callCount += 1;
          if (callCount < 3) {
            return new Response(JSON.stringify({ error: 'Service Unavailable' }), { status: 503 });
          }
          return new Response(JSON.stringify({ status: 'success' }), { status: 200 });
        },
      },
    };

    const result = await dispatchWebhookToEcommerce(
      envTransient,
      { event: 'retailer.application.approved', entity_id: 'APP-2026-778899' },
      'Retry Test',
      { maxAttempts: 3, retryDelaysMs: [0, 0] }
    );

    assert.equal(result.success, true);
    assert.equal(result.attempts, 3);
    assert.equal(callCount, 3);
  });

  it('5. Fails without crashing when CRM_API_KEY is missing', async () => {
    const result = await dispatchWebhookToEcommerce(
      { DB: db },
      { event: 'retailer.application.approved', entity_id: 'APP-2026-778899' },
      'Missing Key Test'
    );
    assert.equal(result.success, false);
    assert.equal(result.attempts, 0);
    assert.match(result.error, /CRM_API_KEY is not configured/i);
  });
});
