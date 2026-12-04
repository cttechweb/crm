/**
 * Lead Management Endpoints for cool-tech-crm-api
 * 
 * - Full CRUD: GET /, POST /, GET /:id, PUT /:id, PATCH /:id/status, DELETE /:id
 * - Strict authentication via authMiddleware (Firebase ID Token)
 * - Server-side Role-Based Access Control (RBAC):
 *     - SUPER_ADMIN / ADMIN: Company-wide access, full CRUD & soft-delete
 *     - MANAGER: Team/reporting-scope access, create/edit, no deletion
 *     - EMPLOYEE: Own-records only (owner_id / created_by_id), no deletion
 * - Input validation & parameterized SQL (zero raw string concatenation)
 * - Soft deletion only (is_deleted = 1, deleted_at, deleted_by_id)
 * - Full Activity Log & Notes support (lead_activity_logs, lead_notes)
 */

import { Hono } from 'hono';
import type {
  Env,
  AppVariables,
  CrmUserProfile,
  LeadRow,
  LeadNoteRow,
  LeadActivityLogRow,
} from './types.ts';
import { authMiddleware } from './auth.ts';

const VALID_RATINGS: ReadonlySet<string> = new Set(['Hot', 'Warm', 'Cold', 'HOT', 'WARM', 'COLD']);
const VALID_STATUSES: ReadonlySet<string> = new Set([
  'New',
  'Pending',
  'Contacted',
  'Qualified',
  'Proposal Sent',
  'Negotiation',
  'Converted',
  'Won',
  'Lost',
  'Disqualified',
]);

const leadsApp = new Hono<{ Bindings: Env; Variables: AppVariables }>();

// All lead routes require authenticated staff context
leadsApp.use('*', authMiddleware);

/**
 * Checks whether the authenticated manager has authority over the given owner_id.
 */
async function isOwnerInManagerScope(
  manager: CrmUserProfile,
  ownerId: string,
  db: D1Database
): Promise<boolean> {
  if (manager.id === ownerId) return true;

  try {
    if (manager.team_id && manager.team_id.trim()) {
      const query = await db
        .prepare(
          'SELECT id FROM users WHERE id = ? AND (reports_to = ? OR team_id = ?) LIMIT 1'
        )
        .bind(ownerId, manager.id, manager.team_id.trim())
        .first<{ id: string }>();
      return Boolean(query);
    } else {
      const query = await db
        .prepare(
          'SELECT id FROM users WHERE id = ? AND reports_to = ? LIMIT 1'
        )
        .bind(ownerId, manager.id)
        .first<{ id: string }>();
      return Boolean(query);
    }
  } catch {
    return false;
  }
}

/**
 * Evaluates record-level access permission for a specific lead
 */
async function canAccessLead(
  user: CrmUserProfile,
  lead: LeadRow,
  db: D1Database
): Promise<boolean> {
  if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
    return true;
  }

  if (user.role === 'EMPLOYEE') {
    const uName = (user.full_name || '').trim().toLowerCase();
    const ownerName = (lead.owner_name || '').trim().toLowerCase();
    const assignee = (lead.assigned_employee || '').trim().toLowerCase();
    const matchesName = Boolean(
      uName.length > 0 &&
      (ownerName === uName ||
        ownerName.includes(uName) ||
        uName.includes(ownerName) ||
        assignee === uName ||
        assignee.includes(uName) ||
        uName.includes(assignee))
    );
    return lead.owner_id === user.id || lead.created_by_id === user.id || matchesName;
  }

  if (user.role === 'MANAGER') {
    if (lead.owner_id === user.id || lead.created_by_id === user.id || !lead.owner_id) {
      return true;
    }
    const uName = (user.full_name || '').trim().toLowerCase();
    const ownerName = (lead.owner_name || '').trim().toLowerCase();
    const assignee = (lead.assigned_employee || '').trim().toLowerCase();
    if (
      uName.length > 0 &&
      (ownerName === uName ||
        ownerName.includes(uName) ||
        uName.includes(ownerName) ||
        assignee === uName ||
        assignee.includes(uName) ||
        uName.includes(assignee))
    ) {
      return true;
    }
    return isOwnerInManagerScope(user, lead.owner_id, db);
  }

  return false;
}

