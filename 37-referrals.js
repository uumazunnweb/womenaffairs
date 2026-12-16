/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 37: REFERRALS  (CONFIDENTIAL, same rules as cases)
   To a health facility, police, court, NGO or shelter, with outcome (prefix REF).
   Allowed: psc, lgd (all) and swk (own referrals only). Lists hide names.
     GET /referrals  /referrals/new  /referrals/:id   POST new, :id/update
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell, logAudit, nextNumber } = ctx; const { esc } = ctx; const U = ctx.ui;
  db.exec(`CREATE TABLE IF NOT EXISTS referrals (
    id INTEGER PRIMARY KEY AUTOINCREMENT, referral_number TEXT UNIQUE, case_id INTEGER, beneficiary_id INTEGER NOT NULL, referral_type TEXT NOT NULL, destination TEXT NOT NULL, reason TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'Pending', outcome TEXT, referred_by TEXT, referred_by_id INTEGER, referral_date TEXT, created_at TEXT DEFAULT CURRENT_TIMESTAMP, updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (beneficiary_id) REFERENCES users(id));`);
  const ROLES = ctx.CONFIDENTIAL_MODULES.referrals; const ALL = ['psc', 'lgd']; const TYPES = ['Health Facility', 'Police', 'Court', 'NGO', 'Shelter']; const STAT = ['Pending', 'Accepted', 'Completed', 'Declined'];
  const base = [ctx.requireAuth, ctx.requireModule('referrals'), ctx.requireRole(...ROLES), ctx.requireOnboardingComplete];
  const mine = (u, r) => { if (ALL.includes(u.role_key)) return true; if (r.referred_by_id === u.id) return true; if (r.case_id) { const c = db.prepare(`SELECT assigned_to_id FROM cases WHERE id = ?`).get(r.case_id); return !!c && c.assigned_to_id === u.id; } return false; };
  const forbid = (req, res, r) => { logAudit({ user: req.session.user, module: 'CONFIDENTIAL: referrals', action: 'Blocked: not own referral', record_ref: r && r.referral_number, ip: req.ip, status: 'failed' }); return ctx.deniedPage(req, res, 'You can only open referrals you made or that belong to your cases.'); };

  app.get('/referrals', ...base, (req, res) => {
    const u = req.session.user; const { type = '', status = '' } = req.query; let sql = `SELECT * FROM referrals WHERE 1=1`; const p = [];
    if (type) { sql += ` AND referral_type = ?`; p.push(type); } if (status) { sql += ` AND status = ?`; p.push(status); }
    const rows = db.prepare(sql + ` ORDER BY id DESC LIMIT 300`).all(...p).filter(r => mine(u, r));
    res.send(renderShell({ title: 'Referrals', activeMenu: ctx.t('referrals'), user: u, bodyHtml: `${U.css}<div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:6px;"><h2>➡️ Referrals <span class="badge red">Confidential</span></h2><a href="/referrals/new" class="btn orange">➕ New Referral</a></div>
      <p style="font-size:12.5px;color:var(--mute);margin-bottom:14px;">Names are hidden in this list. Every view is logged.</p>
      <div class="card"><form method="GET" style="display:flex;gap:10px;margin-bottom:14px;"><select name="type" class="inp" style="width:auto;"><option value="">All types</option>${TYPES.map(t => `<option ${type === t ? 'selected' : ''}>${t}</option>`).join('')}</select><select name="status" class="inp" style="width:auto;"><option value="">All status</option>${STAT.map(t => `<option ${status === t ? 'selected' : ''}>${t}</option>`).join('')}</select><button class="btn">Filter</button></form>
      ${rows.length ? U.table(['Ref. No.', 'Type', 'Destination', 'Status', 'Date', ''], rows.map(r => [`<b>${esc(r.referral_number)}</b>`, r.referral_type, esc(r.destination), ctx.statusBadge(r.status), esc(r.referral_date || '—'), `<a href="/referrals/${r.id}" style="color:var(--navy);font-weight:600;">Open →</a>`])) : ctx.emptyState({ title: 'No referrals', message: 'Nothing to show.' })}</div>` }));
  });
  app.get('/referrals/new', ...base, (req, res) => {
    const caseId = Number(req.query.case) || ''; res.send(renderShell({ title: 'New Referral', activeMenu: ctx.t('referrals'), user: req.session.user, bodyHtml: `${U.css}<a href="/referrals" style="font-size:12.5px;color:var(--navy);">← Back</a><div class="card" style="max-width:620px;margin-top:12px;"><h3 style="margin-bottom:14px;">New referral</h3><form method="POST" action="/referrals/new">
      ${caseId ? `<input type="hidden" name="case_id" value="${caseId}" /><p style="font-size:12.5px;color:var(--mute);margin-bottom:12px;">Linked to the case you came from. The beneficiary is taken from the case.</p>` : `<div style="margin-bottom:12px;">${U.field('Beneficiary', 'beneficiary_id', { options: U.beneficiaryOptions(), required: true })}</div>`}
      ${U.row(U.field('Refer to', 'referral_type', { options: TYPES, required: true }), U.field('Destination (name of facility / office)', 'destination', { required: true }))}
      ${U.row(U.field('Date', 'referral_date', { type: 'date', value: U.today() }))}<div style="margin-bottom:16px;">${U.field('Reason', 'reason', { rows: 3, required: true })}</div><button class="btn orange">Save referral</button></form></div>` }));
  });
  app.post('/referrals/new', ...base, U.safe((req, res) => {
    const u = req.session.user, b = req.body; let benId = Number(b.beneficiary_id) || null; const caseId = Number(b.case_id) || null;
    if (caseId) { const c = db.prepare(`SELECT * FROM cases WHERE id = ?`).get(caseId); if (!c || !ctx.caseIsMine(u, c)) return ctx.deniedPage(req, res, 'You can only refer from a case that is yours.'); benId = c.beneficiary_id; }
    const ben = db.prepare(`SELECT id FROM users WHERE id = ? AND role_key = 'ben'`).get(benId);
    if (!ben || !TYPES.includes(b.referral_type) || !ctx.nul(b.destination) || !ctx.nul(b.reason)) return U.fail(req, res, 'Choose the beneficiary, the type, the destination and give the reason.', '/referrals/new');
    const no = nextNumber('REF');
    const r = db.prepare(`INSERT INTO referrals (referral_number, case_id, beneficiary_id, referral_type, destination, reason, referred_by, referred_by_id, referral_date) VALUES (?,?,?,?,?,?,?,?,?)`).run(no, caseId, ben.id, b.referral_type, ctx.nul(b.destination), ctx.nul(b.reason), u.full_name, u.id, ctx.nul(b.referral_date) || U.today());
    if (caseId) db.prepare(`UPDATE cases SET status = 'Referred', updated_at = CURRENT_TIMESTAMP WHERE id = ? AND status = 'Open'`).run(caseId);
    logAudit({ user: u, module: 'CONFIDENTIAL: referrals', action: 'Referral created', record_ref: no, ip: req.ip });
    res.redirect('/referrals/' + r.lastInsertRowid);
  }));
  app.get('/referrals/:id', ...base, (req, res) => {
    const u = req.session.user; const r = db.prepare(`SELECT r.*, x.full_name, x.display_id FROM referrals r JOIN users x ON x.id = r.beneficiary_id WHERE r.id = ?`).get(req.params.id);
    if (!r) return res.redirect('/referrals'); if (!mine(u, r)) return forbid(req, res, r);
    logAudit({ user: u, module: 'CONFIDENTIAL: referrals', action: 'Referral viewed (name revealed)', record_ref: r.referral_number, ip: req.ip });
    res.send(renderShell({ title: r.referral_number, activeMenu: ctx.t('referrals'), user: u, bodyHtml: `${U.css}<a href="/referrals" style="font-size:12.5px;color:var(--navy);">← Back</a><div class="card" style="max-width:640px;margin-top:12px;"><h3 style="margin-bottom:12px;">${esc(r.referral_number)} ${ctx.statusBadge(r.status)}</h3>${ctx.qvKeyValue({ Beneficiary: `${r.full_name} (${r.display_id})`, 'Refer to': r.referral_type, Destination: r.destination, Reason: r.reason, Outcome: r.outcome, 'Referred by': r.referred_by, Date: r.referral_date })}
      <form method="POST" action="/referrals/${r.id}/update" style="margin-top:14px;">${U.row(U.field('Status', 'status', { options: STAT, value: r.status }), U.field('Outcome', 'outcome', { value: r.outcome }))}<button class="btn">Update</button></form></div>` }));
  });
  app.post('/referrals/:id/update', ...base, U.safe((req, res) => {
    const u = req.session.user; const r = db.prepare(`SELECT * FROM referrals WHERE id = ?`).get(req.params.id); if (!r) return res.redirect('/referrals'); if (!mine(u, r)) return forbid(req, res, r);
    if (!STAT.includes(req.body.status)) return U.fail(req, res, 'Unknown status.', '/referrals/' + r.id);
    db.prepare(`UPDATE referrals SET status=?, outcome=?, updated_at=CURRENT_TIMESTAMP WHERE id=?`).run(req.body.status, ctx.nul(req.body.outcome), r.id);
    logAudit({ user: u, module: 'CONFIDENTIAL: referrals', action: 'Referral updated', record_ref: r.referral_number, old_value: r.status, new_value: req.body.status, ip: req.ip });
    res.redirect('/referrals/' + r.id);
  }));
};
