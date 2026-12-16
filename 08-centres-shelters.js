/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 8: CENTRES & SHELTERS
   Types: Women Development Centre, Skills Centre, Shelter, Day Care, Resource Centre.
   Registration number prefix CTR. Occupancy = beneficiaries placed in the centre.
     GET /centres  /centres/new  /centres/:id   POST new, :id/status
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS centres (
    id INTEGER PRIMARY KEY AUTOINCREMENT, smart_number TEXT UNIQUE, centre_name TEXT NOT NULL, centre_type TEXT NOT NULL, location TEXT, capacity INTEGER NOT NULL DEFAULT 20,
    status TEXT NOT NULL DEFAULT 'Active', notes TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP);`);
  const TYPES = ['Women Development Centre', 'Skills Centre', 'Shelter', 'Day Care', 'Resource Centre'];
  const STATUSES = ['Active', 'Under Maintenance', 'Closed'];
  const READ = ['psc', 'dir', 'spo', 'swk', 'stf']; const WRITE = ['psc', 'dir', 'spo'];
  const base = (roles) => [ctx.requireAuth, ctx.requireRole(...roles), ctx.requireStaffFeature('centres'), ctx.requireOnboardingComplete];
  ctx.centreOccupants = (id) => db.prepare(`SELECT COUNT(*) n FROM beneficiaries b JOIN users u ON u.id = b.user_id WHERE b.centre_id = ? AND u.status = 'active'`).get(id).n;

  app.get('/centres', ...base(READ), (req, res) => {
    const { type = '', status = '', q = '' } = req.query;
    let sql = `SELECT * FROM centres WHERE 1=1`; const p = [];
    if (type) { sql += ` AND centre_type = ?`; p.push(type); }
    if (status) { sql += ` AND status = ?`; p.push(status); }
    if (q) { sql += ` AND (smart_number LIKE ? OR centre_name LIKE ? OR location LIKE ?)`; p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    const rows = db.prepare(sql + ` ORDER BY centre_name LIMIT 300`).all(...p);
    const canWrite = WRITE.includes(req.session.user.role_key);
    res.send(renderShell({ title: 'Centres & Shelters', activeMenu: ctx.t('centres'), user: req.session.user, bodyHtml: `${U.css}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><h2>🏢 Centres &amp; Shelters</h2>${canWrite ? '<a href="/centres/new" class="btn orange">➕ Register Centre</a>' : ''}</div>
      <div class="card"><form method="GET" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;"><input class="inp" style="flex:1;min-width:200px;" name="q" value="${esc(q)}" placeholder="Search number / name / location..." />
        <select name="type" class="inp" style="width:auto;"><option value="">All Types</option>${TYPES.map(t => `<option ${type === t ? 'selected' : ''}>${t}</option>`).join('')}</select>
        <select name="status" class="inp" style="width:auto;"><option value="">All Status</option>${STATUSES.map(t => `<option ${status === t ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn">Filter</button></form>
      ${rows.length ? U.table(['No.', 'Name', 'Type', 'Location', 'Occupancy', 'Status'], rows.map(r => [ctx.qvTrigger('centre', r.id, r.smart_number), `<a href="/centres/${r.id}" style="color:var(--navy);font-weight:600;">${esc(r.centre_name)}</a>`, esc(r.centre_type), esc(r.location || '—'), `${ctx.centreOccupants(r.id)} / ${r.capacity}`, ctx.statusBadge(r.status)])) : ctx.emptyState({ title: 'No centres yet', message: 'Register the first centre or shelter.', actionLabel: canWrite ? '➕ Register Centre' : null, actionHref: '/centres/new' })}</div>` }));
  });
  app.get('/centres/new', ...base(WRITE), (req, res) => res.send(renderShell({ title: 'Register Centre', activeMenu: ctx.t('centres'), user: req.session.user, bodyHtml: `${U.css}<a href="/centres" style="font-size:12.5px;color:var(--navy);">← Back to Centres</a>
    <div class="card" style="max-width:600px;margin-top:12px;"><h3 style="margin-bottom:14px;">➕ Register Centre / Shelter</h3><form method="POST" action="/centres/new">
    ${U.row(U.field('Centre Name', 'centre_name', { required: true }), U.field('Type', 'centre_type', { options: TYPES, required: true }))}
    ${U.row(U.field('Location (LGA / address)', 'location'), U.field('Capacity', 'capacity', { type: 'number', value: 30, required: true }), U.field('Status', 'status', { options: STATUSES }))}
    <div style="margin-bottom:16px;">${U.field('Notes', 'notes', { rows: 2 })}</div><button class="btn orange">Create Centre</button></form></div>` })));
  app.post('/centres/new', ...base(WRITE), U.safe((req, res) => {
    const b = req.body; const name = ctx.nul(b.centre_name);
    if (!name || !TYPES.includes(b.centre_type)) return U.fail(req, res, 'Please enter the centre name and choose a type.', '/centres/new');
    const no = nextNumber('CTR');
    const r = db.prepare(`INSERT INTO centres (smart_number, centre_name, centre_type, location, capacity, status, notes) VALUES (?,?,?,?,?,?,?)`).run(no, name, b.centre_type, ctx.nul(b.location), Math.max(1, parseInt(b.capacity, 10) || 1), STATUSES.includes(b.status) ? b.status : 'Active', ctx.nul(b.notes));
    logAudit({ user: req.session.user, module: 'Centres & Shelters', action: 'Centre Registered', record_ref: no });
    res.redirect('/centres/' + r.lastInsertRowid);
  }));
  app.get('/centres/:id', ...base(READ), (req, res) => {
    const c = db.prepare(`SELECT * FROM centres WHERE id = ?`).get(req.params.id);
    if (!c) return res.status(404).send(renderShell({ title: 'Not Found', user: req.session.user, bodyHtml: '<div class="card">Centre not found.</div>' }));
    const can = ctx.canAccessModule(req.session.user, 'beneficiaries');
    const res_ = can ? db.prepare(`SELECT u.id, u.display_id, u.full_name FROM beneficiaries b JOIN users u ON u.id = b.user_id WHERE b.centre_id = ? AND u.status = 'active' ORDER BY u.full_name`).all(c.id) : [];
    res.send(renderShell({ title: c.smart_number, activeMenu: ctx.t('centres'), user: req.session.user, bodyHtml: `${U.css}<a href="/centres" style="font-size:12.5px;color:var(--navy);">← Back to Centres</a>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;margin-top:12px;"><div class="card"><h3 style="font-size:14px;margin-bottom:12px;">${esc(c.centre_name)}</h3>
      ${ctx.qvKeyValue({ 'No.': c.smart_number, Type: c.centre_type, Location: c.location, Capacity: c.capacity, Occupancy: `${ctx.centreOccupants(c.id)} / ${c.capacity}`, Status: c.status, Notes: c.notes })}
      ${WRITE.includes(req.session.user.role_key) ? `<form method="POST" action="/centres/${c.id}/status" style="display:flex;gap:8px;margin-top:14px;"><select name="status" class="inp">${STATUSES.map(s => `<option ${c.status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn">Update</button></form>` : ''}
      <a href="/tag/centre/${c.id}" target="_blank" class="btn" style="display:block;text-align:center;margin-top:12px;background:var(--teal);">🏷️ Print Centre Tag / QR</a></div>
      <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">Residents / placed here</h3>${res_.length ? res_.map(i => `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;"><a href="/beneficiaries/${i.id}" style="color:var(--navy);font-weight:600;">${esc(i.full_name)}</a> <span style="color:var(--mute);">${esc(i.display_id)}</span></div>`).join('') : `<p style="color:var(--mute);font-size:13px;">${can ? 'Nobody placed here.' : 'Not available for your role.'}</p>`}</div></div>` }));
  });
  app.post('/centres/:id/status', ...base(WRITE), U.safe((req, res) => {
    const c = db.prepare(`SELECT * FROM centres WHERE id = ?`).get(req.params.id);
    if (c && STATUSES.includes(req.body.status)) { db.prepare(`UPDATE centres SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(req.body.status, c.id); logAudit({ user: req.session.user, module: 'Centres & Shelters', action: 'Status Changed', record_ref: c.smart_number, old_value: c.status, new_value: req.body.status }); }
    res.redirect('/centres/' + req.params.id);
  }));
  ctx.registerQuickView('centre', (id) => {
    const s = db.prepare(`SELECT * FROM centres WHERE id = ?`).get(id); if (!s) return `<div class="qv-loading">Centre not found.</div>`;
    return `<div style="text-align:center;margin-bottom:14px;"><div style="font-size:28px;">🏢</div><div style="font-weight:700;">${esc(s.smart_number)}</div><div style="margin-top:6px;">${ctx.statusBadge(s.status)}</div></div>${ctx.qvKeyValue({ Name: s.centre_name, Type: s.centre_type, Location: s.location, Occupancy: `${ctx.centreOccupants(s.id)} / ${s.capacity}` })}<a href="/centres/${s.id}" class="btn orange" style="display:block;text-align:center;margin-top:14px;">Open details →</a>`;
  });
};