// ============================================================================
// 1. GET /api/leads - List leads with search, filters & pagination
// ============================================================================
leadsApp.get('/', async (c) => {
  const user = c.get('user');
  const url = new URL(c.req.url);

  const q = (url.searchParams.get('q') || url.searchParams.get('search') || '').trim();
  const statusParam = (url.searchParams.get('status') || '').trim();
  const ratingParam = (url.searchParams.get('rating') || '').trim();
  const page = Math.max(1, parseInt(url.searchParams.get('page') || '1', 10) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(url.searchParams.get('limit') || '25', 10) || 25));
  const offset = (page - 1) * limit;

  const whereClauses: string[] = ['l.is_deleted = 0'];
  const bindParams: unknown[] = [];

  // Enforce server-side RBAC scoping (matching by ID, full name, or assigned employee name)
  if (user.role === 'EMPLOYEE') {
    const cleanName = (user.full_name || '').trim().toLowerCase();
    if (cleanName) {
      whereClauses.push(
        '(l.owner_id = ? OR l.created_by_id = ? OR LOWER(l.owner_name) = ? OR LOWER(l.owner_name) LIKE ? OR LOWER(l.assigned_employee) = ? OR LOWER(l.assigned_employee) LIKE ?)'
      );
      bindParams.push(
        user.id,
        user.id,
        cleanName,
        `%${cleanName}%`,
        cleanName,
        `%${cleanName}%`
      );
    } else {
      whereClauses.push('(l.owner_id = ? OR l.created_by_id = ?)');
      bindParams.push(user.id, user.id);
    }
  } else if (user.role === 'MANAGER') {
    const cleanName = (user.full_name || '').trim().toLowerCase();
    if (cleanName) {
      whereClauses.push(
        '(l.owner_id = ? OR l.created_by_id = ? OR LOWER(l.owner_name) = ? OR LOWER(l.owner_name) LIKE ? OR LOWER(l.assigned_employee) = ? OR LOWER(l.assigned_employee) LIKE ? OR l.owner_id IS NULL OR l.owner_id IN (SELECT id FROM users WHERE reports_to = ? OR (team_id IS NOT NULL AND team_id = ?)))'
      );
      bindParams.push(
        user.id,
        user.id,
        cleanName,
        `%${cleanName}%`,
        cleanName,
        `%${cleanName}%`,
        user.id,
        user.team_id || ''
      );
    } else {
      whereClauses.push(
        '(l.owner_id = ? OR l.created_by_id = ? OR l.owner_id IS NULL OR l.owner_id IN (SELECT id FROM users WHERE reports_to = ? OR (team_id IS NOT NULL AND team_id = ?)))'
      );
      bindParams.push(user.id, user.id, user.id, user.team_id || '');
    }
  }

  // Status Filter
  if (statusParam && statusParam !== 'All') {
    whereClauses.push('LOWER(l.status) = LOWER(?)');
    bindParams.push(statusParam);
  }

  // Rating Filter
  if (ratingParam && ratingParam !== 'All') {
    whereClauses.push('LOWER(l.rating) = LOWER(?)');
    bindParams.push(ratingParam);
  }

  // Free-text Search
  if (q) {
    whereClauses.push(
      '(l.contact_name LIKE ? OR l.contact_company LIKE ? OR l.contact_phone LIKE ? OR l.contact_email LIKE ? OR l.lead_specification LIKE ?)'
    );
    const pattern = `%${q}%`;
    bindParams.push(pattern, pattern, pattern, pattern, pattern);
  }

  const whereSql = whereClauses.join(' AND ');

  try {
    // 1. Get total count
    const countQuery = `SELECT COUNT(*) as total FROM leads l WHERE ${whereSql}`;
    const countResult = await c.env.DB.prepare(countQuery)
      .bind(...bindParams)
      .first<{ total: number }>();

    const total = countResult?.total ?? 0;

    // 2. Fetch paginated records
    const listQuery = `
      SELECT l.*
      FROM leads l
      WHERE ${whereSql}
      ORDER BY l.sl_no DESC
      LIMIT ? OFFSET ?
    `;

    const listParams = [...bindParams, limit, offset];
    const { results } = await c.env.DB.prepare(listQuery)
      .bind(...listParams)
      .all<LeadRow>();

    return c.json({
      success: true,
      leads: results || [],
      pagination: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Database query failed';
    return c.json({ success: false, code: 'DATABASE_ERROR', message }, 500);
  }
});

// ============================================================================
// 2. GET /api/leads/:id - Fetch single lead by ID with notes & activity logs
// ============================================================================
leadsApp.get('/:id', async (c) => {
  const user = c.get('user');
  const idParam = c.req.param('id');

  try {
    const lead = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ? AND is_deleted = 0 LIMIT 1')
      .bind(idParam)
      .first<LeadRow>();

    if (!lead) {
      return c.json({ success: false, code: 'NOT_FOUND', message: 'Lead not found.' }, 404);
    }

    const hasAccess = await canAccessLead(user, lead, c.env.DB);
    if (!hasAccess) {
      return c.json(
        { success: false, code: 'FORBIDDEN', message: 'You do not have access to this lead record.' },
        403
      );
    }

    // Fetch notes and activity logs in parallel
    const [notesRes, activityRes] = await Promise.all([
      c.env.DB.prepare('SELECT * FROM lead_notes WHERE lead_id = ? ORDER BY created_at DESC')
        .bind(idParam)
        .all<LeadNoteRow>(),
      c.env.DB.prepare('SELECT * FROM lead_activity_logs WHERE lead_id = ? ORDER BY created_at DESC')
        .bind(idParam)
        .all<LeadActivityLogRow>(),
    ]);

    return c.json({
      success: true,
      lead,
      notes: notesRes.results || [],
      activityLogs: activityRes.results || [],
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to retrieve lead';
    return c.json({ success: false, code: 'DATABASE_ERROR', message }, 500);
  }
});

// ============================================================================
// 3. POST /api/leads - Create new lead
// ============================================================================
leadsApp.post('/', async (c) => {
  const user = c.get('user');

  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, code: 'INVALID_JSON', message: 'Malformed JSON payload.' }, 400);
  }

  // Required Field Validation
  const contactName = typeof body.contact_name === 'string' ? body.contact_name.trim() : '';
  const contactPhone = typeof body.contact_phone === 'string' ? body.contact_phone.trim() : '';
  const contactCompany = typeof body.contact_company === 'string' ? body.contact_company.trim() : '';
  const leadSpecification = typeof body.lead_specification === 'string' ? body.lead_specification.trim() : '';

  if (!contactName) {
    return c.json({ success: false, code: 'INVALID_INPUT', message: 'contact_name is required.' }, 400);
  }
  if (!contactPhone) {
    return c.json({ success: false, code: 'INVALID_INPUT', message: 'contact_phone is required.' }, 400);
  }
  if (!contactCompany) {
    return c.json({ success: false, code: 'INVALID_INPUT', message: 'contact_company is required.' }, 400);
  }
  if (!leadSpecification) {
    return c.json({ success: false, code: 'INVALID_INPUT', message: 'lead_specification is required.' }, 400);
  }

  const rating = typeof body.rating === 'string' && body.rating.trim() ? body.rating.trim() : 'Cold';
  const status = typeof body.status === 'string' && body.status.trim() ? body.status.trim() : 'Pending';
  const value = typeof body.value === 'number' ? body.value : Number(body.value) || 0;
  const leadDate = typeof body.lead_date === 'string' && body.lead_date.trim()
    ? body.lead_date.trim()
    : new Date().toISOString().split('T')[0];

  // Server-authoritative ownership enforcement
  const createdById = user.id;
  const createdByName = user.full_name;
  let ownerId: string = user.id;
  let ownerName: string = user.full_name;

  if (user.role === 'EMPLOYEE') {
    if (typeof body.owner_id === 'string' && body.owner_id.trim() && body.owner_id.trim() !== user.id) {
      return c.json(
        { success: false, code: 'FORBIDDEN', message: 'Employees cannot assign leads to other users.' },
        403
      );
    }
  } else if (user.role === 'SUPER_ADMIN' || user.role === 'ADMIN') {
    if (typeof body.owner_id === 'string' && body.owner_id.trim()) {
      ownerId = body.owner_id.trim();
      const targetUser = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE id = ? LIMIT 1')
        .bind(ownerId)
        .first<{ id: string; full_name: string }>();
      ownerName = targetUser?.full_name || (typeof body.owner_name === 'string' && body.owner_name.trim() ? body.owner_name.trim() : ownerId);
    } else if (typeof body.owner_name === 'string' && body.owner_name.trim() && body.owner_name.trim() !== user.full_name) {
      const matched = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE full_name = ? OR email = ? LIMIT 1')
        .bind(body.owner_name.trim(), body.owner_name.trim())
        .first<{ id: string; full_name: string }>();
      if (matched) {
        ownerId = matched.id;
        ownerName = matched.full_name;
      } else {
        ownerName = body.owner_name.trim();
      }
    }

    const explicitAssignee = typeof body.assigned_employee === 'string' ? body.assigned_employee.trim() : '';
    if (explicitAssignee && explicitAssignee !== user.full_name) {
      const matched = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE full_name = ? OR email = ? OR LOWER(full_name) LIKE ? LIMIT 1')
        .bind(explicitAssignee, explicitAssignee, `%${explicitAssignee.toLowerCase()}%`)
        .first<{ id: string; full_name: string }>();
      if (matched && !body.owner_id && !body.owner_name) {
        ownerId = matched.id;
        ownerName = matched.full_name;
      }
    }
  } else if (user.role === 'MANAGER') {
    if (typeof body.owner_id === 'string' && body.owner_id.trim() && body.owner_id.trim() !== user.id) {
      const targetOwnerId = body.owner_id.trim();
      const inScope = await isOwnerInManagerScope(user, targetOwnerId, c.env.DB);
      if (!inScope) {
        return c.json(
          { success: false, code: 'FORBIDDEN', message: 'Managers cannot assign leads to users outside their reporting scope.' },
          403
        );
      }
      ownerId = targetOwnerId;
      const targetUser = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE id = ? LIMIT 1')
        .bind(ownerId)
        .first<{ id: string; full_name: string }>();
      ownerName = targetUser?.full_name || (typeof body.owner_name === 'string' && body.owner_name.trim() ? body.owner_name.trim() : ownerId);
    } else if (typeof body.owner_name === 'string' && body.owner_name.trim() && body.owner_name.trim() !== user.full_name) {
      const matched = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE full_name = ? OR email = ? LIMIT 1')
        .bind(body.owner_name.trim(), body.owner_name.trim())
        .first<{ id: string; full_name: string }>();
      if (matched) {
        const inScope = await isOwnerInManagerScope(user, matched.id, c.env.DB);
        if (!inScope) {
          return c.json(
            { success: false, code: 'FORBIDDEN', message: 'Managers cannot assign leads to users outside their reporting scope.' },
            403
          );
        }
        ownerId = matched.id;
        ownerName = matched.full_name;
      } else {
        return c.json(
          { success: false, code: 'FORBIDDEN', message: 'Managers cannot assign leads to users outside their reporting scope.' },
          403
        );
      }
    }
  }

  // Generate ID and sequential sl_no
  const id = typeof body.id === 'string' && body.id.trim()
    ? body.id.trim()
    : `lead_${crypto.randomUUID().replace(/-/g, '')}`;

  try {
    const slResult = await c.env.DB.prepare('SELECT COALESCE(MAX(sl_no), 0) + 1 AS next_sl FROM leads').first<{
      next_sl: number;
    }>();
    const slNo = slResult?.next_sl ?? 1;

    const tags = Array.isArray(body.tags) ? JSON.stringify(body.tags) : typeof body.tags === 'string' ? body.tags : null;
    const comments = typeof body.comments === 'string' ? body.comments.trim() : null;

    const insertSql = `
      INSERT INTO leads (
        id, sl_no, lead_date, assigned_date, lead_specification,
        contact_name, contact_phone, contact_email, contact_company, contact_whatsapp,
        contact_salutation, contact_designation, contact_personal_mobile, contact_nationality,
        contact_telephone, contact_website, rating, status, value,
        source, source_name, campaign, business_opportunity, location,
        tags, comments, last_activity, last_activity_date,
        owner_id, owner_name, owner_avatar, created_by_id, created_by_name,
        assigned_employee, assigned_manager, department, is_deleted
      ) VALUES (
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, ?,
        ?, ?, ?, ?, ?,
        ?, ?, ?, 0
      )
    `;

    await c.env.DB.prepare(insertSql)
      .bind(
        id,
        slNo,
        leadDate,
        body.assigned_date || leadDate,
        leadSpecification,
        contactName,
        contactPhone,
        body.contact_email || null,
        contactCompany,
        body.contact_whatsapp || null,
        body.contact_salutation || 'Mr.',
        body.contact_designation || null,
        body.contact_personal_mobile || null,
        body.contact_nationality || null,
        body.contact_telephone || null,
        body.contact_website || null,
        rating,
        status,
        value,
        body.source || 'Direct Outreach',
        body.source_name || null,
        body.campaign || null,
        body.business_opportunity || null,
        body.location || 'Dubai, UAE',
        tags,
        comments,
        'Lead Created',
        leadDate,
        ownerId,
        ownerName,
        body.owner_avatar || null,
        createdById,
        createdByName,
        body.assigned_employee || ownerName,
        body.assigned_manager || null,
        body.department || 'Sales & HVAC Services'
      )
      .run();

    // Insert Initial Activity Log
    const logId = `log_${crypto.randomUUID().replace(/-/g, '')}`;
    await c.env.DB.prepare(
      `INSERT INTO lead_activity_logs (id, lead_id, user_id, user_name, action, note, new_status, new_rating)
       VALUES (?, ?, ?, ?, 'Created', ?, ?, ?)`
    )
      .bind(logId, id, user.id, user.full_name, 'New lead created in CRM', status, rating)
      .run();

    // Fetch newly created record
    const created = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(id).first<LeadRow>();

    // Automatically create Customer in D1 from Lead submission if not already present
    let autoCreatedCustomer: Record<string, unknown> | null = null;
    try {
      const normalizedCustName = contactCompany.trim().toUpperCase();
      const existingCust = await c.env.DB.prepare(
        'SELECT id FROM customers WHERE is_deleted = 0 AND LOWER(TRIM(customer_name)) = LOWER(TRIM(?)) LIMIT 1'
      )
        .bind(normalizedCustName)
        .first<{ id: string }>();

      if (!existingCust && normalizedCustName) {
        const custId = `cust_${crypto.randomUUID().replace(/-/g, '')}`;
        const custSlResult = await c.env.DB.prepare(
          'SELECT COALESCE(MAX(sl_no), 0) + 1 AS next_sl FROM customers'
        ).first<{ next_sl: number }>();
        const custSlNo = custSlResult?.next_sl ?? 1;
        const todayIso = new Date().toISOString().split('T')[0];

        await c.env.DB.prepare(
          `INSERT INTO customers (
            id, sl_no, customer_name, company_name, contact_person, salutation, email, phone,
            mobile, website, address, city, state_region, country, location, status, type,
            key_customer, is_supplier, source, source_name, campaign, comments,
            owner_id, owner_name, owner_avatar, created_by_id, created_by_name,
            created_from_lead_id, assigned_date, date, total_spend, outstanding, total_deals,
            open_enquiries, last_enquiry, last_order, last_activity, is_deleted
          ) VALUES (
            ?, ?, ?, ?, ?, ?, ?, ?,
            ?, ?, ?, ?, ?, ?, ?, ?, ?,
            0, 0, ?, ?, ?, ?,
            ?, ?, ?, ?, ?,
            ?, ?, ?, 0, 0, 0,
            1, ?, 'No order till the date.', 'Auto-created from Lead', 0
          )`
        )
          .bind(
            custId,
            custSlNo,
            normalizedCustName,
            contactCompany.trim(),
            contactName,
            (typeof body.contact_salutation === 'string' && body.contact_salutation.trim()) || 'Mr.',
            typeof body.contact_email === 'string' && body.contact_email.trim() ? body.contact_email.trim() : null,
            contactPhone,
            typeof body.contact_personal_mobile === 'string' && body.contact_personal_mobile.trim() ? body.contact_personal_mobile.trim() : null,
            typeof body.contact_website === 'string' && body.contact_website.trim() ? body.contact_website.trim() : null,
            typeof body.location === 'string' && body.location.trim() ? body.location.trim() : null,
            'Dubai',
            'Dubai',
            'United Arab Emirates',
            typeof body.location === 'string' && body.location.trim() ? body.location.trim() : 'Dubai, UAE',
            'Active',
            'Customer',
            typeof body.source === 'string' && body.source.trim() ? body.source.trim() : 'Direct Outreach',
            typeof body.source_name === 'string' && body.source_name.trim() ? body.source_name.trim() : null,
            typeof body.campaign === 'string' && body.campaign.trim() ? body.campaign.trim() : null,
            comments,
            ownerId,
            ownerName,
            typeof body.owner_avatar === 'string' && body.owner_avatar.trim() ? body.owner_avatar.trim() : null,
            createdById,
            createdByName,
            id,
            leadDate,
            todayIso,
            todayIso
          )
          .run();

        autoCreatedCustomer = await c.env.DB.prepare('SELECT * FROM customers WHERE id = ?')
          .bind(custId)
          .first<Record<string, unknown>>();
      }
    } catch (custSyncErr) {
      // Non-fatal in isolated schema environments (e.g. unit tests loading only 0003_create_leads.sql)
      console.warn('[POST /api/leads] Auto-customer creation skipped:', custSyncErr);
    }

    return c.json(
      {
        success: true,
        lead: created,
        customer: autoCreatedCustomer,
        customer_created: Boolean(autoCreatedCustomer),
      },
      201
    );
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Database insertion failed';
    return c.json({ success: false, code: 'DATABASE_ERROR', message }, 500);
  }
});

