/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 12: DOCUMENTS
   ----------------------------------------------------------------------------
   Registration forms, certificates, court orders, referral letters and reports. Linked to a
   beneficiary, a staff member, a centre or general. Court Orders and Referral Letters are
   CONFIDENTIAL: only the roles that may open Case Management can see or download them.
     GET /documents  /documents/new  /documents/:id   POST new, reupload
   Files are served only through the authenticated /uploads route.
============================================================================ */

module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx;
  const { esc } = ctx;
  const U = ctx.ui;

  db.exec(`
    CREATE TABLE IF NOT EXISTS documents (
      id           INTEGER PRIMARY KEY AUTOINCREMENT,
      doc_id       TEXT UNIQUE,
      title        TEXT NOT NULL,
      category     TEXT NOT NULL,
      owner_type   TEXT DEFAULT 'general',    -- beneficiary | staff | centre | general
      owner_id     INTEGER,
      file_path    TEXT NOT NULL,
      file_type    TEXT,
      version      INTEGER DEFAULT 1,
      parent_doc   INTEGER,
      description  TEXT,
      uploaded_by  TEXT,
      uploaded_at  TEXT DEFAULT CURRENT_TIMESTAMP
    );
  `);

  const CATEGORIES = ['Registration Form', 'Certificate', 'Court Order', 'Referral Letter', 'Report', 'Other'];
  const CONF = ctx.CONFIDENTIAL_DOC_CATEGORIES;
  const ROLES = ['psc', 'dir', 'ict', 'reg', 'spo', 'wdo', 'swk', 'rec', 'lgd', 'fin', 'stf'];
  const WRITE = ['psc', 'dir', 'reg', 'spo', 'wdo', 'swk', 'rec', 'lgd', 'fin', 'stf'];
  const base = (roles) => [ctx.requireAuth, ctx.requireModule('documents'), ctx.requireRole(...roles), ctx.requireStaffFeature('documents'), ctx.requireOnboardingComplete];
  const upload = ctx.makeUpload('doc', 15);
  const canSeeConf = (u) => ctx.CASE_ROLES.includes(u.role_key);
  const visibleCategories = (u) => canSeeConf(u) ? CATEGORIES : CATEGORIES.filter(c => !CONF.includes(c));
  // Beneficiary-linked documents also need beneficiary access
  const mayOpen = (u, d) => !(CONF.includes(d.category) && !canSeeConf(u)) && !(d.owner_type === 'beneficiary' && !ctx.canAccessModule(u, 'beneficiaries'));

  function ownerLabel(t, id) {
    if (!id) return '—';
    if (t === 'beneficiary' || t === 'staff') { const u = db.prepare(`SELECT full_name, display_id FROM users WHERE id = ?`).get(id); return u ? `${u.full_name} (${u.display_id})` : '—'; }
    if (t === 'centre') { const c = db.prepare(`SELECT smart_number, centre_name FROM centres WHERE id = ?`).get(id); return c ? `${c.centre_name} (${c.smart_number})` : '—'; }
    return '—';
  }
  const noAccess = (req, res) => ctx.deniedPage(req, res, 'This document is confidential or linked to a beneficiary you may not open.');

  app.get('/documents', ...base(ROLES), (req, res) => {
    const u = req.session.user;
    const { category = '', owner_type = '', q = '' } = req.query;
    let sql = `SELECT * FROM documents WHERE parent_doc IS NULL`; const p = [];
    if (category) { sql += ` AND category = ?`; p.push(category); }
    if (owner_type) { sql += ` AND owner_type = ?`; p.push(owner_type); }
    if (q) { sql += ` AND (title LIKE ? OR doc_id LIKE ?)`; p.push(`%${q}%`, `%${q}%`); }
    const rows = db.prepare(sql + ` ORDER BY id DESC LIMIT 300`).all(...p).filter(d => mayOpen(u, d));
    const filter = `<form method="GET" action="/documents" style="display:flex;gap:10px;flex-wrap:wrap;margin-bottom:16px;">
      <input type="text" name="q" value="${esc(q)}" placeholder="Search title / doc number..." class="inp" style="flex:1;min-width:200px;" />
      <select name="category" class="inp" style="width:auto;"><option value="">All Categories</option>${visibleCategories(u).map(c => `<option ${category === c ? 'selected' : ''}>${c}</option>`).join('')}</select>
      <select name="owner_type" class="inp" style="width:auto;"><option value="">All Linked To</option>${['beneficiary', 'staff', 'centre', 'general'].map(o => `<option value="${o}" ${owner_type === o ? 'selected' : ''}>${o}</option>`).join('')}</select>
      <button class="btn" type="submit">Filter</button></form>`;
    const table = rows.length ? U.table(['Doc No.', 'Title', 'Category', 'Linked To', 'Uploaded'],
      rows.map(r => [ctx.qvTrigger('document', r.id, r.doc_id), esc(r.title), `<span class="badge ${CONF.includes(r.category) ? 'red' : 'gray'}">${esc(r.category)}</span>`, esc(ownerLabel(r.owner_type, r.owner_id)), new Date(r.uploaded_at).toLocaleDateString()]))
      : ctx.emptyState({ title: 'No documents', message: 'Upload the first document.', actionLabel: WRITE.includes(u.role_key) ? '📄 Upload Document' : null, actionHref: '/documents/new' });
    res.send(renderShell({ title: 'Documents', activeMenu: ctx.t('documents'), user: u, bodyHtml: `${U.css}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><h2>📄 Documents</h2>${WRITE.includes(u.role_key) ? '<a href="/documents/new" class="btn orange">📄 Upload Document</a>' : ''}</div>
      <div class="card">${filter}${table}</div>` }));
  });

  app.get('/documents/new', ...base(WRITE), (req, res) => {
    const u = req.session.user;
    const { owner_type = 'general', owner_id = '' } = req.query;
    const benOpts = ctx.canAccessModule(u, 'beneficiaries') ? U.beneficiaryOptions() : [];
    const staffOpts = db.prepare(`SELECT id, display_id, full_name FROM users WHERE role_key != 'inm' ORDER BY full_name LIMIT 500`).all().map(r => [r.id, `${r.full_name || ''} (${r.display_id})`]);
    const centreOpts = U.centreOptions();
    const sel = (name, opts, wanted) => `<div id="w_${name}" style="display:${owner_type === name ? 'block' : 'none'};margin-bottom:12px;">${U.field('Select ' + name, 'owner_id_' + name, { options: opts, value: owner_type === name ? owner_id : '' })}</div>`;
    res.send(renderShell({ title: 'Upload Document', activeMenu: ctx.t('documents'), user: u, bodyHtml: `${U.css}
      <a href="/documents" style="font-size:12.5px;color:var(--navy);">← Back to Documents</a>
      <div class="card" style="max-width:600px;margin-top:12px;"><h3 style="margin-bottom:14px;">📄 Upload Document</h3>
      <form method="POST" action="/documents/new" enctype="multipart/form-data">
        <div style="margin-bottom:12px;">${U.field('Title', 'title', { required: true })}</div>
        ${U.row(U.field('Category', 'category', { options: visibleCategories(u), required: true }), U.field('Link To', 'owner_type', { options: [['general', 'General (not linked)'], ['beneficiary', 'Beneficiary'], ['staff', 'Staff'], ['centre', 'Centre']], value: owner_type }))}
        ${sel('beneficiary', benOpts)}${sel('staff', staffOpts)}${sel('centre', centreOpts)}
        <div style="margin-bottom:12px;">${U.field('Description (optional)', 'description', { rows: 2 })}</div>
        <div style="margin-bottom:16px;"><label class="lbl">File</label><input type="file" name="file" required /></div>
        <button class="btn orange" type="submit">Upload</button></form></div>
      <script>(function(){var s=document.querySelector('select[name=owner_type]');function sync(){['beneficiary','staff','centre'].forEach(function(n){var w=document.getElementById('w_'+n);if(w)w.style.display=s.value===n?'block':'none';});}s.addEventListener('change',sync);sync();})();</script>` }));
  });

  app.post('/documents/new', ...base(WRITE), upload.single('file'), (req, res) => {
    const u = req.session.user;
    const drop = () => { if (req.file) require('fs').unlink(req.file.path, () => {}); };
    try {
      if (!req.file) return U.fail(req, res, 'Please choose a file to upload.', '/documents/new');
      const b = req.body;
      const title = ctx.nul(b.title);
      if (!title || !visibleCategories(u).includes(b.category)) { drop(); return U.fail(req, res, 'Please enter a title and choose a category you are allowed to use.', '/documents/new'); }
      const ot = ['beneficiary', 'staff', 'centre'].includes(b.owner_type) ? b.owner_type : 'general';
      let oid = ot === 'general' ? null : Number(b['owner_id_' + ot]) || null;
      if (ot === 'beneficiary' && !ctx.canAccessModule(u, 'beneficiaries')) { drop(); return noAccess(req, res); }
      const docId = nextNumber('DOC');
      const r = db.prepare(`INSERT INTO documents (doc_id, title, category, owner_type, owner_id, file_path, file_type, version, description, uploaded_by) VALUES (?,?,?,?,?,?,?,1,?,?)`)
        .run(docId, title, b.category, ot, oid, `/uploads/${req.file.filename}`, req.file.mimetype, ctx.nul(b.description), u.full_name);
      logAudit({ user: u, module: 'Documents', action: 'Document Uploaded', record_ref: docId, new_value: { title, category: b.category, owner_type: ot } });
      res.redirect(`/documents/${r.lastInsertRowid}`);
    } catch (e) { drop(); console.error('[WOMEN-AFFAIRS] doc upload:', e.message); return U.fail(req, res, ctx.friendlyDbError(e), '/documents/new'); }
  });

  app.get('/documents/:id', ...base(ROLES), (req, res) => {
    const u = req.session.user;
    const d = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id);
    if (!d) return res.status(404).send(renderShell({ title: 'Not Found', user: u, bodyHtml: '<div class="card">Document not found.</div>' }));
    if (!mayOpen(u, d)) { logAudit({ user: u, module: 'Documents', action: 'Blocked document view', record_ref: d.doc_id, status: 'failed', ip: req.ip }); return noAccess(req, res); }
    if (CONF.includes(d.category)) logAudit({ user: u, module: 'CONFIDENTIAL: documents', action: 'Document viewed', record_ref: d.doc_id, ip: req.ip });
    const rootId = d.parent_doc || d.id;
    const versions = db.prepare(`SELECT * FROM documents WHERE id = ? OR parent_doc = ? ORDER BY version DESC`).all(rootId, rootId);
    const isImg = /image\//.test(d.file_type || ''), isPdf = /pdf/.test(d.file_type || '');
    res.send(renderShell({ title: d.title, activeMenu: ctx.t('documents'), user: u, bodyHtml: `${U.css}
      <a href="/documents" style="font-size:12.5px;color:var(--navy);">← Back to Documents</a>
      <div style="display:grid;grid-template-columns:1.3fr 1fr;gap:18px;margin-top:12px;">
        <div class="card"><h3 style="margin-bottom:12px;">${esc(d.title)}</h3>
          ${isImg ? `<img src="${esc(d.file_path)}" style="width:100%;border-radius:8px;border:1px solid var(--border);" />` : isPdf ? `<iframe src="${esc(d.file_path)}" style="width:100%;height:420px;border:1px solid var(--border);border-radius:8px;"></iframe>` : '<div style="padding:30px;text-align:center;background:var(--bg);border-radius:8px;">📎<br/>This file type cannot be previewed. Use Download.</div>'}
          <a href="${esc(d.file_path)}" download class="btn orange" style="display:block;text-align:center;margin-top:14px;">⬇️ Download</a></div>
        <div><div class="card" style="margin-bottom:16px;"><h3 style="font-size:14px;margin-bottom:12px;">Document Info</h3>
          ${ctx.qvKeyValue({ 'Doc No.': d.doc_id, Category: d.category, 'Linked To': ownerLabel(d.owner_type, d.owner_id), Version: d.version, 'Uploaded By': d.uploaded_by, 'Uploaded On': new Date(d.uploaded_at).toLocaleString(), Description: d.description })}
          ${WRITE.includes(u.role_key) ? `<form method="POST" action="/documents/${rootId}/reupload" enctype="multipart/form-data" style="margin-top:14px;border-top:1px solid var(--border);padding-top:14px;"><label class="lbl">Upload New Version</label><input type="file" name="file" required style="margin-bottom:8px;" /><button class="btn" style="background:var(--purple);width:100%;" type="submit">🔄 Upload New Version</button></form>` : ''}</div>
          <div class="card"><h3 style="font-size:14px;margin-bottom:12px;">Version History</h3>${versions.map(v => `<div style="display:flex;justify-content:space-between;padding:8px 0;border-bottom:1px solid var(--border);font-size:12.5px;"><a href="/documents/${v.id}" style="color:var(--navy);font-weight:600;">v${v.version} ${v.id == d.id ? '(current)' : ''}</a><span style="color:var(--mute);">${new Date(v.uploaded_at).toLocaleDateString()}</span></div>`).join('')}</div></div></div>` }));
  });

  app.post('/documents/:id/reupload', ...base(WRITE), upload.single('file'), (req, res) => {
    const u = req.session.user;
    const drop = () => { if (req.file) require('fs').unlink(req.file.path, () => {}); };
    try {
      const root = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(req.params.id);
      if (!root || !req.file) { drop(); return res.redirect('/documents'); }
      if (!mayOpen(u, root)) { drop(); return noAccess(req, res); }
      const latest = db.prepare(`SELECT MAX(version) v FROM documents WHERE id = ? OR parent_doc = ?`).get(root.id, root.id).v || 1;
      const docId = nextNumber('DOC');
      const r = db.prepare(`INSERT INTO documents (doc_id, title, category, owner_type, owner_id, file_path, file_type, version, parent_doc, description, uploaded_by) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(docId, root.title, root.category, root.owner_type, root.owner_id, `/uploads/${req.file.filename}`, req.file.mimetype, latest + 1, root.id, root.description, u.full_name);
      logAudit({ user: u, module: 'Documents', action: 'New Version Uploaded', record_ref: root.doc_id, new_value: { version: latest + 1 } });
      res.redirect(`/documents/${r.lastInsertRowid}`);
    } catch (e) { drop(); return U.fail(req, res, ctx.friendlyDbError(e), '/documents'); }
  });

  ctx.registerQuickView('document', (id, req) => {
    const d = db.prepare(`SELECT * FROM documents WHERE id = ?`).get(id);
    if (!d) return '<div class="qv-loading">Document not found.</div>';
    if (!mayOpen(req.session.user, d)) return '<div class="qv-loading">You are not allowed to view this document.</div>';
    return `<div style="text-align:center;margin-bottom:14px;font-size:30px;">📄</div>${ctx.qvKeyValue({ Title: d.title, 'Doc No.': d.doc_id, Category: d.category, 'Linked To': ownerLabel(d.owner_type, d.owner_id), Version: d.version, Uploaded: new Date(d.uploaded_at).toLocaleDateString() })}
      <a href="/documents/${d.id}" class="btn orange" style="display:block;text-align:center;margin-top:14px;">Open details →</a>`;
  });
};
