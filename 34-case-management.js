/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 34: CASE MANAGEMENT  (CONFIDENTIAL)
   GBV, abuse, custody and widowhood-rights cases (prefix CAS).
   Allowed: Permanent Secretary and Legal & GBV Desk (all cases), Social Workers
   (ONLY their own cases: assigned to them or opened by them). The Director and
   everyone else get 403. Lists show the case number only — the survivor's name
   appears only after a permitted user opens the case. Every request is audited by
   the gate in 01, and each case opened is audited again with its case number.
     GET /cases  /cases/new  /cases/:id   POST new, :id/status, :id/note
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS cases (
    id INTEGER PRIMARY KEY AUTOINCREMENT, case_number TEXT UNIQUE, beneficiary_id INTEGER NOT NULL, case_type TEXT NOT NULL, description TEXT, status TEXT NOT NULL DEFAULT 'Open',
    assigned_to_id INTEGER, assigned_to_name TEXT, opened_by TEXT, opened_by_id INTEGER, case_date TEXT, outcome TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (beneficiary_id) REFERENCES users(id));
    CREATE TABLE IF NOT EXISTS case_notes (id INTEGER PRIMARY KEY AUTOINCREMENT, case_id INTEGER NOT NULL, note TEXT NOT NULL, author TEXT, author_id INTEGER, created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (case_id) REFERENCES cases(id));`);
  const ROLES = ctx.CONFIDENTIAL_MODULES.cases; const ALL_CASES = ['psc', 'lgd'];
  const TYPES = ['GBV', 'Abuse', 'Custody', 'Widowhood Rights', 'Other']; const STAT = ['Open', 'Under Review', 'Referred', 'Closed'];
  const base = [ctx.requireAuth, ctx.requireModule('cases'), ctx.requireRole(...ROLES), ctx.requireOnboardingComplete];
  const mine = (u, c) => ALL_CASES.includes(u.role_key) || c.assigned_to_id === u.id || c.opened_by_id === u.id;
  ctx.caseIsMine = mine;
  const ownSql = (u) => ALL_CASES.includes(u.role_key) ? ['', []] : [' AND (assigned_to_id = ? OR opened_by_id = ?)', [u.id, u.id]];
  const forbid = (req, res, c) => { logAudit({ user: req.session.user, module: 'CONFIDENTIAL: cases', action: 'Blocked: not own case', record_ref: c && c.case_number, ip: req.ip, status: 'failed' }); return ctx.deniedPage(req, res, 'You can only open cases assigned to you or opened by you.'); };

  app.get('/cases', ...base, (req, res) => {
    const u = req.session.user; const { type = '', status = '', q = '' } = req.query; const [own, op] = ownSql(u);
    let sql = `SELECT * FROM cases WHERE 1=1${own}`; const p = [...op];
    if (type) { sql += ` AND case_type = ?`; p.push(type); } if (status) { sql += ` AND status = ?`; p.push(status); } if (q) { sql += ` AND case_number LIKE ?`; p.push(`%${q}%`); }
    const rows = db.prepare(sql + ` ORDER BY id DESC LIMIT 300`).all(...p);
    res.send(renderShell({ title: 'Case Management', activeMenu: ctx.t('cases'), user: u, bodyHtml: `${U.css}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><h2>🛡️ Case Management <span class="badge red">Confidential</span></h2><a href="/cases/new" class="btn orange">➕ Open Case</a></div>
      <p style="font-size:12.5px;color:var(--mute);margin-bottom:14px;">Names are hidden in this list. Open a case to see the beneficiary. ${ALL_CASES.includes(u.role_key) ? '' : 'You see only your own cases.'} Every view is logged.</p>
      <div class="card"><form method="GET" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:14px;"><input class="inp" style="flex:1;min-width:180px;" name="q" value="${esc(q)}" placeholder="Search case number..." />
        <select name="type" class="inp" style="width:auto;"><option value="">All types</option>${TYPES.map(t => `<option ${type === t ? 'selected' : ''}>${t}</option>`).join('')}</select><select name="status" class="inp" style="width:auto;"><option value="">All status</option>${STAT.map(t => `<option ${status === t ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn">Filter</button></form>
      ${rows.length ? U.table(['Case No.', 'Type', 'Status', 'Assigned To', 'Date', ''], rows.map(r => [`<b>${esc(r.case_number)}</b>`, esc(r.case_type), ctx.statusBadge(r.status), esc(r.assigned_to_name || 'Unassigned'), esc(r.case_date || '—'), `<a href="/cases/${r.id}" style="color:var(--navy);font-weight:600;">Open →</a>`])) : ctx.emptyState({ title: 'No cases', message: 'No cases to show.' })}</div>` }));
  });
  app.get('/cases/new', ...base, (req, res) => {
    const u = req.session.user; const workers = db.prepare(`SELECT id, full_name, display_id FROM users WHERE role_key = 'swk' AND status = 'active' ORDER BY full_name`).all().map(w => [w.id, `${w.full_name} (${w.display_id})`]);
    res.send(renderShell({ title: 'Open Case', activeMenu: ctx.t('cases'), user: u, bodyHtml: `${U.css}<a href="/cases" style="font-size:12.5px;color:var(--navy);">← Back</a><div class="card" style="max-width:640px;margin-top:12px;"><h3 style="margin-bottom:14px;">Open a new case</h3><form method="POST" action="/cases/new">
      <div style="margin-bottom:12px;">${U.field('Beneficiary', 'beneficiary_id', { options: U.beneficiaryOptions(), required: true, value: req.query.beneficiary || '' })}</div>
      ${U.row(U.field('Case type', 'case_type', { options: TYPES, required: true }), U.field('Case date', 'case_date', { type: 'date', value: U.today() }))}
      ${ALL_CASES.includes(u.role_key) ? `<div style="margin-bottom:12px;">${U.field('Assign to Social Worker', 'assigned_to_id', { options: workers, blank: '— unassigned —' })}</div>` : '<p style="font-size:12.5px;color:var(--mute);margin-bottom:12px;">This case will be assigned to you.</p>'}
      <div style="margin-bottom:16px;">${U.field('Description', 'description', { rows: 4, required: true })}</div><button class="btn orange">Open case</button></form></div>` }));
  });
  app.post('/cases/new', ...base, U.safe((req, res) => {
    const u = req.session.user, b = req.body; const ben = db.prepare(`SELECT u.id, b.vulnerability_category FROM users u JOIN beneficiaries b ON b.user_id = u.id WHERE u.id = ? AND u.role_key = 'ben'`).get(b.beneficiary_id);
    if (!ben || !TYPES.includes(b.case_type) || !ctx.nul(b.description)) return U.fail(req, res, 'Choose a beneficiary, a case type and describe the case.', '/cases/new');
    let aid = u.role_key === 'swk' ? u.id : (Number(b.assigned_to_id) || null); let aname = null;
    if (aid) { const w = db.prepare(`SELECT id, full_name FROM users WHERE id = ? AND role_key = 'swk'`).get(aid); if (!w) return U.fail(req, res, 'Choose a valid Social Worker.', '/cases/new'); aname = w.full_name; }
    const no = nextNumber('CAS');
    const r = db.transaction(() => { const x = db.prepare(`INSERT INTO cases (case_number, beneficiary_id, case_type, description, assigned_to_id, assigned_to_name, opened_by, opened_by_id, case_date) VALUES (?,?,?,?,?,?,?,?,?)`).run(no, ben.id, b.case_type, ctx.nul(b.description), aid, aname, u.full_name, u.id, ctx.nul(b.case_date) || U.today());
      if (b.case_type === 'GBV' && !ben.vulnerability_category) db.prepare(`UPDATE beneficiaries SET vulnerability_category = 'GBV Survivor' WHERE user_id = ?`).run(ben.id); return x; })();
    logAudit({ user: u, module: 'CONFIDENTIAL: cases', action: 'Case opened (created)', record_ref: no, ip: req.ip });
    res.redirect('/cases/' + r.lastInsertRowid);
  }));
  app.get('/cases/:id', ...base, (req, res) => {
    const u = req.session.user; const c = db.prepare(`SELECT c.*, x.full_name, x.display_id FROM cases c JOIN users x ON x.id = c.beneficiary_id WHERE c.id = ?`).get(req.params.id);
    if (!c) return res.redirect('/cases'); if (!mine(u, c)) return forbid(req, res, c);
    logAudit({ user: u, module: 'CONFIDENTIAL: cases', action: 'Case viewed (name revealed)', record_ref: c.case_number, ip: req.ip });
    const notes = db.prepare(`SELECT * FROM case_notes WHERE case_id = ? ORDER BY id DESC`).all(c.id);
    res.send(renderShell({ title: c.case_number, activeMenu: ctx.t('cases'), user: u, bodyHtml: `${U.css}<a href="/cases" style="font-size:12.5px;color:var(--navy);">← Back to cases</a>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:12px;"><div class="card"><h3 style="margin-bottom:12px;">${esc(c.case_number)} ${ctx.statusBadge(c.status)}</h3>${ctx.qvKeyValue({ Beneficiary: `${c.full_name} (${c.display_id})`, Type: c.case_type, Description: c.description, 'Assigned to': c.assigned_to_name, 'Opened by': c.opened_by, Date: c.case_date, Outcome: c.outcome })}
        <form method="POST" action="/cases/${c.id}/status" style="margin-top:14px;">${U.row(U.field('Status', 'status', { options: STAT, value: c.status }), U.field('Outcome', 'outcome', { value: c.outcome }))}<button class="btn">Update</button></form>
        <a class="btn green" style="display:inline-block;margin-top:12px;" href="/referrals/new?case=${c.id}">➡️ Refer</a> <a class="btn" style="display:inline-block;margin-top:12px;background:var(--teal);" href="/documents/new?owner_type=beneficiary&owner_id=${c.beneficiary_id}">📄 Add Document</a></div>
      <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">Case notes</h3><form method="POST" action="/cases/${c.id}/note" style="margin-bottom:14px;">${U.field('Add note', 'note', { rows: 2, required: true })}<button class="btn orange" style="margin-top:8px;">Add note</button></form>
        ${notes.length ? notes.map(n => `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">${esc(n.note)}<div style="font-size:11px;color:var(--mute);">${esc(n.author)} · ${new Date(n.created_at).toLocaleString()}</div></div>`).join('') : '<p style="color:var(--mute);font-size:13px;">No notes yet.</p>'}</div></div>` }));
  });
  const own = (req, res) => { const c = db.prepare(`SELECT * FROM cases WHERE id = ?`).get(req.params.id); if (!c) { res.redirect('/cases'); return null; } if (!mine(req.session.user, c)) { forbid(req, res, c); return null; } return c; };
  app.post('/cases/:id/status', ...base, U.safe((req, res) => { const c = own(req, res); if (!c) return; if (!STAT.includes(req.body.status)) return U.fail(req, res, 'Unknown status.', '/cases/' + c.id); db.prepare(`UPDATE cases SET status=?, outcome=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(req.body.status, ctx.nul(req.body.outcome), c.id); logAudit({ user: req.session.user, module: 'CONFIDENTIAL: cases', action: 'Case status updated', record_ref: c.case_number, old_value: c.status, new_value: req.body.status, ip: req.ip }); res.redirect('/cases/' + c.id); }));
  app.post('/cases/:id/note', ...base, U.safe((req, res) => { const c = own(req, res); if (!c) return; const n = ctx.nul(req.body.note); if (!n) return U.fail(req, res, 'Please write the note.', '/cases/' + c.id); db.prepare(`INSERT INTO case_notes (case_id, note, author, author_id) VALUES (?,?,?,?)`).run(c.id, n, req.session.user.full_name, req.session.user.id); logAudit({ user: req.session.user, module: 'CONFIDENTIAL: cases', action: 'Case note added', record_ref: c.case_number, ip: req.ip }); res.redirect('/cases/' + c.id); }));
};