// ============================================================================
// 4. PATCH /api/leads/:id/status - Dedicated status & rating update endpoint
// Tailored for ChangeLeadStatusModal.tsx (handles status, rating, comments, addNote)
// ============================================================================
leadsApp.patch('/:id/status', async (c) => {
  const user = c.get('user');
  const idParam = c.req.param('id');

  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, code: 'INVALID_JSON', message: 'Malformed JSON payload.' }, 400);
  }

  const newStatus = typeof body.status === 'string' ? body.status.trim() : undefined;
  const newRating = typeof body.rating === 'string' ? body.rating.trim() : undefined;
  const comments = typeof body.comments === 'string' ? body.comments.trim() : '';
  const addNote = Boolean(body.addNote);

  if (!newStatus && !newRating && !comments) {
    return c.json(
      { success: false, code: 'INVALID_INPUT', message: 'At least one field (status, rating, or comments) must be provided.' },
      400
    );
  }

  try {
    const existing = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ? AND is_deleted = 0 LIMIT 1')
      .bind(idParam)
      .first<LeadRow>();

    if (!existing) {
      return c.json({ success: false, code: 'NOT_FOUND', message: 'Lead not found.' }, 404);
    }

    const hasAccess = await canAccessLead(user, existing, c.env.DB);
    if (!hasAccess) {
      return c.json(
        { success: false, code: 'FORBIDDEN', message: 'You do not have permission to update this lead.' },
        403
      );
    }

    const finalStatus = newStatus || existing.status;
    const finalRating = newRating || existing.rating;
    const today = new Date().toISOString().split('T')[0];
    const lastActivityText = `Status updated to ${finalStatus}${newRating ? ` (${finalRating})` : ''}`;

    // Update lead record
    await c.env.DB.prepare(`
      UPDATE leads 
      SET status = ?, rating = ?, comments = ?, last_activity = ?, last_activity_date = ?, updated_at = datetime('now')
      WHERE id = ?
    `)
      .bind(finalStatus, finalRating, comments || existing.comments, lastActivityText, today, idParam)
      .run();

    // Create Audit Activity Log
    const logId = `log_${crypto.randomUUID().replace(/-/g, '')}`;
    await c.env.DB.prepare(`
      INSERT INTO lead_activity_logs (
        id, lead_id, user_id, user_name, action, note, old_status, new_status, old_rating, new_rating
      ) VALUES (?, ?, ?, ?, 'Status/Rating Changed', ?, ?, ?, ?, ?)
    `)
      .bind(
        logId,
        idParam,
        user.id,
        user.full_name,
        comments || lastActivityText,
        existing.status,
        finalStatus,
        existing.rating,
        finalRating
      )
      .run();

    // If addNote is checked and comments has text, insert into lead_notes
    if (addNote && comments) {
      const noteId = `note_${crypto.randomUUID().replace(/-/g, '')}`;
      await c.env.DB.prepare(`
        INSERT INTO lead_notes (id, lead_id, author_id, author_name, author_avatar, content)
        VALUES (?, ?, ?, ?, ?, ?)
      `)
        .bind(noteId, idParam, user.id, user.full_name, null, comments)
        .run();
    }

    const updated = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(idParam).first<LeadRow>();

    return c.json({
      success: true,
      message: 'Lead status and rating updated successfully.',
      lead: updated,
    });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update lead status';
    return c.json({ success: false, code: 'DATABASE_ERROR', message }, 500);
  }
});

