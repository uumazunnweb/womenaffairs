/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 30: NEXT OF KIN & GUARANTORS
   Linked to a beneficiary. A next of kin can also be flagged as a guarantor (used for loans).
     GET/POST /beneficiaries/:id/next_of_kin
============================================================================ */

module.exports = function (app, ctx) {
  const { db, renderShell, logAudit } = ctx;
  const { esc } = ctx;
  const U = ctx.ui;
  db.exec(`
    CREATE TABLE IF NOT EXISTS next_of_kin (
      id INTEGER PRIMARY KEY AUTOINCREMENT, beneficiary_id INTEGER NOT NULL, full_name TEXT NOT NULL, phone TEXT, email TEXT, nin_number TEXT,
      relationship TEXT, address TEXT, is_guarantor INTEGER NOT NULL DEFAULT 0, photo_path TEXT, registered_by TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (beneficiary_id) REFERENCES users(id)
    );
  `);
  const READ = ['psc', 'dir', 'reg', 'spo', 'wdo', 'swk', 'rec', 'out', 'lgd', 'fin', 'stf'];
  const WRITE = ['psc', 'dir', 'reg', 'spo', 'wdo', 'rec', 'out'];
  const upload = ctx.makeUpload('nok', 5);
  const base = (roles) => [ctx.requireAuth, ctx.requireRole(...roles), ctx.requireStaffFeature('beneficiaries'), ctx.requireOnboardingComplete];

  app.get('/beneficiaries/:id/next_of_kin', ...base(READ), (req, res) => {
    const inm = db.prepare(`SELECT id, full_name, display_id FROM users WHERE id = ? AND role_key = 'ben'`).get(req.params.id);
    if (!inm) return res.status(404).send(renderShell({ title: 'Not Found', user: req.session.user, bodyHtml: '<div class="card">Beneficiary not found.</div>' }));
    const list = db.prepare(`SELECT * FROM next_of_kin WHERE beneficiary_id = ? ORDER BY id DESC`).all(inm.id);
    const canWrite = WRITE.includes(req.session.user.role_key);
    res.send(renderShell({ title: 'Next of Kin & Guarantors', activeMenu: ctx.t('beneficiaries'), user: req.session.user, bodyHtml: `${U.css}
      <a href="/beneficiaries/${inm.id}" style="font-size:12.5px;color:var(--navy);">← Back to ${esc(inm.full_name)}</a>
      <h2 style="margin:10px 0 14px;">👪 Next of Kin &amp; Guarantors — ${esc(inm.full_name)} <span style="font-size:13px;color:var(--mute);">${esc(inm.display_id)}</span></h2>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:18px;">
        <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">Recorded</h3>${list.length ? list.map(k => `<div style="padding:10px 0;border-bottom:1px solid var(--border);font-size:13px;display:flex;gap:10px;">${k.photo_path ? `<img src="${esc(k.photo_path)}" style="width:44px;height:44px;border-radius:50%;object-fit:cover;" />` : ''}<div><b>${esc(k.full_name)}</b> ${k.is_guarantor ? '<span class="badge orange">Guarantor</span>' : ''}<div style="color:var(--mute);">${esc(k.relationship || '—')} · ${esc(k.phone || 'no phone')}${k.address ? ' · ' + esc(k.address) : ''}</div></div></div>`).join('') : '<p style="color:var(--mute);font-size:13px;">None yet.</p>'}</div>
        ${canWrite ? `<div class="card"><h3 style="font-size:14px;margin-bottom:12px;">➕ Add</h3><form method="POST" action="/beneficiaries/${inm.id}/next_of_kin" enctype="multipart/form-data">
          ${U.row(U.field('Full Name', 'full_name', { required: true }), U.field('Relationship', 'relationship'))}
          ${U.row(U.field('Phone (optional)', 'phone'), U.field('Email (optional)', 'email', { type: 'email' }))}
          ${U.row(U.field('NIN (optional)', 'nin_number'), U.field('Address', 'address'))}
          <div style="margin-bottom:12px;"><label class="lbl"><input type="checkbox" name="is_guarantor" value="1" /> This person is also a guarantor (for grants / loans)</label></div>
          <div style="margin-bottom:12px;"><label class="lbl">Photo (optional)</label><input type="file" name="photo" accept="image/*" /></div>
          <button class="btn orange">Save</button></form></div>` : ''}</div>` }));
  });

  app.post('/beneficiaries/:id/next_of_kin', ...base(WRITE), upload.single('photo'), (req, res) => {
    const drop = () => { if (req.file) require('fs').unlink(req.file.path, () => {}); };
    try {
      const inm = db.prepare(`SELECT id, display_id FROM users WHERE id = ? AND role_key = 'ben'`).get(req.params.id);
      const name = ctx.nul(req.body.full_name);
      if (!inm || !name) { drop(); return U.fail(req, res, 'Please enter the full name of the next of kin.', `/beneficiaries/${req.params.id}/next_of_kin`); }
      if (req.file && !/^image\//.test(req.file.mimetype)) { drop(); return U.fail(req, res, 'The photo must be an image file.', `/beneficiaries/${inm.id}/next_of_kin`); }
      db.prepare(`INSERT INTO next_of_kin (beneficiary_id, full_name, phone, email, nin_number, relationship, address, is_guarantor, photo_path, registered_by) VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(inm.id, name, ctx.nul(req.body.phone), ctx.nul(req.body.email), ctx.nul(req.body.nin_number), ctx.nul(req.body.relationship), ctx.nul(req.body.address), req.body.is_guarantor ? 1 : 0, req.file ? `/uploads/${req.file.filename}` : null, req.session.user.full_name);
      logAudit({ user: req.session.user, module: 'Next of Kin & Guarantors', action: req.body.is_guarantor ? 'Guarantor Added' : 'Next of Kin Added', record_ref: inm.display_id });
      res.redirect(`/beneficiaries/${inm.id}/next_of_kin`);
    } catch (e) { drop(); return U.fail(req, res, ctx.friendlyDbError(e), `/beneficiaries/${req.params.id}/next_of_kin`); }
  });
};
