/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 6: ROLE-BASED DASHBOARDS
   Every role has its OWN dashboard. psc -> Executive Command Center (Section 4);
   dir, ict, reg, spo, wdo, swk, rec, out, lgd, fin, stf, ben are defined below.
   Case counts appear only on dashboards of roles allowed to open Case Management.
============================================================================ */

module.exports = function (app, ctx) {
  const { db, renderShell } = ctx;
  const RM = ctx.ROLE_META;

  function tableExists(name) {
    return !!db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name = ?`).get(name);
  }
  function safeCount(sql, params = []) {
    try { return db.prepare(sql).get(...params).n || 0; } catch (e) { return 0; }
  }
  const esc = escapeHtml;
  function statCard({ label, value, color = 'navy', href = '#' }) {
    return `<a href="${href}" style="display:block;background:#fff;border:1px solid var(--border);border-left:4px solid var(--${color});border-radius:12px;padding:16px;">
      <div style="font-size:24px;font-weight:800;">${value}</div>
      <div style="font-size:12px;color:var(--mute);margin-top:2px;">${label}</div>
    </a>`;
  }
  function quickAction(label, href, color = 'navy') {
    return `<a href="${href}" style="padding:10px 16px;border-radius:8px;color:#fff;font-size:12.5px;font-weight:600;background:var(--${color});display:inline-block;">${label}</a>`;
  }
  function recentActivityFor(userId, limit = 8) {
    const rows = db.prepare(`SELECT * FROM audit_logs WHERE user_id = ? ORDER BY id DESC LIMIT ?`).all(userId, limit);
    return rows.length
      ? rows.map(r => `<div style="padding:8px 0;border-bottom:1px solid var(--border);font-size:12.5px;">
          <b>${esc(r.action)}</b> <span style="color:var(--mute);">· ${esc(r.module)} — ${new Date(r.created_at).toLocaleString()}</span>
        </div>`).join('')
      : ctx.emptyState({ title: 'Babu ayyuka tukuna', message: 'Ayyukan da ka yi kwanan nan za su bayyana anan.' });
  }
  function myNotifications(groups, limit = 6) {
    if (!tableExists('notifications')) return ctx.emptyState({ title: 'Babu sanarwa', message: '' });
    const rows = db.prepare(`SELECT * FROM notifications ORDER BY id DESC LIMIT 40`).all()
      .filter(n => n.target_group === 'Everyone' || groups.includes(n.target_group)).slice(0, limit);
    return rows.length
      ? rows.map(n => `<div style="display:flex;gap:10px;padding:9px 0;border-bottom:1px solid var(--border);">
          <span class="badge ${n.priority === 'Urgent' || n.priority === 'Emergency' ? 'red' : n.priority === 'High' ? 'orange' : 'gray'}">${esc(n.priority)}</span>
          <div><div style="font-weight:600;font-size:13px;">${esc(n.subject)}</div><div style="font-size:11.5px;color:var(--mute);">${new Date(n.created_at).toLocaleDateString()}</div></div>
        </div>`).join('')
      : ctx.emptyState({ title: 'Babu sanarwa a gareka', message: 'Sanarwa da aka aiko maka za su bayyana anan.' });
  }

  const layoutStyle = `
    <style>
      .role-stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(160px,1fr));gap:14px;margin-bottom:22px;}
      .role-qa{display:flex;flex-wrap:wrap;gap:10px;margin-bottom:22px;}
      .role-two-col{display:grid;grid-template-columns:1.3fr 1fr;gap:18px;}
      @media(max-width:900px){.role-two-col{grid-template-columns:1fr;}}
      .profile-strip{display:flex;flex-wrap:wrap;gap:8px 18px;background:#fff;border:1px solid var(--border);border-radius:12px;padding:14px 16px;margin-bottom:18px;font-size:12.5px;}
      .profile-strip b{color:var(--navy);}
    </style>`;

  // Role profile strip (registration number + the role-specific fields entered at registration)
  function profileStrip(u) {
    const meta = RM[u.role_key] || { name: u.role_key, fields: [] };
    const ex = ctx.parseExtra(u);
    const parts = [`<span>Reg. No.: <b>${esc(u.display_id || '—')}</b></span>`, `<span>Role: <b>${esc(meta.name)}</b></span>`];
    (meta.fields || []).forEach(([k, label]) => { if (ex[k]) parts.push(`<span>${esc(label.replace(/\s*\(.*\)/, ''))}: <b>${esc(ex[k])}</b></span>`); });
    return `<div class="profile-strip">${parts.join('')}</div>`;
  }

  const GROUPS = {
    dir: ['Management', 'Staff'], ict: ['Head of ICT', 'Staff'], reg: ['Registry', 'Staff'], spo: ['Programmes', 'Staff'], wdo: ['Programmes', 'Staff'], swk: ['Social Welfare & Protection', 'Staff'],
    rec: ['Records', 'Staff'], out: ['Outreach', 'Staff'], lgd: ['Legal', 'Staff'], fin: ['Finance', 'Staff'], stf: ['Staff'], ben: ['Beneficiaries'],
  };

  // Shared renderer for the staff-type dashboards
  function renderRoleDash(req, res, { heading, stats, actions }) {
    const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.session.user.id) || req.session.user;
    const bodyHtml = `${layoutStyle}
      <h2>${esc(heading)}</h2>
      <p style="color:var(--mute);font-size:13px;margin-bottom:14px;">Barka da dawowa, ${esc(u.full_name || '')}.</p>
      ${profileStrip(u)}
      ${stats.length ? `<div class="role-stats">${stats.map(statCard).join('')}</div>` : ''}
      <div class="role-qa">${actions.map(a => quickAction(...a)).join('')}</div>
      <div class="role-two-col">
        <div class="card"><h3 style="font-size:14px;margin-bottom:10px;">Ayyukanka na Kwanan Nan</h3>${recentActivityFor(u.id)}</div>
        <div class="card"><h3 style="font-size:14px;margin-bottom:10px;">Sanarwa</h3>${myNotifications(GROUPS[u.role_key] || [])}</div>
      </div>`;
    res.send(renderShell({ title: 'Dashboard', activeMenu: 'Dashboard', user: req.session.user, bodyHtml }));
  }

  const C = {
    beneficiaries: () => safeCount(`SELECT COUNT(*) n FROM users WHERE role_key='ben' AND status='active'`),
    regToday: () => safeCount(`SELECT COUNT(*) n FROM users WHERE role_key='ben' AND date(created_at)=date('now')`),
    activeProg: () => safeCount(`SELECT COUNT(*) n FROM programmes WHERE status IN ('Planned','Ongoing')`),
    enrolled: () => safeCount(`SELECT COUNT(*) n FROM enrolments WHERE status='Enrolled'`),
    completed: () => safeCount(`SELECT COUNT(*) n FROM enrolments WHERE status='Completed'`),
    staff: () => safeCount(`SELECT COUNT(*) n FROM users WHERE role_key!='ben'`),
    staffActive: () => safeCount(`SELECT COUNT(*) n FROM users WHERE role_key!='ben' AND status='active'`),
    centres: () => safeCount(`SELECT COUNT(*) n FROM centres`),
    occupancy: () => `${safeCount(`SELECT COUNT(*) n FROM beneficiaries b JOIN users u ON u.id=b.user_id WHERE u.status='active' AND b.centre_id IS NOT NULL`)} / ${safeCount(`SELECT COALESCE(SUM(capacity),0) n FROM centres WHERE status='Active'`)}`,
    openCases: () => safeCount(`SELECT COUNT(*) n FROM cases WHERE status!='Closed'`),
    myCases: (u) => safeCount(`SELECT COUNT(*) n FROM cases WHERE status!='Closed' AND (assigned_to_id=${Number(u.id)} OR opened_by_id=${Number(u.id)})`),
    pendingRefs: () => safeCount(`SELECT COUNT(*) n FROM referrals WHERE status IN ('Pending','Accepted')`),
    pendingGrants: () => safeCount(`SELECT COUNT(*) n FROM grants WHERE status='Pending'`),
    toDisburse: () => safeCount(`SELECT COUNT(*) n FROM grants WHERE status='Approved'`),
    grantsMonth: () => Number(safeCount(`SELECT COALESCE(SUM(amount),0) n FROM grants WHERE status='Disbursed' AND strftime('%Y-%m',disbursed_at)=strftime('%Y-%m','now')`)).toLocaleString(),
    groups: () => safeCount(`SELECT COUNT(*) n FROM cooperatives WHERE status='Active'`),
    events: () => safeCount(`SELECT COUNT(*) n FROM outreach_events WHERE event_date >= date('now','-30 days')`),
    sessions: () => safeCount(`SELECT COUNT(*) n FROM training_sessions WHERE session_date >= date('now','-30 days')`),
    openFollow: () => safeCount(`SELECT COUNT(*) n FROM inspections WHERE status!='Resolved'`),
    docs: () => safeCount(`SELECT COUNT(*) n FROM documents`),
    assets: () => safeCount(`SELECT COUNT(*) n FROM assets`),
    assetsBad: () => safeCount(`SELECT COUNT(*) n FROM assets WHERE condition_status IN ('Poor','Under Repair')`),
  };
  const dash = (heading, stats, actions) => (req, res) => renderRoleDash(req, res, { heading, stats: stats.map(([label, key, color, href]) => ({ label, value: C[key](req.session.user), color, href })), actions });
  const DASHBOARDS = {
    dir: dash('Director Dashboard', [['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries'], ['Active Programmes', 'activeProg', 'green', '/programmes'], ['Grants this month (₦)', 'grantsMonth', 'orange', '/grants'], ['Pending Grants', 'pendingGrants', 'purple', '/grants'], ['Centre Occupancy', 'occupancy', 'brown', '/centres'], ['Staff', 'staff', 'teal', '/staff']],
      [['➕ Register Beneficiary', '/beneficiaries/new', 'navy'], ['🎓 Programmes', '/programmes', 'green'], ['💰 Grants', '/grants', 'orange'], ['🏢 Centres', '/centres', 'brown'], ['📊 Reports', '/reports', 'purple']]),
    ict: dash('Head of ICT Dashboard', [['Staff Accounts', 'staff', 'navy', '/staff'], ['Active Staff', 'staffActive', 'green', '/staff'], ['Documents', 'docs', 'teal', '/documents']],
      [['👥 Staff', '/staff', 'navy'], ['🧾 Audit Logs', '/audit-logs', 'purple'], ['💾 Backup', '/backup', 'brown'], ['🔐 Access Control', '/access-control', 'teal'], ['⚙️ Settings', '/settings', 'orange'], ['📊 Reports', '/reports', 'green']]),
    reg: dash('Registry / Admin Dashboard', [['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries'], ['Registered Today', 'regToday', 'green', '/beneficiaries'], ['Documents', 'docs', 'teal', '/documents']],
      [['➕ Register Beneficiary', '/beneficiaries/new', 'navy'], ['📄 Upload Document', '/documents/new', 'orange'], ['👥 Staff List', '/staff', 'teal'], ['📊 Reports', '/reports', 'purple']]),
    spo: dash('Senior Programme Officer Dashboard', [['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries'], ['Active Programmes', 'activeProg', 'green', '/programmes'], ['Grants Awaiting Approval', 'pendingGrants', 'orange', '/grants'], ['Cooperatives', 'groups', 'purple', '/cooperatives'], ['Centre Occupancy', 'occupancy', 'brown', '/centres'], ['Open Follow-ups', 'openFollow', 'teal', '/inspections']],
      [['💰 Grants (approve)', '/grants', 'orange'], ['🎓 New Programme', '/programmes/new', 'green'], ['📝 Enrol', '/enrolments/new', 'navy'], ['🤝 Cooperatives', '/cooperatives', 'purple'], ['🔍 Follow-up', '/inspections/new', 'teal'], ['📊 Reports', '/reports', 'brown']]),
    wdo: dash('Women Development Officer Dashboard', [['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries'], ['Active Programmes', 'activeProg', 'green', '/programmes'], ['Enrolled', 'enrolled', 'purple', '/enrolments'], ['Open Follow-ups', 'openFollow', 'teal', '/inspections']],
      [['➕ Register Beneficiary', '/beneficiaries/new', 'navy'], ['📝 Enrol', '/enrolments/new', 'green'], ['🔍 Home Visit / Follow-up', '/inspections/new', 'teal'], ['🤝 Cooperatives', '/cooperatives', 'purple'], ['📊 Reports', '/reports', 'orange']]),
    swk: dash('Social Worker Dashboard', [['My Open Cases', 'myCases', 'red', '/cases'], ['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries'], ['Centre Occupancy', 'occupancy', 'brown', '/centres'], ['Open Follow-ups', 'openFollow', 'teal', '/inspections']],
      [['🛡️ My Cases', '/cases', 'red'], ['➕ Open Case', '/cases/new', 'purple'], ['➡️ Referrals', '/referrals', 'green'], ['🔍 Follow-up', '/inspections/new', 'teal'], ['🏢 Centres', '/centres', 'brown'], ['🧰 Assets', '/assets', 'orange']]),
    rec: dash('Records & Data Dashboard', [['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries'], ['Enrolled', 'enrolled', 'green', '/enrolments'], ['Completed', 'completed', 'purple', '/enrolments'], ['Documents', 'docs', 'teal', '/documents']],
      [['📝 Enrolments', '/enrolments', 'green'], ['👩 Beneficiaries', '/beneficiaries', 'navy'], ['📄 Upload Document', '/documents/new', 'orange'], ['📊 Reports', '/reports', 'purple']]),
    out: dash('Community Outreach Dashboard', [['Registered Today', 'regToday', 'green', '/beneficiaries'], ['Events (30 days)', 'events', 'orange', '/outreach'], ['Trainings (30 days)', 'sessions', 'purple', '/outreach?tab=training'], ['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries']],
      [['➕ Register Beneficiary', '/beneficiaries/new', 'navy'], ['📣 New Outreach Event', '/outreach/events/new', 'orange'], ['🎓 New Training Session', '/outreach/training/new', 'purple']]),
    lgd: dash('Legal & GBV Desk Dashboard', [['Open Cases', 'openCases', 'red', '/cases'], ['Pending Referrals', 'pendingRefs', 'orange', '/referrals'], ['Beneficiaries', 'beneficiaries', 'navy', '/beneficiaries'], ['Documents', 'docs', 'teal', '/documents']],
      [['🛡️ Cases', '/cases', 'red'], ['➡️ Referrals', '/referrals', 'orange'], ['📄 Documents', '/documents', 'teal'], ['👩 Beneficiaries', '/beneficiaries', 'navy']]),
    fin: dash('Finance & Grants Dashboard', [['To Disburse', 'toDisburse', 'orange', '/grants'], ['Disbursed this month (₦)', 'grantsMonth', 'green', '/grants'], ['Pending Approval', 'pendingGrants', 'purple', '/grants']],
      [['💵 Grants', '/grants', 'orange'], ['📊 Reports', '/reports', 'purple'], ['👩 Beneficiaries (view)', '/beneficiaries', 'navy'], ['📄 Documents', '/documents', 'teal']]),
    stf: (req, res) => {
      const feats = db.prepare(`SELECT feature_key FROM staff_permissions WHERE user_id = ? AND granted = 1`).all(req.session.user.id).map(f => f.feature_key);
      const LINKS = { beneficiaries: ['👩 Beneficiaries', '/beneficiaries'], centres: ['🏢 Centres', '/centres'], programmes: ['🎓 Programmes', '/programmes'], enrolments: ['📝 Enrolments', '/enrolments'], cooperatives: ['🤝 Cooperatives', '/cooperatives'], inspections: ['🔍 Follow-ups', '/inspections'], outreach: ['📣 Outreach', '/outreach'], assets: ['🧰 Assets', '/assets'], documents: ['📄 Documents', '/documents'], reports: ['📊 Reports', '/reports'] };
      renderRoleDash(req, res, { heading: 'Staff Dashboard', stats: [], actions: feats.filter(f => LINKS[f]).map(f => [LINKS[f][0], LINKS[f][1], 'navy']) });
    },
  };
  // BENEFICIARY (optional login) — her own programme status, notifications only
  function renderBeneficiaryDashboard(req, res) {
    const u = db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.session.user.id) || req.session.user;
    const enr = db.prepare(`SELECT e.status, e.completion_date, p.name, p.programme_number, p.start_date, p.end_date FROM enrolments e JOIN programmes p ON p.id = e.programme_id WHERE e.beneficiary_id = ? ORDER BY e.id DESC`).all(u.id);
    const bodyHtml = `${layoutStyle}<h2>My Programme Status</h2><p style="color:var(--mute);font-size:13px;margin-bottom:14px;">${esc(u.full_name || '')} — <b>${esc(u.display_id)}</b></p>
      <div class="card" style="margin-bottom:16px;">${enr.length ? enr.map(e => `<div style="padding:9px 0;border-bottom:1px solid var(--border);font-size:13.5px;"><b>${esc(e.name)}</b> <span style="color:var(--mute);">${esc(e.programme_number)}</span> — ${esc(e.status)}${e.completion_date ? ' on ' + esc(e.completion_date) : ''}<div style="font-size:12px;color:var(--mute);">${esc([e.start_date, e.end_date].filter(Boolean).join(' → '))}</div></div>`).join('') : '<p style="color:var(--mute);font-size:13px;">You are not enrolled in a programme yet.</p>'}</div>
      <div class="card"><h3 style="font-size:14px;margin-bottom:10px;">Notifications</h3>${myNotifications(['Beneficiaries'])}</div>`;
    res.send(renderShell({ title: 'My Dashboard', activeMenu: 'Dashboard', user: req.session.user, bodyHtml }));
  }
  ctx.renderDashboard = function (req, res) {
    const role = req.session.user.role_key;
    if (role === 'psc') return ctx.renderTopDashboard(req, res);
    if (role === 'ben') return renderBeneficiaryDashboard(req, res);
    const d = DASHBOARDS[role]; if (d) return d(req, res); return DASHBOARDS.stf(req, res);
  };
};

function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, s => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[s]));
}
