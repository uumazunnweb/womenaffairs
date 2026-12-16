/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 36: COOPERATIVES & GROUPS (prefix COP)
   Group name, activity, leader and members.
     GET /cooperatives  /cooperatives/new  /cooperatives/:id   POST new, :id/member, :id/member/:mid/remove
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS cooperatives (
    id INTEGER PRIMARY KEY AUTOINCREMENT, group_number TEXT UNIQUE, group_name TEXT NOT NULL, activity TEXT, status TEXT NOT NULL DEFAULT 'Active', notes TEXT, created_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
    CREATE TABLE IF NOT EXISTS cooperative_members (
    id INTEGER PRIMARY KEY AUTOINCREMENT, group_id INTEGER NOT NULL, beneficiary_id INTEGER NOT NULL, member_role TEXT NOT NULL DEFAULT 'Member', joined_at TEXT DEFAULT CURRENT_TIMESTAMP, UNIQUE (group_id, beneficiary_id),
    FOREIGN KEY (group_id) REFERENCES cooperatives(id), FOREIGN KEY (beneficiary_id) REFERENCES users(id));`);
  const ROLES = ['psc', 'dir', 'spo', 'wdo', 'stf']; const WRITE = ['psc', 'dir', 'spo', 'wdo']; const MROLES = ['Member', 'Leader', 'Secretary', 'Treasurer'];
  const base = (roles) => [ctx.requireAuth, ctx.requireModule('cooperatives'), ctx.requireRole(...roles), ctx.requireStaffFeature('cooperatives'), ctx.requireOnboardingComplete];
  const members = (id) => db.prepare(`SELECT m.*, u.full_name, u.display_id FROM cooperative_members m JOIN users u ON u.id = m.beneficiary_id WHERE m.group_id = ? ORDER BY (m.member_role = 'Leader') DESC, u.full_name`).all(id);
  app.get('/cooperatives', ...base(ROLES), (req, res) => {
    const rows = db.prepare(`SELECT c.*, (SELECT COUNT(*) FROM cooperative_members m WHERE m.group_id = c.id) n, (SELECT u.full_name FROM cooperative_members m JOIN users u ON u.id = m.beneficiary_id WHERE m.group_id = c.id AND m.member_role = 'Leader' LIMIT 1) leader FROM cooperatives c ORDER BY c.id DESC LIMIT 300`).all();
    res.send(renderShell({ title: 'Cooperatives & Groups', activeMenu: ctx.t('cooperatives'), user: req.session.user, bodyHtml: `${U.css}<div style="display:flex;justify-content:space-between;margin-bottom:14px;"><h2>🤝 Cooperatives &amp; Groups</h2>${WRITE.includes(req.session.user.role_key) ? '<a href="/cooperatives/new" class="btn orange">➕ New Group</a>' : ''}</div>
      <div class="card">${rows.length ? U.table(['No.', 'Group', 'Activity', 'Leader', 'Members', 'Status'], rows.map(r => [`<a href="/cooperatives/${r.id}" style="color:var(--navy);font-weight:600;">${esc(r.group_number)}</a>`, esc(r.group_name), esc(r.activity || '—'), esc(r.leader || '—'), r.n, ctx.statusBadge(r.status)])) : ctx.emptyState({ title: 'No groups', message: 'Register the first cooperative or group.' })}</div>` }));
  });
  app.get('/cooperatives/new', ...base(WRITE), (req, res) => res.send(renderShell({ title: 'New Group', activeMenu: ctx.t('cooperatives'), user: req.session.user, bodyHtml: `${U.css}<a href="/cooperatives" style="font-size:12.5px;color:var(--navy);">← Back</a><div class="card" style="max-width:560px;margin-top:12px;"><h3 style="margin-bottom:14px;">New cooperative / group</h3><form method="POST" action="/cooperatives/new">
    <div style="margin-bottom:12px;">${U.field('Group name', 'group_name', { required: true })}</div><div style="margin-bottom:12px;">${U.field('Activity', 'activity', { placeholder: 'e.g. tailoring, farming, soap making' })}</div><div style="margin-bottom:16px;">${U.field('Notes', 'notes', { rows: 2 })}</div><button class="btn orange">Create</button></form></div>` })));
  app.post('/cooperatives/new', ...base(WRITE), U.safe((req, res) => {
    const n = ctx.nul(req.body.group_name); if (!n) return U.fail(req, res, 'Enter the group name.', '/cooperatives/new'); const no = nextNumber('COP');
    const r = db.prepare(`INSERT INTO cooperatives (group_number, group_name, activity, notes, created_by) VALUES (?,?,?,?,?)`).run(no, n, ctx.nul(req.body.activity), ctx.nul(req.body.notes), req.session.user.full_name);
    logAudit({ user: req.session.user, module: 'Cooperatives', action: 'Group Created', record_ref: no }); res.redirect('/cooperatives/' + r.lastInsertRowid);
  }));
  app.get('/cooperatives/:id', ...base(ROLES), (req, res) => {
    const c = db.prepare(`SELECT * FROM cooperatives WHERE id = ?`).get(req.params.id); if (!c) return res.redirect('/cooperatives'); const ms = members(c.id); const canW = WRITE.includes(req.session.user.role_key);
    res.send(renderShell({ title: c.group_number, activeMenu: ctx.t('cooperatives'), user: req.session.user, bodyHtml: `${U.css}<a href="/cooperatives" style="font-size:12.5px;color:var(--navy);">← Back</a><div style="display:grid;grid-template-columns:1fr 1.4fr;gap:18px;margin-top:12px;">
      <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">${esc(c.group_name)}</h3>${ctx.qvKeyValue({ 'No.': c.group_number, Activity: c.activity, Members: ms.length, Status: c.status, Notes: c.notes })}
        ${canW ? `<form method="POST" action="/cooperatives/${c.id}/member" style="margin-top:14px;">${U.field('Add member', 'beneficiary_id', { options: U.beneficiaryOptions(), required: true })}<div style="margin-top:8px;">${U.field('Role in group', 'member_role', { options: MROLES })}</div><button class="btn orange" style="margin-top:8px;">Add</button></form>` : ''}</div>
      <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">Members</h3>${ms.length ? ms.map(m => `<div style="padding:7px 0;border-bottom:1px solid var(--border);font-size:13px;display:flex;justify-content:space-between;"><span>${esc(m.full_name)} <span style="color:var(--mute);">${esc(m.display_id)}</span> ${m.member_role !== 'Member' ? `<span class="badge orange">${m.member_role}</span>` : ''}</span>${canW ? `<form method="POST" action="/cooperatives/${c.id}/member/${m.id}/remove"><button class="btn" style="padding:3px 9px;font-size:11px;background:var(--red);">Remove</button></form>` : ''}</div>`).join('') : '<p style="color:var(--mute);font-size:13px;">No members yet.</p>'}</div></div>` }));
  });
  app.post('/cooperatives/:id/member', ...base(WRITE), U.safe((req, res) => {
    const c = db.prepare(`SELECT * FROM cooperatives WHERE id = ?`).get(req.params.id); const ben = db.prepare(`SELECT id FROM users WHERE id = ? AND role_key = 'ben' AND status = 'active'`).get(req.body.beneficiary_id);
    if (!c || !ben) return U.fail(req, res, 'Choose an active beneficiary.', '/cooperatives/' + req.params.id);
    const role = MROLES.includes(req.body.member_role) ? req.body.member_role : 'Member';
    if (db.prepare(`SELECT 1 FROM cooperative_members WHERE group_id = ? AND beneficiary_id = ?`).get(c.id, ben.id)) return U.fail(req, res, 'She is already a member of this group.', '/cooperatives/' + c.id);
    db.transaction(() => { if (role === 'Leader') db.prepare(`UPDATE cooperative_members SET member_role = 'Member' WHERE group_id = ? AND member_role = 'Leader'`).run(c.id); db.prepare(`INSERT INTO cooperative_members (group_id, beneficiary_id, member_role) VALUES (?,?,?)`).run(c.id, ben.id, role); })();
    logAudit({ user: req.session.user, module: 'Cooperatives', action: 'Member Added', record_ref: c.group_number }); res.redirect('/cooperatives/' + c.id);
  }));
  app.post('/cooperatives/:id/member/:mid/remove', ...base(WRITE), U.safe((req, res) => { db.prepare(`DELETE FROM cooperative_members WHERE id = ? AND group_id = ?`).run(req.params.mid, req.params.id); logAudit({ user: req.session.user, module: 'Cooperatives', action: 'Member Removed', record_ref: 'group ' + req.params.id }); res.redirect('/cooperatives/' + req.params.id); }));
};
