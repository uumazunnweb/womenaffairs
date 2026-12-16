/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 10: BENEFICIARY REGISTRATION & MANAGEMENT
   A beneficiary is a row in `users` (role_key 'ben', prefix BEN) plus a row in
   `beneficiaries`. Login is OPTIONAL (notifications, chat, own programme status).
   The vulnerability category "GBV Survivor" is restricted: only the roles that
   may open Case Management (psc, lgd, swk) can see, set or filter it.
     GET /beneficiaries  /beneficiaries/new  /beneficiaries/:id  /beneficiaries/:id/edit
============================================================================ */
const fs = require('fs');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS beneficiaries (
    id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER UNIQUE NOT NULL, date_of_birth TEXT, marital_status TEXT, state_of_origin TEXT, lga TEXT, community TEXT, nin_number TEXT,
    address TEXT, occupation_skill TEXT, education_level TEXT, vulnerability_category TEXT, centre_id INTEGER, notes TEXT,
    FOREIGN KEY (user_id) REFERENCES users(id), FOREIGN KEY (centre_id) REFERENCES centres(id));`);
  try { db.exec(`ALTER TABLE users ADD COLUMN registered_by TEXT`); } catch (e) { /* exists */ }
  const MARITAL = ['Single', 'Married', 'Widowed', 'Divorced', 'Separated'];
  const EDU = ['None', 'Primary', 'Secondary', 'Vocational / Technical', 'Tertiary'];
  const CATS_ALL = ['Widow', 'GBV Survivor', 'IDP', 'Person with Disability', 'Youth', 'Other'];
  const RESTRICTED_CAT = 'GBV Survivor';
  const READ = ['psc', 'dir', 'reg', 'spo', 'wdo', 'swk', 'rec', 'out', 'lgd', 'fin', 'stf'];
  const WRITE = ctx.BENEFICIARY_WRITE_ROLES;
  const upload = ctx.makeUpload('ben', 5);
  const base = (roles) => [ctx.requireAuth, ctx.requireRole(...roles), ctx.requireStaffFeature('beneficiaries'), ctx.requireOnboardingComplete];
  const catView = (u) => ctx.CASE_ROLES.includes(u.role_key);
  const catOptions = (u) => catView(u) ? CATS_ALL : CATS_ALL.filter(c => c !== RESTRICTED_CAT);
  // What a user may see of the category (survivor category is hidden from everybody else)
  const catShown = (u, c) => (!c ? '—' : (c === RESTRICTED_CAT && !catView(u) ? '—' : c));
  ctx.catShown = catShown; ctx.RESTRICTED_CAT = RESTRICTED_CAT;
  const drop = (f) => { if (f) fs.unlink(f.path, () => {}); };
  const get = (id) => db.prepare(`SELECT u.*, b.date_of_birth, b.marital_status, b.state_of_origin, b.lga, b.community, b.nin_number, b.address, b.occupation_skill, b.education_level, b.vulnerability_category, b.centre_id, c.centre_name, c.smart_number AS centre_ref
    FROM users u JOIN beneficiaries b ON b.user_id = u.id LEFT JOIN centres c ON c.id = b.centre_id WHERE u.id = ? AND u.role_key = 'ben'`).get(id);

  function form(v, action, u, isNew) {
    const progs = isNew ? db.prepare(`SELECT id, programme_number, name FROM programmes WHERE status IN ('Planned','Ongoing') ORDER BY name`).all().map(p => [p.id, `${p.name} (${p.programme_number})`]) : [];
    const groups = isNew ? db.prepare(`SELECT id, group_number, group_name FROM cooperatives WHERE status = 'Active' ORDER BY group_name`).all().map(p => [p.id, `${p.group_name} (${p.group_number})`]) : [];
    return `<form method="POST" action="${action}" ${isNew ? 'enctype="multipart/form-data"' : ''}>
      ${U.row(U.field('Full Name', 'full_name', { required: true, value: v.full_name }), U.field('Date of Birth', 'date_of_birth', { type: 'date', value: v.date_of_birth }), U.field('Marital Status', 'marital_status', { options: MARITAL, blank: '— choose —', value: v.marital_status }))}
      ${U.row(U.field('State', 'state_of_origin', { value: v.state_of_origin }), U.field('LGA', 'lga', { value: v.lga }), U.field('Community', 'community', { value: v.community }))}
      ${U.row(U.field('NIN (optional)', 'nin_number', { value: v.nin_number }), U.field('Phone (optional)', 'phone', { value: v.phone }), U.field('Email (optional)', 'email', { type: 'email', value: v.email }))}
      ${U.row(U.field('Occupation / Skill', 'occupation_skill', { value: v.occupation_skill }), U.field('Education Level', 'education_level', { options: EDU, blank: '— choose —', value: v.education_level }), U.field('Vulnerability Category', 'vulnerability_category', { options: catOptions(u), blank: '— none —', value: catShown(u, v.vulnerability_category) === '—' ? '' : v.vulnerability_category }))}
      <div style="margin-bottom:12px;">${U.field('Home Address', 'address', { value: v.address })}</div>
      ${U.row(U.field('Centre / Shelter (if placed)', 'centre_id', { options: U.centreOptions(), blank: '— not placed —', value: v.centre_id }),
        isNew ? U.field('Programme (optional)', 'programme_id', { options: progs, blank: '— none yet —' }) : '', isNew ? U.field('Cooperative / Group (optional)', 'group_id', { options: groups, blank: '— none —' }) : '')}
      ${isNew ? `<div style="margin-bottom:12px;"><label class="lbl">Photo (optional)</label><input type="file" name="photo" accept="image/*" /></div>
      <div style="margin-bottom:16px;"><label class="lbl"><input type="checkbox" name="allow_login" value="1" /> Allow her to log in (needs an email or phone) — she will see notifications, chat and her own programme status</label></div>` : ''}
      <button class="btn orange" type="submit">Save</button></form>`;
  }

  app.get('/beneficiaries', ...base(READ), (req, res) => {
    const u = req.session.user; const { category = '', lga = '', centre = '', q = '' } = req.query;
    let sql = `SELECT u.id, u.display_id, u.full_name, u.status, b.vulnerability_category, b.lga, c.centre_name,
      (SELECT g.name FROM enrolments e JOIN programmes g ON g.id = e.programme_id WHERE e.beneficiary_id = u.id AND e.status = 'Enrolled' ORDER BY e.id DESC LIMIT 1) programme
      FROM users u JOIN beneficiaries b ON b.user_id = u.id LEFT JOIN centres c ON c.id = b.centre_id WHERE u.role_key = 'ben' AND u.status = 'active'`; const p = [];
    if (category && (category !== RESTRICTED_CAT || catView(u))) { sql += ` AND b.vulnerability_category = ?`; p.push(category); }
    if (lga) { sql += ` AND b.lga LIKE ?`; p.push(`%${lga}%`); }
    if (centre) { sql += ` AND b.centre_id = ?`; p.push(centre); }
    if (q) { sql += ` AND (u.full_name LIKE ? OR u.display_id LIKE ?)`; p.push(`%${q}%`, `%${q}%`); }
    const rows = db.prepare(sql + ` ORDER BY u.id DESC LIMIT 300`).all(...p);
    const canWrite = WRITE.includes(u.role_key);
    res.send(renderShell({ title: 'Beneficiaries', activeMenu: ctx.t('beneficiaries'), user: u, bodyHtml: `${U.css}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><h2>👩 Beneficiary Management</h2>${canWrite ? '<a href="/beneficiaries/new" class="btn orange">➕ Register Beneficiary</a>' : ''}</div>
      <div class="card"><form method="GET" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;"><input class="inp" style="flex:1;min-width:180px;" name="q" value="${esc(q)}" placeholder="Search name / number..." /><input class="inp" style="width:140px;" name="lga" value="${esc(lga)}" placeholder="LGA" />
        <select name="category" class="inp" style="width:auto;"><option value="">All Categories</option>${catOptions(u).map(c => `<option ${category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
        <select name="centre" class="inp" style="width:auto;"><option value="">All Centres</option>${U.centreOptions().map(([v, l]) => `<option value="${v}" ${String(centre) === String(v) ? 'selected' : ''}>${esc(l)}</option>`).join('')}</select><button class="btn">Filter</button></form>
      ${rows.length ? U.table(['Number', 'Name', 'Category', 'LGA', 'Programme', 'Centre', ''], rows.map(r => [ctx.qvTrigger('beneficiary', r.id, r.display_id), esc(r.full_name), esc(catShown(u, r.vulnerability_category)), esc(r.lga || '—'), esc(r.programme || '—'), esc(r.centre_name || '—'), `<a href="/beneficiaries/${r.id}" style="color:var(--navy);font-weight:600;">View →</a>`])) : ctx.emptyState({ title: 'No beneficiaries', message: 'Register the first beneficiary.', actionLabel: canWrite ? '➕ Register Beneficiary' : null, actionHref: '/beneficiaries/new' })}</div>` }));
  });

  app.get('/beneficiaries/new', ...base(WRITE), (req, res) => res.send(renderShell({ title: 'Register Beneficiary', activeMenu: ctx.t('beneficiaries'), user: req.session.user, bodyHtml: `${U.css}<a href="/beneficiaries" style="font-size:12.5px;color:var(--navy);">← Back</a>
    <div class="card" style="max-width:780px;margin-top:12px;"><h3 style="margin-bottom:14px;">➕ Register New Beneficiary</h3>${form({}, '/beneficiaries/new', req.session.user, true)}</div>` })));

  app.post('/beneficiaries/new', ...base(WRITE), upload.single('photo'), (req, res) => {
    const b = req.body, u = req.session.user;
    try {
      const name = ctx.nul(b.full_name);
      if (!name) { drop(req.file); return U.fail(req, res, 'Please enter the beneficiary\'s full name.', '/beneficiaries/new'); }
      if (req.file && !/^image\//.test(req.file.mimetype)) { drop(req.file); return U.fail(req, res, 'The photo must be an image file (JPG or PNG).', '/beneficiaries/new'); }
      const cat = ctx.nul(b.vulnerability_category);
      if (cat && !catOptions(u).includes(cat)) { drop(req.file); return U.fail(req, res, 'Please choose a valid vulnerability category.', '/beneficiaries/new'); }
      const email = ctx.nul(b.email), phone = ctx.nul(b.phone);
      if (b.allow_login && !email && !phone) { drop(req.file); return U.fail(req, res, 'To allow login, enter an email or a phone number (the registration number can also be used to log in).', '/beneficiaries/new'); }
      const centreId = Number(b.centre_id) || null;
      if (centreId) { const c = db.prepare(`SELECT * FROM centres WHERE id = ?`).get(centreId); if (!c) { drop(req.file); return U.fail(req, res, 'The selected centre no longer exists.', '/beneficiaries/new'); } if (c.status !== 'Active') { drop(req.file); return U.fail(req, res, 'That centre is not active.', '/beneficiaries/new'); } if (ctx.centreOccupants(centreId) >= c.capacity) { drop(req.file); return U.fail(req, res, 'That centre is already full. Choose another.', '/beneficiaries/new'); } }
      const displayId = nextNumber('BEN'); const photo = req.file ? `/uploads/${req.file.filename}` : null;
      const temp = b.allow_login ? 'Ben@' + crypto.randomInt(100000, 999999) + 'x' : null;
      const newId = db.transaction(() => {
        const r = db.prepare(`INSERT INTO users (display_id, full_name, email, phone, password_hash, role_key, status, must_change_pw, profile_complete, photo_path, registered_by) VALUES (?,?,?,?,?,'ben','active',?,1,?,?)`)
          .run(displayId, name, email ? email.toLowerCase() : null, phone, temp ? bcrypt.hashSync(temp, 10) : null, temp ? 1 : 0, photo, u.full_name);
        db.prepare(`INSERT INTO beneficiaries (user_id, date_of_birth, marital_status, state_of_origin, lga, community, nin_number, address, occupation_skill, education_level, vulnerability_category, centre_id) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(r.lastInsertRowid, ctx.nul(b.date_of_birth), ctx.nul(b.marital_status), ctx.nul(b.state_of_origin), ctx.nul(b.lga), ctx.nul(b.community), ctx.nul(b.nin_number), ctx.nul(b.address), ctx.nul(b.occupation_skill), ctx.nul(b.education_level), cat, centreId);
        const pid = Number(b.programme_id) || null;
        if (pid) db.prepare(`INSERT INTO enrolments (enrolment_number, programme_id, beneficiary_id, status, enrolled_by) VALUES (?,?,?,'Enrolled',?)`).run(nextNumber('ENR'), pid, r.lastInsertRowid, u.full_name);
        const gid = Number(b.group_id) || null;
        if (gid) db.prepare(`INSERT INTO cooperative_members (group_id, beneficiary_id, member_role) VALUES (?,?, 'Member')`).run(gid, r.lastInsertRowid);
        return r.lastInsertRowid;
      })();
      logAudit({ user: u, module: 'Beneficiary Management', action: 'Beneficiary Registered', record_ref: displayId, new_value: { full_name: name, login: !!temp } });
      res.send(renderShell({ title: 'Beneficiary Registered', activeMenu: ctx.t('beneficiaries'), user: u, bodyHtml: `<div class="card" style="max-width:480px;margin:40px auto;text-align:center;"><div style="font-size:36px;">✅</div><h3 style="color:var(--green);margin:10px 0;">Beneficiary registered</h3>
        <div style="background:#3E1F63;color:#F0E3FF;padding:14px;border-radius:8px;font-family:monospace;font-size:13px;text-align:left;margin-bottom:16px;">Number: ${esc(displayId)}${temp ? `<br/>Login: ${esc(email || phone || displayId)}<br/>Temp Password: ${esc(temp)}` : '<br/>No login (record only)'}</div>
        ${temp ? '<p style="font-size:12px;color:var(--mute);margin-bottom:12px;">Give this password to her directly. It is shown only once.</p>' : ''}
        <a href="/beneficiaries/${newId}" class="btn orange">Open Profile</a> <a href="/beneficiaries/${newId}/next_of_kin" class="btn green">➕ Next of Kin / Guarantor</a> <a href="/beneficiaries/new" class="btn" style="background:var(--border);color:var(--text);">Register Another</a></div>` }));
    } catch (e) { drop(req.file); console.error('[WOMEN-AFFAIRS] beneficiary register:', e.message); return U.fail(req, res, ctx.friendlyDbError(e), '/beneficiaries/new'); }
  });

  app.get('/beneficiaries/:id', ...base(READ), (req, res) => {
    const u = req.session.user; const t = get(req.params.id);
    if (!t) return res.status(404).send(renderShell({ title: 'Not Found', user: u, bodyHtml: '<div class="card">Beneficiary not found.</div>' }));
    const canWrite = WRITE.includes(u.role_key);
    const enr = db.prepare(`SELECT e.*, g.name, g.programme_number FROM enrolments e JOIN programmes g ON g.id = e.programme_id WHERE e.beneficiary_id = ? ORDER BY e.id DESC`).all(t.id);
    const grp = db.prepare(`SELECT c.group_name, c.group_number, m.member_role FROM cooperative_members m JOIN cooperatives c ON c.id = m.group_id WHERE m.beneficiary_id = ?`).all(t.id);
    const nok = db.prepare(`SELECT * FROM next_of_kin WHERE beneficiary_id = ? ORDER BY id DESC LIMIT 5`).all(t.id);
    const photo = t.photo_path ? `<img src="${esc(t.photo_path)}" style="width:110px;height:110px;object-fit:cover;border-radius:50%;margin-bottom:10px;" />` : `<div style="width:110px;height:110px;border-radius:50%;background:var(--navy);color:#fff;display:flex;align-items:center;justify-content:center;font-size:34px;font-weight:800;margin:0 auto 10px;">${esc((t.full_name || '?').charAt(0).toUpperCase())}</div>`;
    const d = { 'Date of Birth': t.date_of_birth, 'Marital Status': t.marital_status, 'State / LGA': [t.state_of_origin, t.lga].filter(Boolean).join(' / '), Community: t.community, NIN: t.nin_number, Phone: t.phone, Email: t.email, Address: t.address, 'Occupation / Skill': t.occupation_skill, Education: t.education_level, 'Vulnerability Category': catShown(u, t.vulnerability_category), Centre: t.centre_name, 'Login enabled': t.password_hash ? 'Yes' : 'No' };
    res.send(renderShell({ title: t.full_name, activeMenu: ctx.t('beneficiaries'), user: u, bodyHtml: `${U.css}<a href="/beneficiaries" style="font-size:12.5px;color:var(--navy);">← Back</a>
      <div style="display:grid;grid-template-columns:280px 1fr;gap:18px;margin-top:12px;"><div class="card" style="text-align:center;">${photo}<h3>${esc(t.full_name)}</h3><p style="color:var(--mute);font-size:12.5px;">${esc(t.display_id)}</p>
        <a href="/tag/user/${t.id}" target="_blank" class="btn" style="background:var(--teal);width:100%;display:block;margin:10px 0 8px;">🏷️ Print Beneficiary ID Card</a>
        ${canWrite ? `<a href="/beneficiaries/${t.id}/edit" class="btn" style="width:100%;display:block;margin-bottom:8px;">✏️ Edit Record</a>` : ''}
        <a href="/beneficiaries/${t.id}/next_of_kin" class="btn green" style="width:100%;display:block;margin-bottom:8px;">👪 Next of Kin &amp; Guarantors</a>
        ${ctx.canAccessModule(u, 'documents') ? `<a href="/documents/new?owner_type=beneficiary&owner_id=${t.id}" class="btn orange" style="width:100%;display:block;">📄 Add Document</a>` : ''}</div>
      <div><div class="card" style="margin-bottom:16px;"><h3 style="font-size:14px;margin-bottom:12px;">Beneficiary Details</h3>${ctx.qvKeyValue(d)}</div>
        <div class="card" style="margin-bottom:16px;"><h3 style="font-size:14px;margin-bottom:12px;">Programmes</h3>${enr.length ? enr.map(e => `<div style="padding:7px 0;border-bottom:1px solid var(--border);font-size:13px;">${esc(e.name)} <span style="color:var(--mute);">${esc(e.programme_number)}</span> ${ctx.statusBadge(e.status)}</div>`).join('') : '<p style="color:var(--mute);font-size:13px;">Not enrolled.</p>'}
          ${grp.length ? `<h3 style="font-size:14px;margin:14px 0 8px;">Cooperative / Group</h3>${grp.map(g => `<div style="font-size:13px;">${esc(g.group_name)} <span style="color:var(--mute);">${esc(g.group_number)} · ${esc(g.member_role)}</span></div>`).join('')}` : ''}</div>
        <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">Next of Kin &amp; Guarantors</h3>${nok.length ? nok.map(k => `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:13px;">${esc(k.full_name)} <span style="color:var(--mute);">(${esc(k.relationship || '—')})</span> ${k.is_guarantor ? '<span class="badge orange">Guarantor</span>' : ''}</div>`).join('') : '<p style="color:var(--mute);font-size:13px;">None recorded.</p>'}</div></div></div>` }));
  });

  app.get('/beneficiaries/:id/edit', ...base(WRITE), (req, res) => {
    const t = get(req.params.id); if (!t) return res.status(404).send('Beneficiary not found.');
    res.send(renderShell({ title: 'Edit Beneficiary', activeMenu: ctx.t('beneficiaries'), user: req.session.user, bodyHtml: `${U.css}<a href="/beneficiaries/${t.id}" style="font-size:12.5px;color:var(--navy);">← Back to profile</a>
      <div class="card" style="max-width:780px;margin-top:12px;"><h3 style="margin-bottom:14px;">✏️ Edit — ${esc(t.full_name)} (${esc(t.display_id)})</h3>${form(t, `/beneficiaries/${t.id}/edit`, req.session.user, false)}</div>` }));
  });
  app.post('/beneficiaries/:id/edit', ...base(WRITE), (req, res) => {
    const t = get(req.params.id); if (!t) return res.status(404).send('Beneficiary not found.'); const b = req.body, u = req.session.user;
    try {
      const name = ctx.nul(b.full_name); if (!name) return U.fail(req, res, 'Please enter the full name.', `/beneficiaries/${t.id}/edit`);
      // a role that cannot see the category must never change or wipe it
      let cat = t.vulnerability_category;
      if (catView(u)) cat = ctx.nul(b.vulnerability_category); else if (ctx.nul(b.vulnerability_category) && t.vulnerability_category !== RESTRICTED_CAT && catOptions(u).includes(b.vulnerability_category)) cat = b.vulnerability_category;
      const centreId = Number(b.centre_id) || null;
      if (centreId && centreId !== t.centre_id) { const c = db.prepare(`SELECT * FROM centres WHERE id = ?`).get(centreId); if (!c || c.status !== 'Active') return U.fail(req, res, 'Choose an active centre.', `/beneficiaries/${t.id}/edit`); if (ctx.centreOccupants(centreId) >= c.capacity) return U.fail(req, res, 'That centre is already full.', `/beneficiaries/${t.id}/edit`); }
      db.transaction(() => {
        db.prepare(`UPDATE users SET full_name = ?, email = ?, phone = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?`).run(name, ctx.nul(b.email) ? ctx.nul(b.email).toLowerCase() : null, ctx.nul(b.phone), t.id);
        db.prepare(`UPDATE beneficiaries SET date_of_birth=?, marital_status=?, state_of_origin=?, lga=?, community=?, nin_number=?, address=?, occupation_skill=?, education_level=?, vulnerability_category=?, centre_id=? WHERE user_id=?`)
          .run(ctx.nul(b.date_of_birth), ctx.nul(b.marital_status), ctx.nul(b.state_of_origin), ctx.nul(b.lga), ctx.nul(b.community), ctx.nul(b.nin_number), ctx.nul(b.address), ctx.nul(b.occupation_skill), ctx.nul(b.education_level), cat, centreId, t.id);
      })();
      logAudit({ user: u, module: 'Beneficiary Management', action: 'Beneficiary Updated', record_ref: t.display_id });
      res.redirect(`/beneficiaries/${t.id}`);
    } catch (e) { return U.fail(req, res, ctx.friendlyDbError(e), `/beneficiaries/${t.id}/edit`); }
  });

  ctx.registerQuickView('beneficiary', (id, req) => {
    const u = req.session.user; if (!ctx.canAccessModule(u, 'beneficiaries')) return `<div class="qv-loading">You are not allowed to view this record.</div>`;
    const t = get(id); if (!t) return `<div class="qv-loading">Beneficiary not found.</div>`;
    return `<div style="text-align:center;margin-bottom:14px;"><div style="font-weight:700;">${esc(t.full_name)}</div><div style="font-size:12px;color:var(--mute);">${esc(t.display_id)}</div></div>${ctx.qvKeyValue({ Category: catShown(u, t.vulnerability_category), LGA: t.lga, Centre: t.centre_name, Skill: t.occupation_skill })}<a href="/beneficiaries/${t.id}" class="btn orange" style="display:block;text-align:center;margin-top:14px;">Open full profile →</a>`;
  });
};