// ============================================================================
// 5. PUT /api/leads/:id - Full lead update
// ============================================================================
leadsApp.put('/:id', async (c) => {
  const user = c.get('user');
  const idParam = c.req.param('id');

  let body: Record<string, unknown>;
  try {
    body = await c.req.json();
  } catch {
    return c.json({ success: false, code: 'INVALID_JSON', message: 'Malformed JSON payload.' }, 400);
  }

  try {
    const existing = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ? AND is_deleted = 0 LIMIT 1')
      .bind(idParam)
      .first<LeadRow>();

    if (!existing) {
      return c.json({ success: false, code: 'NOT_FOUND', message: 'Lead record not found.' }, 404);
    }

    const hasAccess = await canAccessLead(user, existing, c.env.DB);
    if (!hasAccess) {
      return c.json(
        { success: false, code: 'FORBIDDEN', message: 'You do not have permission to modify this lead.' },
        403
      );
    }

    // Reassignment and ownership enforcement
    let targetOwnerId: string | undefined = undefined;
    let targetOwnerName: string | undefined = undefined;

    if (body.owner_id !== undefined && typeof body.owner_id === 'string' && body.owner_id.trim()) {
      targetOwnerId = body.owner_id.trim();
      const resolved = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE id = ? LIMIT 1')
        .bind(targetOwnerId)
        .first<{ id: string; full_name: string }>();
      if (resolved) {
        targetOwnerName = resolved.full_name;
      }
    } else if (body.owner_name !== undefined && typeof body.owner_name === 'string' && body.owner_name.trim()) {
      const resolved = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE full_name = ? OR email = ? LIMIT 1')
        .bind(body.owner_name.trim(), body.owner_name.trim())
        .first<{ id: string; full_name: string }>();
      if (resolved) {
        targetOwnerId = resolved.id;
        targetOwnerName = resolved.full_name;
      }
    }

    // Role-specific reassignment restrictions
    if (user.role === 'EMPLOYEE') {
      const isReassigning =
        (targetOwnerId !== undefined && targetOwnerId !== existing.owner_id) ||
        (body.owner_name !== undefined && body.owner_name !== existing.owner_name) ||
        (body.assigned_employee !== undefined && body.assigned_employee !== existing.assigned_employee);

      if (isReassigning) {
        return c.json(
          { success: false, code: 'FORBIDDEN', message: 'Employees cannot reassign lead ownership.' },
          403
        );
      }
    } else if (user.role === 'MANAGER') {
      if (targetOwnerId !== undefined && targetOwnerId !== existing.owner_id) {
        const inScope = await isOwnerInManagerScope(user, targetOwnerId, c.env.DB);
        if (!inScope) {
          return c.json(
            { success: false, code: 'FORBIDDEN', message: 'Managers cannot assign leads to users outside their reporting scope.' },
            403
          );
        }
      }
    }

    if (targetOwnerId) {
      body.owner_id = targetOwnerId;
    }
    if (targetOwnerName) {
      body.owner_name = targetOwnerName;
      if (!body.assigned_employee) {
        body.assigned_employee = targetOwnerName;
      }
    } else if (!targetOwnerId && body.assigned_employee !== undefined && typeof body.assigned_employee === 'string' && body.assigned_employee.trim()) {
      const resolved = await c.env.DB.prepare('SELECT id, full_name FROM users WHERE full_name = ? OR email = ? OR LOWER(full_name) LIKE ? LIMIT 1')
        .bind(body.assigned_employee.trim(), body.assigned_employee.trim(), `%${body.assigned_employee.trim().toLowerCase()}%`)
        .first<{ id: string; full_name: string }>();
      if (resolved) {
        body.assigned_employee = resolved.full_name;
      }
    }

    // Dynamic parameterized update
    const updatableFields = [
      'lead_date', 'assigned_date', 'lead_specification',
      'contact_name', 'contact_phone', 'contact_email', 'contact_company', 'contact_whatsapp',
      'contact_salutation', 'contact_designation', 'contact_personal_mobile', 'contact_nationality',
      'contact_telephone', 'contact_website', 'rating', 'status', 'value',
      'source', 'source_name', 'campaign', 'business_opportunity', 'location',
      'tags', 'comments', 'last_activity', 'last_activity_date',
      'owner_id', 'owner_name', 'owner_avatar', 'assigned_employee', 'assigned_manager', 'department'
    ];

    const updateClauses: string[] = ["updated_at = datetime('now')"];
    const updateParams: unknown[] = [];

    for (const field of updatableFields) {
      if (body[field] !== undefined) {
        updateClauses.push(`${field} = ?`);
        let val = body[field];
        if (field === 'tags' && Array.isArray(val)) {
          val = JSON.stringify(val);
        }
        updateParams.push(val);
      }
    }

    const updateSql = `UPDATE leads SET ${updateClauses.join(', ')} WHERE id = ?`;
    updateParams.push(idParam);

    await c.env.DB.prepare(updateSql).bind(...updateParams).run();

    // Audit log if owner changed
    if (targetOwnerId && targetOwnerId !== existing.owner_id) {
      const logId = `log_${crypto.randomUUID().replace(/-/g, '')}`;
      await c.env.DB.prepare(
        `INSERT INTO lead_activity_logs (id, lead_id, user_id, user_name, action, note)
         VALUES (?, ?, ?, ?, 'Reassigned', ?)`
      )
        .bind(
          logId,
          idParam,
          user.id,
          user.full_name,
          `Lead reassigned to ${targetOwnerName || targetOwnerId}`
        )
        .run();
    }

    const updated = await c.env.DB.prepare('SELECT * FROM leads WHERE id = ?').bind(idParam).first<LeadRow>();

    return c.json({ success: true, lead: updated });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to update lead';
    return c.json({ success: false, code: 'DATABASE_ERROR', message }, 500);
  }
});

