/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 35: PROGRAMMES & ENROLMENT
   Empowerment, skills, literacy and awareness programmes (PRG) and enrolments (ENR).
     GET /programmes  /programmes/new  /programmes/:id        POST new
     GET /enrolments  /enrolments/new                         POST new, :id/update
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS programmes (
    id INTEGER PRIMARY KEY AUTOINCREMENT, programme_number TEXT UNIQUE, name TEXT NOT NULL, programme_type TEXT NOT NULL, description TEXT, start_date TEXT, end_date TEXT, capacity INTEGER DEFAULT 30,
    status TEXT NOT NULL DEFAULT 'Planned', centre_id INTEGER, coordinator TEXT, created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS enrolments (
    id INTEGER PRIMARY KEY AUTOINCREMENT, enrolment_number TEXT UNIQUE, programme_id INTEGER NOT NULL, beneficiary_id INTEGER NOT NULL, status TEXT NOT NULL DEFAULT 'Enrolled', completion_date TEXT, remarks TEXT,
    enrolled_by TEXT, enrolled_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (programme_id, beneficiary_id), FOREIGN KEY (programme_id) REFERENCES programmes(id), FOREIGN KEY (beneficiary_id) REFERENCES users(id));`);
  const TYPES = ['Empowerment', 'Skills', 'Literacy', 'Awareness']; const PST = ['Planned', 'Ongoing', 'Completed', 'Cancelled']; const EST = ['Enrolled', 'Completed', 'Dropped'];
  const PROG_READ = ['psc', 'dir', 'spo', 'wdo', 'stf']; const PROG_WRITE = ['psc', 'dir', 'spo', 'wdo'];
  const ENR_ROLES = ['psc', 'dir', 'spo', 'wdo', 'rec', 'stf']; const ENR_WRITE = ['psc', 'dir', 'spo', 'wdo', 'rec'];
  const pb = (roles) => [ctx.requireAuth, ctx.requireModule('programmes'), ctx.requireRole(...roles), ctx.requireStaffFeature('programmes'), ctx.requireOnboardingComplete];
  const eb = (roles) => [ctx.requireAuth, ctx.requireModule('enrolments'), ctx.requireRole(...roles), ctx.requireStaffFeature('enrolments'), ctx.requireOnboardingComplete];
  const progOptions = () => db.prepare(`SELECT id, programme_number, name FROM programmes WHERE status IN ('Planned','Ongoing') ORDER BY name`).all().map(p => [p.id, `${p.name} (${p.programme_number})`]);
  const enrolled = (pid) => db.prepare(`SELECT COUNT(*) n FROM enrolments WHERE programme_id = ? AND status = 'Enrolled'`).get(pid).n;

  app.get('/programmes', ...pb(PROG_READ), (req, res) => {
    const rows = db.prepare(`SELECT p.*, c.centre_name FROM programmes p LEFT JOIN centres c ON c.id = p.centre_id ORDER BY p.id DESC LIMIT 200`).all();
    res.send(renderShell({ title: 'Programmes', activeMenu: ctx.t('programmes'), user: req.session.user, bodyHtml: `${U.css}<div style="display:flex;justify-content:space-between;margin-bottom:14px;"><h2>🎓 Programmes</h2>${PROG_WRITE.includes(req.session.user.role_key) ? '<a href="/programmes/new" class="btn orange">➕ New Programme</a>' : ''}</div>
      <div class="card">${rows.length ? U.table(['No.', 'Programme', 'Type', 'Dates', 'Enrolled', 'Centre', 'Status'], rows.map(r => [`<a href="/programmes/${r.id}" style="color:var(--navy);font-weight:600;">${esc(r.programme_number)}</a>`, esc(r.name), r.programme_type, esc([r.start_date, r.end_date].filter(Boolean).join(' → ') || '—'), `${enrolled(r.id)} / ${r.capacity}`, esc(r.centre_name || '—'), ctx.statusBadge(r.status)])) : ctx.emptyState({ title: 'No programmes', message: 'Create the first programme.' })}</div>` }));
  });
  app.get('/programmes/new', ...pb(PROG_WRITE), (req, res) => res.send(renderShell({ title: 'New Programme', activeMenu: ctx.t('programmes'), user: req.session.user, bodyHtml: `${U.css}<a href="/programmes" style="font-size:12.5px;color:var(--navy);">← Back</a><div class="card" style="max-width:620px;margin-top:12px;"><h3 style="margin-bottom:14px;">New programme</h3><form method="POST" action="/programmes/new">
    ${U.row(U.field('Name', 'name', { required: true }), U.field('Type', 'programme_type', { options: TYPES }))}${U.row(U.field('Start date', 'start_date', { type: 'date' }), U.field('End date', 'end_date', { type: 'date' }), U.field('Capacity', 'capacity', { type: 'number', value: 30 }))}
    ${U.row(U.field('Centre (optional)', 'centre_id', { options: U.centreOptions(), blank: '— none —' }), U.field('Coordinator', 'coordinator'), U.field('Status', 'status', { options: PST }))}<div style="margin-bottom:16px;">${U.field('Description', 'description', { rows: 2 })}</div><button class="btn orange">Create</button></form></div>` })));
  app.post('/programmes/new', ...pb(PROG_WRITE), U.safe((req, res) => {
    const b = req.body; const name = ctx.nul(b.name); if (!name || !TYPES.includes(b.programme_type)) return U.fail(req, res, 'Enter the programme name and choose a type.', '/programmes/new');
    if (b.start_date && b.end_date && b.end_date < b.start_date) return U.fail(req, res, 'The end date cannot be before the start date.', '/programmes/new');
    const no = nextNumber('PRG'); const r = db.prepare(`INSERT INTO programmes (programme_number, name, programme_type, description, start_date, end_date, capacity, status, centre_id, coordinator, created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
      .run(no, name, b.programme_type, ctx.nul(b.description), ctx.nul(b.start_date), ctx.nul(b.end_date), Math.max(1, parseInt(b.capacity, 10) || 30), PST.includes(b.status) ? b.status : 'Planned', Number(b.centre_id) || null, ctx.nul(b.coordinator), req.session.user.full_name);
    logAudit({ user: req.session.user, module: 'Programmes', action: 'Programme Created', record_ref: no }); res.redirect('/programmes/' + r.lastInsertRowid);
  }));
  app.get('/programmes/:id', ...pb(PROG_READ), (req, res) => {
    const p = db.prepare(`SELECT * FROM programmes WHERE id = ?`).get(req.params.id); if (!p) return res.redirect('/programmes');
    const en = db.prepare(`SELECT e.*, u.full_name, u.display_id FROM enrolments e JOIN users u ON u.id = e.beneficiary_id WHERE e.programme_id = ? ORDER BY e.id DESC`).all(p.id); const done = en.filter(e => e.status === 'Completed').length;
    res.send(renderShell({ title: p.programme_number, activeMenu: ctx.t('programmes'), user: req.session.user, bodyHtml: `${U.css}<a href="/programmes" style="font-size:12.5px;color:var(--navy);">← Back</a><div style="display:grid;grid-template-columns:1fr 1.4fr;gap:18px;margin-top:12px;">
      <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">${esc(p.name)}</h3>${ctx.qvKeyValue({ 'No.': p.programme_number, Type: p.programme_type, Coordinator: p.coordinator, Start: p.start_date, End: p.end_date, Capacity: p.capacity, Status: p.status, 'Completion': en.length ? `${done} of ${en.length}` : '—', Description: p.description })}<a class="btn orange" style="display:block;text-align:center;margin-top:14px;" href="/enrolments/new?programme=${p.id}">➕ Enrol a beneficiary</a></div>
      <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">Participants</h3>${en.length ? en.map(e => `<div style="padding:7px 0;border-bottom:1px solid var(--border);font-size:13px;">${esc(e.full_name)} <span style="color:var(--mute);">${esc(e.display_id)} · ${esc(e.enrolment_number)}</span> ${ctx.statusBadge(e.status)}</div>`).join('') : '<p style="color:var(--mute);font-size:13px;">No participants yet.</p>'}</div></div>` }));
  });
  app.get('/enrolments', ...eb(ENR_ROLES), (req, res) => {
    const { programme = '', status = '' } = req.query; let sql = `SELECT e.*, u.full_name, u.display_id, p.name pname FROM enrolments e JOIN users u ON u.id = e.beneficiary_id JOIN programmes p ON p.id = e.programme_id WHERE 1=1`; const a = [];
    if (programme) { sql += ` AND e.programme_id = ?`; a.push(programme); } if (status) { sql += ` AND e.status = ?`; a.push(status); }
    const rows = db.prepare(sql + ` ORDER BY e.id DESC LIMIT 300`).all(...a); const canW = ENR_WRITE.includes(req.session.user.role_key);
    res.send(renderShell({ title: 'Enrolments', activeMenu: ctx.t('enrolments'), user: req.session.user, bodyHtml: `${U.css}<div style="display:flex;justify-content:space-between;margin-bottom:14px;"><h2>📝 Enrolments</h2>${canW ? '<a href="/enrolments/new" class="btn orange">➕ New Enrolment</a>' : ''}</div>
      <div class="card"><form method="GET" style="display:flex;gap:10px;margin-bottom:14px;"><select name="programme" class="inp" style="width:auto;"><option value="">All programmes</option>${db.prepare(`SELECT id, name FROM programmes ORDER BY name`).all().map(p => `<option value="${p.id}" ${String(programme) === String(p.id) ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select><select name="status" class="inp" style="width:auto;"><option value="">All status</option>${EST.map(s => `<option ${status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn">Filter</button></form>
      ${rows.length ? U.table(['No.', 'Beneficiary', 'Programme', 'Status', 'Completed', ...(canW ? ['Update'] : [])], rows.map(r => [esc(r.enrolment_number), `${esc(r.full_name)} <span style="color:var(--mute);">${esc(r.display_id)}</span>`, esc(r.pname), ctx.statusBadge(r.status), esc(r.completion_date || '—'), ...(canW ? [`<form method="POST" action="/enrolments/${r.id}/update" style="display:flex;gap:6px;"><select name="status" class="inp" style="padding:4px;font-size:12px;">${EST.map(s => `<option ${r.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn" style="padding:4px 10px;font-size:11.5px;">Save</button></form>`] : [])])) : ctx.emptyState({ title: 'No enrolments', message: 'Nobody enrolled yet.' })}</div>` }));
  });
  app.get('/enrolments/new', ...eb(ENR_WRITE), (req, res) => res.send(renderShell({ title: 'New Enrolment', activeMenu: ctx.t('enrolments'), user: req.session.user, bodyHtml: `${U.css}<a href="/enrolments" style="font-size:12.5px;color:var(--navy);">← Back</a><div class="card" style="max-width:560px;margin-top:12px;"><h3 style="margin-bottom:14px;">Enrol a beneficiary</h3><form method="POST" action="/enrolments/new">
    <div style="margin-bottom:12px;">${U.field('Programme', 'programme_id', { options: progOptions(), required: true, value: req.query.programme || '' })}</div><div style="margin-bottom:12px;">${U.field('Beneficiary', 'beneficiary_id', { options: U.beneficiaryOptions(), required: true })}</div><div style="margin-bottom:16px;">${U.field('Remarks', 'remarks')}</div><button class="btn orange">Enrol</button></form></div>` })));
  app.post('/enrolments/new', ...eb(ENR_WRITE), U.safe((req, res) => {
    const b = req.body; const p = db.prepare(`SELECT * FROM programmes WHERE id = ? AND status IN ('Planned','Ongoing')`).get(b.programme_id); const ben = db.prepare(`SELECT id FROM users WHERE id = ? AND role_key = 'ben' AND status = 'active'`).get(b.beneficiary_id);
    if (!p || !ben) return U.fail(req, res, 'Choose an open programme and an active beneficiary.', '/enrolments/new');
    if (enrolled(p.id) >= p.capacity) return U.fail(req, res, 'This programme is full.', '/enrolments/new');
    if (db.prepare(`SELECT 1 FROM enrolments WHERE programme_id = ? AND beneficiary_id = ?`).get(p.id, ben.id)) return U.fail(req, res, 'This beneficiary is already enrolled in this programme.', '/enrolments/new');
    const no = nextNumber('ENR'); db.prepare(`INSERT INTO enrolments (enrolment_number, programme_id, beneficiary_id, remarks, enrolled_by) VALUES (?,?,?,?,?)`).run(no, p.id, ben.id, ctx.nul(b.remarks), req.session.user.full_name);
    logAudit({ user: req.session.user, module: 'Enrolments', action: 'Beneficiary Enrolled', record_ref: no }); res.redirect('/enrolments');
  }));
  app.post('/enrolments/:id/update', ...eb(ENR_WRITE), U.safe((req, res) => {
    const e = db.prepare(`SELECT * FROM enrolments WHERE id = ?`).get(req.params.id); if (!e || !EST.includes(req.body.status)) return res.redirect('/enrolments');
    db.prepare(`UPDATE enrolments SET status = ?, completion_date = CASE WHEN ? = 'Completed' THEN date('now') ELSE NULL END WHERE id = ?`).run(req.body.status, req.body.status, e.id);
    logAudit({ user: req.session.user, module: 'Enrolments', action: 'Enrolment Updated', record_ref: e.enrolment_number, old_value: e.status, new_value: req.body.status }); res.redirect('/enrolments');
  }));
};
