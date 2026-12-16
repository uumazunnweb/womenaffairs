/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 13: GRANTS & DISBURSEMENTS
   Cash, tools or loan support to a beneficiary (prefix GRN).
   Workflow:  Pending  ->  Approved (Senior Programme Officer)  ->  Disbursed (Finance & Grants Officer, receipt issued)
              or Rejected.  The person who approves cannot also disburse the same grant.
   Loans need a guarantor (a next of kin flagged as guarantor).
     GET /grants  /grants/new  /grants/:id  /grants/:id/receipt
     POST /grants/new  :id/approve  :id/reject  :id/disburse
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS grants (
    id INTEGER PRIMARY KEY AUTOINCREMENT, grant_number TEXT UNIQUE, beneficiary_id INTEGER NOT NULL, grant_type TEXT NOT NULL, amount REAL NOT NULL DEFAULT 0, items TEXT, purpose TEXT,
    guarantor_id INTEGER, status TEXT NOT NULL DEFAULT 'Pending', requested_by TEXT, requested_by_id INTEGER, approved_by TEXT, approved_by_id INTEGER, approved_at TEXT,
    disbursed_by TEXT, disbursed_by_id INTEGER, disbursed_at TEXT, rejection_reason TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (beneficiary_id) REFERENCES users(id));`);
  const TYPES = ['Cash', 'Tools', 'Loan'];
  const READ = ['psc', 'dir', 'spo', 'fin']; const CREATE = ['psc', 'dir', 'spo']; const APPROVERS = ['spo', 'psc', 'dir']; const DISBURSERS = ['fin', 'psc', 'dir'];
  const base = (roles) => [ctx.requireAuth, ctx.requireModule('grants'), ctx.requireRole(...roles), ctx.requireOnboardingComplete];
  const naira = (n) => '₦' + Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const load = (id) => db.prepare(`SELECT g.*, u.full_name, u.display_id FROM grants g JOIN users u ON u.id = g.beneficiary_id WHERE g.id = ?`).get(id);

  app.get('/grants', ...base(READ), (req, res) => {
    const { status = '', q = '' } = req.query; let sql = `SELECT g.*, u.full_name, u.display_id FROM grants g JOIN users u ON u.id = g.beneficiary_id WHERE 1=1`; const p = [];
    if (status) { sql += ` AND g.status = ?`; p.push(status); } if (q) { sql += ` AND (u.full_name LIKE ? OR u.display_id LIKE ? OR g.grant_number LIKE ?)`; p.push(`%${q}%`, `%${q}%`, `%${q}%`); }
    const rows = db.prepare(sql + ` ORDER BY g.id DESC LIMIT 300`).all(...p);
    const tot = db.prepare(`SELECT COALESCE(SUM(CASE WHEN status='Disbursed' AND strftime('%Y-%m', disbursed_at)=strftime('%Y-%m','now') THEN amount END),0) m, COALESCE(SUM(CASE WHEN status='Disbursed' THEN amount END),0) d, COALESCE(SUM(CASE WHEN status='Approved' THEN amount END),0) a, COUNT(CASE WHEN status='Pending' THEN 1 END) p FROM grants`).get();
    res.send(renderShell({ title: 'Grants & Disbursements', activeMenu: ctx.t('grants'), user: req.session.user, bodyHtml: `${U.css}
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:14px;"><h2>💰 Grants &amp; Disbursements</h2>${CREATE.includes(req.session.user.role_key) ? '<a href="/grants/new" class="btn orange">➕ New Grant Request</a>' : ''}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-bottom:16px;">${[['Disbursed this month', naira(tot.m)], ['Total disbursed', naira(tot.d)], ['Approved, awaiting payment', naira(tot.a)], ['Pending approval', tot.p]].map(([l, v]) => `<div class="card"><div style="font-size:19px;font-weight:800;">${v}</div><div style="font-size:12px;color:var(--mute);">${l}</div></div>`).join('')}</div>
      <div class="card"><form method="GET" style="display:flex;gap:10px;margin-bottom:14px;"><input class="inp" name="q" value="${esc(q)}" placeholder="Search name / number / grant no..." /><select name="status" class="inp" style="width:auto;"><option value="">All status</option>${['Pending', 'Approved', 'Disbursed', 'Rejected'].map(s => `<option ${status === s ? 'selected' : ''}>${s}</option>`).join('')}</select><button class="btn">Filter</button></form>
      ${rows.length ? U.table(['Grant No.', 'Beneficiary', 'Type', 'Amount', 'Status', ''], rows.map(r => [esc(r.grant_number), `${esc(r.full_name)} <span style="color:var(--mute);">${esc(r.display_id)}</span>`, r.grant_type, naira(r.amount), ctx.statusBadge(r.status), `<a href="/grants/${r.id}" style="color:var(--navy);font-weight:600;">Open →</a>`])) : ctx.emptyState({ title: 'No grants', message: 'No grant requests yet.' })}</div>` }));
  });
  app.get('/grants/new', ...base(CREATE), (req, res) => {
    const gs = db.prepare(`SELECT k.id, k.full_name, k.beneficiary_id FROM next_of_kin k WHERE k.is_guarantor = 1`).all();
    res.send(renderShell({ title: 'New Grant Request', activeMenu: ctx.t('grants'), user: req.session.user, bodyHtml: `${U.css}<a href="/grants" style="font-size:12.5px;color:var(--navy);">← Back</a>
      <div class="card" style="max-width:600px;margin-top:12px;"><h3 style="margin-bottom:14px;">New grant request</h3><form method="POST" action="/grants/new">
      <div style="margin-bottom:12px;">${U.field('Beneficiary', 'beneficiary_id', { options: U.beneficiaryOptions(), required: true, value: req.query.beneficiary || '' })}</div>
      ${U.row(U.field('Type', 'grant_type', { options: TYPES, required: true }), U.field('Amount / value (₦)', 'amount', { type: 'number', step: '0.01' }))}
      <div style="margin-bottom:12px;">${U.field('Tools / items (for Tools)', 'items')}</div><div style="margin-bottom:12px;">${U.field('Purpose', 'purpose', { rows: 2, required: true })}</div>
      <div style="margin-bottom:16px;">${U.field('Guarantor (required for Loans)', 'guarantor_id', { options: gs.map(g => [g.id, `${g.full_name} — beneficiary #${g.beneficiary_id}`]), blank: '— none —' })}<div style="font-size:11px;color:var(--mute);margin-top:3px;">Add guarantors first under the beneficiary's Next of Kin &amp; Guarantors page. The guarantor must belong to the same beneficiary.</div></div>
      <button class="btn orange">Submit request</button></form></div>` }));
  });
  app.post('/grants/new', ...base(CREATE), U.safe((req, res) => {
    const b = req.body, u = req.session.user; const type = TYPES.includes(b.grant_type) ? b.grant_type : null;
    const ben = db.prepare(`SELECT id FROM users WHERE id = ? AND role_key = 'ben' AND status = 'active'`).get(b.beneficiary_id);
    const amount = Math.round((Number(b.amount) || 0) * 100) / 100;
    if (!ben || !type || !ctx.nul(b.purpose)) return U.fail(req, res, 'Choose a beneficiary, a type and give the purpose.', '/grants/new');
    if (type !== 'Tools' && !(amount > 0)) return U.fail(req, res, 'Enter an amount greater than zero.', '/grants/new');
    if (type === 'Tools' && !ctx.nul(b.items)) return U.fail(req, res, 'List the tools or items being given.', '/grants/new');
    let gid = Number(b.guarantor_id) || null;
    if (gid && !db.prepare(`SELECT 1 FROM next_of_kin WHERE id = ? AND beneficiary_id = ? AND is_guarantor = 1`).get(gid, ben.id)) return U.fail(req, res, 'That guarantor does not belong to this beneficiary.', '/grants/new');
    if (type === 'Loan' && !gid) return U.fail(req, res, 'A loan needs a guarantor. Add one under the beneficiary\'s Next of Kin & Guarantors first.', '/grants/new');
    const no = nextNumber('GRN');
    const r = db.prepare(`INSERT INTO grants (grant_number, beneficiary_id, grant_type, amount, items, purpose, guarantor_id, requested_by, requested_by_id) VALUES (?,?,?,?,?,?,?,?,?)`).run(no, ben.id, type, amount, ctx.nul(b.items), ctx.nul(b.purpose), gid, u.full_name, u.id);
    logAudit({ user: u, module: 'Grants', action: 'Grant Requested', record_ref: no, new_value: { type, amount } });
    res.redirect('/grants/' + r.lastInsertRowid);
  }));
  app.get('/grants/:id', ...base(READ), (req, res) => {
    const g = load(req.params.id); if (!g) return res.redirect('/grants'); const role = req.session.user.role_key;
    const gu = g.guarantor_id ? db.prepare(`SELECT full_name, phone FROM next_of_kin WHERE id = ?`).get(g.guarantor_id) : null;
    const btn = (a, label, cls, extra = '') => `<form method="POST" action="/grants/${g.id}/${a}" style="display:inline;">${extra}<button class="btn ${cls}">${label}</button></form>`;
    res.send(renderShell({ title: g.grant_number, activeMenu: ctx.t('grants'), user: req.session.user, bodyHtml: `${U.css}<a href="/grants" style="font-size:12.5px;color:var(--navy);">← Back</a>
      <div class="card" style="max-width:660px;margin-top:12px;"><h3 style="margin-bottom:12px;">${esc(g.grant_number)} ${ctx.statusBadge(g.status)}</h3>${ctx.qvKeyValue({ Beneficiary: `${g.full_name} (${g.display_id})`, Type: g.grant_type, 'Amount / value': naira(g.amount), Items: g.items, Purpose: g.purpose, Guarantor: gu ? `${gu.full_name} ${gu.phone || ''}` : null, 'Requested by': g.requested_by, 'Approved by': g.approved_by, 'Approved on': g.approved_at, 'Disbursed by': g.disbursed_by, 'Disbursed on': g.disbursed_at, 'Rejection reason': g.rejection_reason })}
      <div style="margin-top:14px;display:flex;gap:8px;flex-wrap:wrap;">${g.status === 'Pending' && APPROVERS.includes(role) ? btn('approve', '✅ Approve', 'green') + `<form method="POST" action="/grants/${g.id}/reject" style="display:inline-flex;gap:6px;"><input name="reason" class="inp" placeholder="Reason for rejection" required style="width:200px;"><button class="btn red">✖ Reject</button></form>` : ''}
      ${g.status === 'Approved' && DISBURSERS.includes(role) ? (g.approved_by_id === req.session.user.id ? '<span style="font-size:12.5px;color:var(--mute);">Another officer must disburse a grant you approved.</span>' : btn('disburse', '💵 Disburse &amp; issue receipt', 'orange')) : ''}
      ${g.status === 'Disbursed' ? `<a class="btn orange" href="/grants/${g.id}/receipt">🧾 View / Print Receipt</a>` : ''}</div></div>` }));
  });
  app.post('/grants/:id/approve', ...base(APPROVERS), U.safe((req, res) => { const g = load(req.params.id); const u = req.session.user; if (g && g.status === 'Pending') { db.prepare(`UPDATE grants SET status='Approved', approved_by=?, approved_by_id=?, approved_at=CURRENT_TIMESTAMP WHERE id=?`).run(u.full_name, u.id, g.id); logAudit({ user: u, module: 'Grants', action: 'Grant Approved', record_ref: g.grant_number }); } res.redirect('/grants/' + req.params.id); }));
  app.post('/grants/:id/reject', ...base(APPROVERS), U.safe((req, res) => { const g = load(req.params.id); const u = req.session.user; const why = ctx.nul(req.body.reason); if (!why) return U.fail(req, res, 'Please give a reason for rejecting.', '/grants/' + req.params.id); if (g && g.status === 'Pending') { db.prepare(`UPDATE grants SET status='Rejected', approved_by=?, approved_by_id=?, approved_at=CURRENT_TIMESTAMP, rejection_reason=? WHERE id=?`).run(u.full_name, u.id, why, g.id); logAudit({ user: u, module: 'Grants', action: 'Grant Rejected', record_ref: g.grant_number }); } res.redirect('/grants/' + req.params.id); }));
  app.post('/grants/:id/disburse', ...base(DISBURSERS), U.safe((req, res) => {
    const g = load(req.params.id); const u = req.session.user; if (!g || g.status !== 'Approved') return res.redirect('/grants');
    if (g.approved_by_id === u.id) return U.fail(req, res, 'A grant must be disbursed by a different officer from the one who approved it.', '/grants/' + g.id);
    db.prepare(`UPDATE grants SET status='Disbursed', disbursed_by=?, disbursed_by_id=?, disbursed_at=CURRENT_TIMESTAMP WHERE id=?`).run(u.full_name, u.id, g.id);
    logAudit({ user: u, module: 'Grants', action: 'Grant Disbursed', record_ref: g.grant_number, new_value: { amount: g.amount } });
    res.redirect('/grants/' + g.id + '/receipt');
  }));
  app.get('/grants/:id/receipt', ...base(READ), (req, res) => {
    const g = load(req.params.id); if (!g || g.status !== 'Disbursed') return res.redirect('/grants');
    res.send(renderShell({ title: 'Receipt', activeMenu: ctx.t('grants'), user: req.session.user, bodyHtml: `${U.css}<div class="card" style="max-width:480px;margin:20px auto;"><div style="text-align:center;margin-bottom:12px;"><b>${esc(ctx.BRAND.systemName)}</b><div style="font-size:12px;color:var(--mute);">Grant Disbursement Receipt</div></div>
      ${ctx.qvKeyValue({ 'Receipt / Grant No.': g.grant_number, Beneficiary: `${g.full_name} (${g.display_id})`, Type: g.grant_type, Amount: naira(g.amount), Items: g.items, Purpose: g.purpose, 'Approved by': g.approved_by, 'Disbursed by': g.disbursed_by, Date: g.disbursed_at })}
      <div style="margin-top:26px;display:flex;justify-content:space-between;font-size:12px;color:var(--mute);"><span>Beneficiary signature: ____________</span><span>Officer: ____________</span></div>
      <div style="display:flex;gap:8px;margin-top:16px;"><button class="btn orange" onclick="window.print()">🖨️ Print</button><a class="btn" href="/grants/${g.id}">Back</a></div></div>` }));
  });
};
