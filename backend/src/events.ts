/**
 * Inbound Event Ingestion Endpoints for cool-tech-crm-api
 * 
 * - Endpoint: POST /api/v1/events and POST /api/events
 * - Purpose: Receives vendor-neutral integration events from Cool Technologies website platform
 * - Security: Constant-time shared-secret authentication (Bearer token / X-CRM-Key)
 * - Features:
 *     - Strict schema & server-side validation
 *     - Idempotency & duplicate protection via idempotency_key / website_application_id
 *     - Saves incoming retailer applications to CRM D1 database
 *     - Returns consistent crm_record_id response expected by website dispatcher
 */

import { Hono } from 'hono';
import type { Context } from 'hono';
import type { Env, AppVariables, CrmInboundEvent } from './types.ts';

export const eventsApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();

/**
 * Constant-time string comparison to prevent timing side-channel attacks
 */
export function safeTimingEqual(a: string, b: string): boolean {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

/**
 * Validates the shared API secret against CRM_API_KEY
 */
function authenticateSharedSecret(c: Context<{ Bindings: Env; Variables: AppVariables }>): boolean {
  const configuredKey = c.env.CRM_API_KEY?.trim();
  if (!configuredKey) {
    return false;
  }

  const authHeader = c.req.header('Authorization')?.trim() || '';
  const xApiKey = (c.req.header('X-CRM-Key') || c.req.header('X-Integration-Key') || '').trim();

  let token = '';
  if (authHeader.startsWith('Bearer ')) {
    token = authHeader.substring(7).trim();
  } else if (xApiKey) {
    token = xApiKey;
  }

  if (!token) return false;
  return safeTimingEqual(token, configuredKey);
}

/**
 * Main Event Ingestion Handler
 */
eventsApp.post('/', async (c) => {
  // 1. Shared Secret Authentication Check
  if (!c.env.CRM_API_KEY?.trim()) {
    return c.json(
      {
        success: false,
        error: 'Service Unavailable',
        message: 'CRM API key is not configured on this server.',
      },
      503
    );
  }

  if (!authenticateSharedSecret(c)) {
    return c.json(
      {
        success: false,
        error: 'Unauthorized',
        message: 'Invalid or missing CRM API key.',
      },
      401
    );
  }

  // 2. Parse Incoming Event Payload
  let event: CrmInboundEvent;
  try {
    event = await c.req.json();
  } catch {
    return c.json(
      {
        success: false,
        error: 'Bad Request',
        message: 'Malformed JSON payload in request body.',
      },
      400
    );
  }

  // 3. Schema & Envelope Validation
  if (!event || typeof event !== 'object') {
    return c.json({ success: false, error: 'Bad Request', message: 'Event envelope is missing.' }, 400);
  }

  const eventType = event.event_type?.trim();
  const entityType = event.entity_type?.trim();
  const entityId = event.entity_id?.trim();
  const data = event.data;

  if (!eventType || !entityType || !entityId || !data || typeof data !== 'object') {
    return c.json(
      {
        success: false,
        error: 'Bad Request',
        message: 'Missing required envelope fields: event_type, entity_type, entity_id, or data.',
      },
      400
    );
  }

  // Resolve Idempotency Key (Envelope field takes precedence, then header)
  const idempotencyKey = (
    event.idempotency_key ||
    c.req.header('X-Idempotency-Key') ||
    `${entityType}:${entityId}:${eventType}`
  ).trim();

  const eventId = (event.event_id || c.req.header('X-Event-ID') || `evt_${Date.now()}`).trim();

  // 4. Handle Specific Event Types
  switch (eventType) {
    case 'retailer.application.created':
    case 'retailer.application.updated': {
      return handleRetailerApplicationEvent(c, event, data, idempotencyKey, eventId);
    }

    case 'quote.created':
    case 'quote.updated': {
      return handleQuoteEvent(c, event, data, idempotencyKey, eventId);
    }

    default: {
      return c.json(
        {
          success: false,
          error: 'Unprocessable Entity',
          message: `Unsupported event_type: '${eventType}'. Currently supported: 'retailer.application.created'.`,
        },
        422
      );
    }
  }
});

/**
 * Handles 'retailer.application.created' event with duplicate prevention and D1 persistence
 */
async function handleRetailerApplicationEvent(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  event: CrmInboundEvent,
  data: any,
  idempotencyKey: string,
  eventId: string
) {
  const db = c.env.DB;
  const applicationId = String(data.application_id || event.entity_id || '').trim();
  const userId = String(data.user_id || '').trim();
  const companyName = String(data.company_name || '').trim();
  const legalName = data.legal_name ? String(data.legal_name).trim() : companyName;
  const tradeLicenseNumber = String(data.trade_license_number || '').trim();
  const taxRegistrationNumber = data.tax_registration_number ? String(data.tax_registration_number).trim() : null;
  const businessType = data.business_type ? String(data.business_type).trim() : 'contractor';
  const emirate = data.emirate ? String(data.emirate).trim() : (data.city ? String(data.city).trim() : 'Dubai');
  const city = data.city ? String(data.city).trim() : emirate;
  const address = data.address ? String(data.address).trim() : null;
  const contactPerson = String(data.contact_person || '').trim();
  const designation = data.designation ? String(data.designation).trim() : null;
  const email = String(data.email || '').trim().toLowerCase();
  const phone = String(data.phone || '').trim();
  const whatsappNumber = data.whatsapp_number ? String(data.whatsapp_number).trim() : phone;
  const annualVolumeEstimate = data.annual_volume_estimate ? String(data.annual_volume_estimate).trim() : null;
  const paymentTermsRequested = data.payment_terms_requested ? String(data.payment_terms_requested).trim() : null;
  const tradeLicenseUrl = data.trade_license_url ? String(data.trade_license_url).trim() : null;
  const taxCertificateUrl = data.tax_certificate_url ? String(data.tax_certificate_url).trim() : null;

  // Format interested categories
  let interestedCategories: string | null = null;
  if (Array.isArray(data.interested_categories)) {
    interestedCategories = JSON.stringify(data.interested_categories);
  } else if (typeof data.interested_categories === 'string' && data.interested_categories.trim()) {
    interestedCategories = data.interested_categories.trim();
  }

  // 1. Data Validation
  if (!applicationId) {
    return c.json({ success: false, error: 'Bad Request', message: 'Missing application_id in data payload.' }, 400);
  }
  if (!companyName) {
    return c.json({ success: false, error: 'Bad Request', message: 'Company name is required.' }, 400);
  }
  if (!contactPerson) {
    return c.json({ success: false, error: 'Bad Request', message: 'Contact person is required.' }, 400);
  }
  if (!email || !email.includes('@')) {
    return c.json({ success: false, error: 'Bad Request', message: 'A valid email address is required.' }, 400);
  }
  if (!phone) {
    return c.json({ success: false, error: 'Bad Request', message: 'Contact phone number is required.' }, 400);
  }
  if (!tradeLicenseNumber) {
    return c.json({ success: false, error: 'Bad Request', message: 'Trade license number is required.' }, 400);
  }

  // 2. Idempotency Check: Prevent duplicate record insertion
  try {
    const existing = await db
      .prepare(`
        SELECT id, website_application_id, status, created_at 
        FROM retailer_applications 
        WHERE website_application_id = ? OR id = ? OR idempotency_key = ?
        LIMIT 1
      `)
      .bind(applicationId, applicationId, idempotencyKey)
      .first<{ id: string; website_application_id: string; status: string; created_at: string }>();

    if (existing) {
      // Record already exists: update last event ID, return success idempotently
      await db
        .prepare(`
          UPDATE retailer_applications 
          SET last_event_id = ?, updated_at = datetime('now')
          WHERE id = ?
        `)
        .bind(eventId, existing.id)
        .run()
        .catch(() => { });

      return c.json(
        {
          success: true,
          crm_record_id: existing.id,
          status: 'already_processed',
          message: 'Retailer application already exists in CRM database (idempotent duplicate acknowledged).',
          event_id: eventId,
        },
        200
      );
    }
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    console.error('[CRM Events] Duplicate lookup error:', msg);
    return c.json(
      {
        success: false,
        error: 'Database Error',
        message: 'Failed to check existing application records.',
        details: msg,
      },
      500
    );
  }

  // 3. Insert Application into CRM D1 Database
  try {
    const crmRecordId = applicationId; // Maintain 1:1 cross-system mapping

    await db
      .prepare(`
        INSERT INTO retailer_applications (
          id,
          website_application_id,
          website_user_id,
          company_name,
          legal_name,
          trade_license_number,
          tax_registration_number,
          business_type,
          emirate,
          city,
          address,
          contact_person,
          designation,
          email,
          phone,
          whatsapp_number,
          interested_categories,
          annual_volume_estimate,
          payment_terms_requested,
          trade_license_url,
          tax_certificate_url,
          status,
          idempotency_key,
          last_event_id,
          created_at,
          updated_at
        ) VALUES (
          ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?, ?, datetime('now'), datetime('now')
        )
      `)
      .bind(
        crmRecordId,
        applicationId,
        userId || 'unknown',
        companyName,
        legalName,
        tradeLicenseNumber,
        taxRegistrationNumber,
        businessType,
        emirate,
        city,
        address,
        contactPerson,
        designation,
        email,
        phone,
        whatsappNumber,
        interestedCategories,
        annualVolumeEstimate,
        paymentTermsRequested,
        tradeLicenseUrl,
        taxCertificateUrl,
        idempotencyKey,
        eventId
      )
      .run();

    return c.json(
      {
        success: true,
        crm_record_id: crmRecordId,
        status: 'synced',
        message: 'Retailer application successfully saved in CRM database.',
        event_id: eventId,
      },
      201
    );
  } catch (insertErr: unknown) {
    const msg = insertErr instanceof Error ? insertErr.message : String(insertErr);
    console.error('[CRM Events] Insert error:', msg);
    return c.json(
      {
        success: false,
        error: 'Database Insert Error',
        message: 'Failed to insert retailer application into CRM database.',
        details: msg,
      },
      500
    );
  }
}

/**
 * Handles 'quote.created' and 'quote.updated' event with duplicate prevention and D1 persistence
 */
async function handleQuoteEvent(
  c: Context<{ Bindings: Env; Variables: AppVariables }>,
  event: CrmInboundEvent,
  data: any,
  idempotencyKey: string,
  eventId: string
) {
  const db = c.env.DB;
  const quoteId = String(data.quote_id || event.entity_id || '').trim();
  const userId = String(data.user_id || '').trim();
  const customerName = String(data.customer_name || data.name || '').trim();
  const companyName = String(data.company_name || data.company || customerName || 'Valued B2B Partner').trim();
  const email = String(data.customer_email || data.email || '').trim().toLowerCase();
  const phone = String(data.customer_phone || data.phone || '').trim();
  const deliveryAddress = data.delivery_address || data.project_location || 'Abu Dhabi, UAE';
  const projectDescription = data.project_description || data.notes || 'B2B Commercial Quotation Request';
  const quoteDate = new Date().toISOString().split('T')[0];

  if (!quoteId) {
    return c.json({ success: false, error: 'Bad Request', message: 'Missing quote_id in data payload.' }, 400);
  }

  // Idempotency check: see if quote exists
  const existing = await db
    .prepare('SELECT id, quotation_number, status FROM quotations WHERE id = ? OR quotation_number = ? LIMIT 1')
    .bind(quoteId, quoteId)
    .first<{ id: string; quotation_number: string; status: string }>();

  // Parse and calculate line items
  const items: any[] = Array.isArray(data.products) ? data.products : (Array.isArray(data.items) ? data.items : []);
  let subtotal = 0;
  const processedItems = items.map((p: any, idx: number) => {
    const qty = Number(p.quantity || p.qty || 1);
    const unitPrice = Number(p.unitPrice || p.unit_price || p.price || 0);
    const total = qty * unitPrice;
    subtotal += total;
    return {
      id: `qitm_${Date.now()}_${idx}`,
      productId: p.productId || p.product_id || null,
      itemCode: p.itemCode || p.item_code || null,
      description: p.productName || p.product_name || p.name || p.description || 'Equipment Item',
      quantity: qty,
      unitPrice: unitPrice,
      totalAmount: total,
      sortOrder: idx,
    };
  });

  const vatRate = 5;
  const vatAmount = subtotal * 0.05;
  const totalAmount = subtotal + vatAmount;

  if (existing) {
    await db
      .prepare(`
        UPDATE quotations 
        SET customer = COALESCE(?, customer),
            contact_person = COALESCE(?, contact_person),
            phone = COALESCE(?, phone),
            email = COALESCE(?, email),
            shipping_address = COALESCE(?, shipping_address),
            updated_at = datetime('now')
        WHERE id = ?
      `)
      .bind(companyName, customerName, phone, email, deliveryAddress, existing.id)
      .run();

    return c.json({
      success: true,
      status: 'idempotent_ok',
      crm_record_id: existing.id,
      quotation_number: existing.quotation_number,
      quotation_status: existing.status,
      message: 'Quotation already registered in CRM. Updated contact information.',
    });
  }

  // Insert into quotations table
  await db
    .prepare(`
      INSERT INTO quotations (
        id, quotation_number, customer, contact_person, phone, email,
        billing_address, shipping_address, subject, quote_date,
        subtotal, discount_total, vat_rate, vat_amount, total_amount,
        status, owner, assigned_to, payment_terms, delivery_terms, customer_notes,
        created_at, updated_at
      ) VALUES (
        ?, ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, 0, ?, ?, ?,
        'Pending CEO Approval', 'Muhammed Shamseer', 'Muhammed Shereef', '30 Days Net B2B Credit', 'Ex-Works Abu Dhabi / Free Delivery within UAE', ?,
        datetime('now'), datetime('now')
      )
    `)
    .bind(
      quoteId,
      quoteId,
      companyName,
      customerName,
      phone,
      email,
      deliveryAddress,
      deliveryAddress,
      projectDescription,
      quoteDate,
      subtotal,
      vatRate,
      vatAmount,
      totalAmount,
      projectDescription
    )
    .run();

  // Insert quotation items
  for (const item of processedItems) {
    await db
      .prepare(`
        INSERT INTO quotation_items (
          id, quotation_id, product_id, item_code, description,
          quantity, unit, unit_price, discount, vat_rate, vat_amount, total_amount, sort_order
        ) VALUES (
          ?, ?, ?, ?, ?,
          ?, 'Pcs', ?, 0, 5, ?, ?, ?
        )
      `)
      .bind(
        item.id,
        quoteId,
        item.productId,
        item.itemCode,
        item.description,
        item.quantity,
        item.unitPrice,
        item.totalAmount * 0.05,
        item.totalAmount,
        item.sortOrder
      )
      .run();
  }

  return c.json(
    {
      success: true,
      crm_record_id: quoteId,
      quotation_number: quoteId,
      quotation_status: 'Pending CEO Approval',
      message: 'Commercial quotation received. Assigned to CEO (Muhammed Shamseer) & COO (Muhammed Shereef) for executive review.',
    },
    201
  );
}

export interface EcommerceWebhookResult {
  success: boolean;
  channel?: 'service_binding' | 'http';
  statusCode?: number;
  attempts: number;
  error?: string;
}

const NON_RETRYABLE_STATUS_CODES = new Set([400, 401, 403, 404, 422]);

/**
 * Shared outbound webhook dispatcher (CRM -> E-commerce Website).
 * Retries transient network/5xx failures without repeating CRM database mutations.
 */
export async function dispatchWebhookToEcommerce(
  env: Env,
  payload: Record<string, any>,
  logLabel: string,
  options?: { maxAttempts?: number; retryDelaysMs?: number[]; fetchImpl?: typeof fetch }
): Promise<EcommerceWebhookResult> {
  const secret = env.CRM_API_KEY?.trim();
  if (!secret) {
    console.error(`[${logLabel}] Website synchronization skipped: CRM_API_KEY is not configured.`);
    return {
      success: false,
      attempts: 0,
      error: 'CRM_API_KEY is not configured on CRM worker',
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${secret}`,
    'X-CRM-Signature': secret,
  };
  if (payload.idempotency_key) {
    headers['X-Idempotency-Key'] = String(payload.idempotency_key);
  }

  const maxAttempts = Math.max(1, options?.maxAttempts ?? 3);
  const retryDelaysMs = options?.retryDelaysMs ?? [150, 350];
  const httpFetch = options?.fetchImpl ?? fetch;
  const serializedBody = JSON.stringify(payload);
  const ecomBaseUrl =
    env.ECOMMERCE_API_URL?.trim() ||
    (!env.ECOMMERCE_SERVICE ? 'https://cooltech-api-worker.ctauhweb.workers.dev' : '');

  let lastStatus: number | undefined;
  let lastError = 'Unknown synchronization error';

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    let shouldAbortRetries = false;

    // 1. Try Cloudflare Service Binding first (worker-to-worker)
    if (env.ECOMMERCE_SERVICE) {
      try {
        const res = await env.ECOMMERCE_SERVICE.fetch(
          new Request('https://cooltech-api-worker/api/webhooks/crm', {
            method: 'POST',
            headers,
            body: serializedBody,
            signal: AbortSignal.timeout(6000),
          })
        );

        if (res.ok) {
          return {
            success: true,
            channel: 'service_binding',
            statusCode: res.status,
            attempts: attempt,
          };
        }

        const errText = await res.text().catch(() => '');
        lastStatus = res.status;
        lastError = `HTTP ${res.status}: ${errText.slice(0, 200)}`;
        console.error(
          `[${logLabel}] Attempt ${attempt}/${maxAttempts} ECOMMERCE_SERVICE error (HTTP ${res.status}):`,
          errText.slice(0, 300)
        );

        if (NON_RETRYABLE_STATUS_CODES.has(res.status)) {
          shouldAbortRetries = true;
        }
      } catch (sbErr: unknown) {
        const msg = sbErr instanceof Error ? sbErr.message : String(sbErr);
        lastError = msg;
        console.warn(
          `[${logLabel}] Attempt ${attempt}/${maxAttempts} ECOMMERCE_SERVICE exception:`,
          msg
        );
      }
    }

    // 2. HTTP Fallback (only if not blocked by a deterministic 4xx client error and URL is available)
    if (!shouldAbortRetries && ecomBaseUrl) {
      try {
        const httpRes = await httpFetch(`${ecomBaseUrl.replace(/\/$/, '')}/api/webhooks/crm`, {
          method: 'POST',
          headers,
          body: serializedBody,
          signal: AbortSignal.timeout(6000),
        });

        if (httpRes.ok) {
          return {
            success: true,
            channel: 'http',
            statusCode: httpRes.status,
            attempts: attempt,
          };
        }

        const errText = await httpRes.text().catch(() => '');
        lastStatus = httpRes.status;
        lastError = `HTTP ${httpRes.status}: ${errText.slice(0, 200)}`;
        console.error(
          `[${logLabel}] Attempt ${attempt}/${maxAttempts} HTTP fallback error (HTTP ${httpRes.status}):`,
          errText.slice(0, 300)
        );

        if (NON_RETRYABLE_STATUS_CODES.has(httpRes.status)) {
          shouldAbortRetries = true;
        }
      } catch (err: unknown) {
        const msg = err instanceof Error ? err.message : String(err);
        lastError = msg;
        console.error(
          `[${logLabel}] Attempt ${attempt}/${maxAttempts} HTTP fallback exception:`,
          msg
        );
      }
    }

    if (shouldAbortRetries) {
      return {
        success: false,
        statusCode: lastStatus,
        attempts: attempt,
        error: lastError,
      };
    }

    if (attempt < maxAttempts) {
      const delay = retryDelaysMs[attempt - 1] ?? 250;
      if (delay > 0) {
        await new Promise((resolve) => setTimeout(resolve, delay));
      }
    }
  }

  console.error(
    `[${logLabel}] Website synchronization failed after ${maxAttempts} attempt(s): ${lastError}`
  );
  return {
    success: false,
    statusCode: lastStatus,
    attempts: maxAttempts,
    error: lastError,
  };
}
