/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 14: FOLLOW-UPS & CENTRE INSPECTIONS
   Home visit, progress check or centre inspection (prefix INS) with findings
   and action taken.
     GET /inspections  /inspections/new  /inspections/:id   POST new, :id/status
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS inspections (
    id INTEGER PRIMARY KEY AUTOINCREMENT, inspection_id TEXT UNIQUE, kind TEXT NOT NULL, target_type TEXT NOT NULL, target_id INTEGER, findings TEXT, action_taken TEXT, follow_up_date TEXT,
    status TEXT NOT NULL DEFAULT 'Open', recorded_by TEXT, visit_date TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  const KINDS = [['home_visit', 'Home visit'], ['progress_check', 'Progress check'], ['centre_inspection', 'Centre inspection']];
  const STATUSES = ['Open', 'Under Review', 'Resolved'];
  const ROLES = ['psc', 'dir', 'spo', 'wdo', 'swk', 'stf'];
  const base = [ctx.requireAuth, ctx.requireRole(...ROLES), ctx.requireStaffFeature('inspections'), ctx.requireOnboardingComplete];
  const kindLabel = (k) => (KINDS.find(x => x[0] === k) || [k, k])[1];
  const target = (t, id) => { if (!id) return '—'; if (t === 'beneficiary') { const u = db.prepare(`SELECT full_name, display_id FROM users WHERE id = ?`).get(id); return u ? `${u.full_name} (${u.display_id})` : '—'; } const c = db.prepare(`SELECT centre_name, smart_number FROM centres WHERE id = ?`).get(id); return c ? `${c.centre_name} (${c.smart_number})` : '—'; };
  const canBen = (u) => ctx.canAccessModule(u, 'beneficiaries');

  app.get('/inspections', ...base, (req, res) => {
    const { kind = '', status = '' } = req.query; let sql = `SELECT * FROM inspections WHERE 1=1`; const p = [];
    if (kind) { sql += ` AND kind = ?`; p.push(kind); } if (status) { sql += ` AND status = ?`; p.push(status); }
    const rows = db.prepare(sql + ` ORDER BY id DESC LIMIT 300`).all(...p); const u = req.session.user;
    res.send(renderShell({ title: 'Follow-ups & Inspections', activeMenu: ctx.t('inspections'), user: u, bodyHtml: `${U.css}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><h2>🔍 Follow-ups &amp; Centre Inspections</h2><a href="/inspections/new" class="btn orange">➕ New Record</a></div>
      <div class="card"><form method="GET" style="display:flex;gap:10px;margin-bottom:14px;"><select name="kind" class="inp" style="width:auto;"><option value="">All kinds</option>${KINDS.map(k => `<option value="${k[0]}" ${kind === k[0] ? 'selected' : ''}>${k[1]}</option>`).join('')}</select><select name="status" class="inp" style="width:auto;"><option value="">All status</option>${STATUSES.map(s => `<option ${status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn">Filter</button></form>
      ${rows.length ? U.table(['No.', 'Kind', 'Target', 'Date', 'Status'], rows.map(r => [`<a href="/inspections/${r.id}" style="color:var(--navy);font-weight:600;">${esc(r.inspection_id)}</a>`, kindLabel(r.kind), esc(r.target_type === 'beneficiary' && !canBen(u) ? 'Restricted' : target(r.target_type, r.target_id)), esc(r.visit_date || '—'), ctx.statusBadge(r.status)])) : ctx.emptyState({ title: 'No records', message: 'Nothing logged yet.' })}</div>` }));
  });
  app.get('/inspections/new', ...base, (req, res) => {
    const u = req.session.user;
    res.send(renderShell({ title: 'New Follow-up / Inspection', activeMenu: ctx.t('inspections'), user: u, bodyHtml: `${U.css}<a href="/inspections" style="font-size:12.5px;color:var(--navy);">← Back</a>
      <div class="card" style="max-width:640px;margin-top:12px;"><h3 style="margin-bottom:14px;">➕ New follow-up / inspection</h3><form method="POST" action="/inspections/new">
      ${U.row(U.field('Kind', 'kind', { options: KINDS, required: true }), U.field('Visit date', 'visit_date', { type: 'date', value: U.today() }))}
      ${U.row(canBen(u) ? U.field('Beneficiary (home visit / progress check)', 'target_beneficiary', { options: U.beneficiaryOptions(), blank: '— none —' }) : '', U.field('Centre (centre inspection)', 'target_centre', { options: U.centreOptions(), blank: '— none —' }))}
      <div style="margin-bottom:12px;">${U.field('Findings', 'findings', { rows: 3, required: true })}</div><div style="margin-bottom:12px;">${U.field('Action taken / required', 'action_taken', { rows: 2 })}</div>
      ${U.row(U.field('Next follow-up date', 'follow_up_date', { type: 'date' }), U.field('Status', 'status', { options: STATUSES }))}<button class="btn orange">Save</button></form></div>` }));
  });
  app.post('/inspections/new', ...base, U.safe((req, res) => {
    const b = req.body, u = req.session.user; const kind = KINDS.some(k => k[0] === b.kind) ? b.kind : null;
    const isC = kind === 'centre_inspection'; const tid = Number(isC ? b.target_centre : (canBen(u) ? b.target_beneficiary : null)) || null;
    if (!kind || !tid || !ctx.nul(b.findings)) return U.fail(req, res, isC ? 'Choose the centre inspected and describe the findings.' : 'Choose the beneficiary visited and describe the findings.', '/inspections/new');
    const no = nextNumber('INS');
    const r = db.prepare(`INSERT INTO inspections (inspection_id, kind, target_type, target_id, findings, action_taken, follow_up_date, status, recorded_by, visit_date) VALUES (?,?,?,?,?,?,?,?,?,?)`).run(no, kind, isC ? 'centre' : 'beneficiary', tid, ctx.nul(b.findings), ctx.nul(b.action_taken), ctx.nul(b.follow_up_date), STATUSES.includes(b.status) ? b.status : 'Open', u.full_name, ctx.nul(b.visit_date) || U.today());
    logAudit({ user: u, module: 'Follow-ups & Inspections', action: kindLabel(kind) + ' recorded', record_ref: no });
    res.redirect('/inspections/' + r.lastInsertRowid);
  }));
  app.get('/inspections/:id', ...base, (req, res) => {
    const r = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(req.params.id); if (!r) return res.redirect('/inspections'); const u = req.session.user;
    res.send(renderShell({ title: r.inspection_id, activeMenu: ctx.t('inspections'), user: u, bodyHtml: `${U.css}<a href="/inspections" style="font-size:12.5px;color:var(--navy);">← Back</a>
      <div class="card" style="max-width:680px;margin-top:12px;"><h3 style="margin-bottom:12px;">${esc(r.inspection_id)} — ${kindLabel(r.kind)}</h3>${ctx.qvKeyValue({ Target: r.target_type === 'beneficiary' && !canBen(u) ? 'Restricted' : target(r.target_type, r.target_id), Findings: r.findings, 'Action taken': r.action_taken, 'Next follow-up': r.follow_up_date, Status: r.status, 'Recorded by': r.recorded_by, 'Visit date': r.visit_date })}
      <form method="POST" action="/inspections/${r.id}/status" style="display:flex;gap:8px;margin-top:14px;"><select name="status" class="inp">${STATUSES.map(s => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><input name="action_taken" class="inp" value="${esc(r.action_taken || '')}" placeholder="Update action taken" /><button class="btn">Update</button></form></div>` }));
  });
  app.post('/inspections/:id/status', ...base, U.safe((req, res) => {
    const r = db.prepare(`SELECT * FROM inspections WHERE id = ?`).get(req.params.id); if (!r || !STATUSES.includes(req.body.status)) return res.redirect('/inspections');
    db.prepare(`UPDATE inspections SET status=?, action_taken=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(req.body.status, ctx.nul(req.body.action_taken), r.id);
    logAudit({ user: req.session.user, module: 'Follow-ups & Inspections', action: 'Status Updated', record_ref: r.inspection_id, old_value: r.status, new_value: req.body.status });
    res.redirect('/inspections/' + r.id);
  }));
};
