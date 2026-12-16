/* ============================================================================
   WOMEN AFFAIRS MS — SECTION 17: REPORTS & ANALYTICS
   Beneficiaries by category and LGA, programme completion, grants total, cases by type.
   Privacy: the "GBV Survivor" category is merged into "Other" for everyone except the roles
   that may open Case Management, and case counts appear ONLY for those roles. No names.
     GET /reports   GET /reports/export.json
============================================================================ */
module.exports = function (app, ctx) {
  const { db, renderShell } = ctx; const { esc } = ctx; const c = ctx.BRAND.colors;
  const rows = (sql, ...a) => { try { return db.prepare(sql).all(...a); } catch (e) { return []; } };
  const one = (sql) => { try { return db.prepare(sql).get(); } catch (e) { return null; } };
  const barRow = (label, value, max, color) => `<div style="margin-bottom:10px;"><div style="display:flex;justify-content:space-between;font-size:12.5px;margin-bottom:4px;"><span>${esc(label)}</span><b>${value}</b></div><div style="height:10px;background:var(--bg);border-radius:6px;"><div style="height:10px;width:${max ? Math.round(value / max * 100) : 0}%;background:${color};border-radius:6px;"></div></div></div>`;
  const section = (title, body) => `<div class="card"><h3 style="font-size:14px;margin-bottom:14px;">${title}</h3>${body}</div>`;
  const bars = (list, color) => { const m = Math.max(1, ...list.map(r => r.n)); return list.length ? list.map(r => barRow(r.label, r.n, m, color)).join('') : '<p style="color:var(--mute);font-size:13px;">No data yet.</p>'; };
  const ROLES = ['psc', 'dir', 'ict', 'reg', 'spo', 'wdo', 'rec', 'fin', 'stf'];
  const naira = (n) => '₦' + Number(n || 0).toLocaleString();

  app.get('/reports', ctx.requireAuth, ctx.requireModule('reports'), ctx.requireRole(...ROLES), ctx.requireStaffFeature('reports'), (req, res) => {
    const u = req.session.user; const seeCases = ctx.CASE_ROLES.includes(u.role_key); const showMoney = ['psc', 'dir', 'spo', 'fin', 'ict'].includes(u.role_key);
    const cat = rows(`SELECT COALESCE(NULLIF(b.vulnerability_category,''),'None recorded') label, COUNT(*) n FROM beneficiaries b JOIN users x ON x.id=b.user_id WHERE x.status='active' GROUP BY label ORDER BY n DESC`);
    const catMerged = {}; cat.forEach(r => { const l = (r.label === ctx.RESTRICTED_CAT && !seeCases) ? 'Other' : r.label; catMerged[l] = (catMerged[l] || 0) + r.n; });
    const byCat = Object.entries(catMerged).map(([label, n]) => ({ label, n })).sort((a, b) => b.n - a.n);
    const byLga = rows(`SELECT COALESCE(NULLIF(b.lga,''),'Not recorded') label, COUNT(*) n FROM beneficiaries b JOIN users x ON x.id=b.user_id WHERE x.status='active' GROUP BY label ORDER BY n DESC LIMIT 12`);
    const reg = rows(`SELECT strftime('%Y-%m', created_at) label, COUNT(*) n FROM users WHERE role_key='ben' AND created_at >= date('now','-6 months') GROUP BY label ORDER BY label`);
    const prog = rows(`SELECT p.name label, COUNT(e.id) tot, SUM(CASE WHEN e.status='Completed' THEN 1 ELSE 0 END) done FROM programmes p LEFT JOIN enrolments e ON e.programme_id=p.id GROUP BY p.id ORDER BY tot DESC LIMIT 8`).map(r => ({ label: `${r.label} (${r.done || 0}/${r.tot})`, n: r.tot ? Math.round((r.done || 0) / r.tot * 100) : 0 }));
    const grantsBy = rows(`SELECT grant_type label, COALESCE(SUM(amount),0) n FROM grants WHERE status='Disbursed' GROUP BY grant_type`);
    const gStat = rows(`SELECT status label, COUNT(*) n FROM grants GROUP BY status`);
    const casesBy = seeCases ? rows(`SELECT case_type label, COUNT(*) n FROM cases GROUP BY case_type ORDER BY n DESC`) : [];
    const totals = one(`SELECT (SELECT COUNT(*) FROM users WHERE role_key='ben' AND status='active') ben, (SELECT COUNT(*) FROM programmes WHERE status IN ('Planned','Ongoing')) prog, (SELECT COALESCE(SUM(amount),0) FROM grants WHERE status='Disbursed') grants, (SELECT COUNT(*) FROM centres) centres`) || {};
    const cards = [['Beneficiaries', totals.ben, 'navy'], ['Active programmes', totals.prog, 'green'], ['Centres', totals.centres, 'brown']]; if (showMoney) cards.push(['Total disbursed', naira(totals.grants), 'orange']);
    res.send(renderShell({ title: 'Reports & Analytics', activeMenu: ctx.t('reports'), user: u, bodyHtml: `<style>.rg{display:grid;grid-template-columns:repeat(auto-fit,minmax(320px,1fr));gap:16px;margin-top:16px;}</style>
      <div style="display:flex;justify-content:space-between;align-items:center;"><h2>📊 Reports &amp; Analytics</h2>${['psc', 'ict'].includes(u.role_key) ? '<a class="btn" href="/reports/export.json">⬇️ Export summary (JSON)</a>' : ''}</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:14px;margin-top:14px;">${cards.map(([l, v, k]) => `<div class="card" style="border-left:4px solid var(--${k});"><div style="font-size:22px;font-weight:800;">${v || 0}</div><div style="font-size:12px;color:var(--mute);">${l}</div></div>`).join('')}</div>
      <div class="rg">${section('Beneficiaries by vulnerability category', bars(byCat, c.navy))}${section('Beneficiaries by LGA', bars(byLga, c.teal))}${section('Registrations — last 6 months', bars(reg, c.green))}${section('Programme completion (%)', bars(prog, c.purple))}
        ${showMoney ? section('Grants disbursed by type (₦)', bars(grantsBy, c.orange)) + section('Grants by status', bars(gStat, c.brown)) : ''}${seeCases ? section('Cases by type (restricted)', bars(casesBy, c.red)) : ''}</div>` }));
  });
  app.get('/reports/export.json', ctx.requireAuth, ctx.requireModule('reports'), ctx.requireRole('psc', 'ict'), (req, res) => {
    const n = (sql) => (one(sql) || { n: 0 }).n; ctx.logAudit({ user: req.session.user, module: 'Reports', action: 'Summary exported', ip: req.ip });
    res.json({ generated_at: new Date().toISOString(), org_code: ctx.getOrgCode(), beneficiaries: n(`SELECT COUNT(*) n FROM users WHERE role_key='ben' AND status='active'`), staff: n(`SELECT COUNT(*) n FROM users WHERE role_key!='ben'`), centres: n('SELECT COUNT(*) n FROM centres'), active_programmes: n(`SELECT COUNT(*) n FROM programmes WHERE status IN ('Planned','Ongoing')`), grants_disbursed_total: n(`SELECT COALESCE(SUM(amount),0) n FROM grants WHERE status='Disbursed'`) });
  });
};