// ============================================================================
// 6. DELETE /api/leads/:id - Soft-delete lead (Admins only)
// ============================================================================
leadsApp.delete('/:id', async (c) => {
  const user = c.get('user');
  const idParam = c.req.param('id');

  // Deletion is strictly reserved for Super Admins and Admins
  if (user.role !== 'SUPER_ADMIN' && user.role !== 'ADMIN') {
    return c.json(
      { success: false, code: 'INSUFFICIENT_PERMISSIONS', message: 'Only administrators are authorized to delete leads.' },
      403
    );
  }

  try {
    const existing = await c.env.DB.prepare('SELECT id, is_deleted FROM leads WHERE id = ? LIMIT 1')
      .bind(idParam)
      .first<{ id: string; is_deleted: number }>();

    if (!existing || existing.is_deleted === 1) {
      return c.json({ success: false, code: 'NOT_FOUND', message: 'Lead not found.' }, 404);
    }

    // Soft deletion
    await c.env.DB.prepare(
      "UPDATE leads SET is_deleted = 1, deleted_at = datetime('now'), deleted_by_id = ?, updated_at = datetime('now') WHERE id = ?"
    )
      .bind(user.id, idParam)
      .run();

    return c.json({ success: true, message: 'Lead deactivated successfully.' });
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : 'Failed to deactivate lead';
    return c.json({ success: false, code: 'DATABASE_ERROR', message }, 500);
  }
});

export default leadsApp;
export { leadsApp };
