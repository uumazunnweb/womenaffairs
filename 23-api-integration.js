/* ============================================================================
   WOMEN AFFAIRS MS -- SECTION 23: API INTEGRATION LAYER
   ----------------------------------------------------------------------------
   Frontend + Backend combined. A minimal, read-only JSON REST layer secured
   by a generated API key (Permanent Secretary/ICT can view/regenerate it), intended for future
   mobile apps, USSD gateways, or third-party BI tools to consume safely
   without touching the HTML admin routes.
     - GET  /settings/api-key         admin page: view/regenerate key
     - POST /settings/api-key/regenerate
     - GET  /api/v1/beneficiaries      (header x-api-key, or ?key=API_KEY)
     - GET  /api/v1/centres
     - GET  /api/v1/summary
   CONFIDENTIAL data (cases, referrals, survivor category, case documents, NIN, phone, email, photos) is NEVER exposed.
   Beneficiaries whose category is restricted are left out of the list entirely.
============================================================================ */

const crypto = require('crypto');

module.exports = function (app, ctx) {
  const { db, renderShell, logAudit } = ctx;

  function getApiKey() {
    let row = db.prepare("SELECT value FROM settings WHERE key = 'api_key'").get();
    if (!row) {
      const key = crypto.randomBytes(24).toString('hex');
      db.prepare("INSERT INTO settings (key, value) VALUES ('api_key', ?)").run(key);
      return key;
    }
    return row.value;
  }

  function requireApiKey(req, res, next) {
    const key = req.query.key || req.headers['x-api-key'];
    if (!key || key !== getApiKey()) return res.status(401).json({ error: 'Invalid or missing API key' });
    next();
  }

  app.get('/settings/api-key', ctx.requireAuth, ctx.requireRole('psc', 'ict'), (req, res) => {
    const key = getApiKey();
    const bodyHtml = '<h2>Maballin API (API Integration)</h2>' +
      '<p style="color:var(--mute);font-size:13px;margin:6px 0 16px;">Ana amfani da wannan maballin domin haɗa tsarin da manhajojin waje (misali app na wayar hannu) ta hanyar API mai karatu kawai (read-only).</p>' +
      '<div class="card" style="max-width:640px;">' +
      '<label style="font-size:12px;color:var(--mute);">Maballin API na Yanzu</label>' +
      '<div style="display:flex;gap:8px;margin-top:6px;">' +
      '<input readonly value="' + key + '" style="flex:1;padding:9px;border:1px solid var(--border);border-radius:8px;font-family:monospace;font-size:12px;">' +
      '<form method="POST" action="/settings/api-key/regenerate" onsubmit="return confirm(\'Sabon maballi zai maida tsohon marar amfani. Ka tabbata?\');">' +
      '<button class="btn red">Sabunta (Regenerate)</button></form></div>' +
      '<h3 style="font-size:13px;margin:20px 0 8px;">Misalan Endpoint</h3>' +
      '<code style="display:block;background:#F4F6F8;padding:10px;border-radius:8px;font-size:11.5px;margin-bottom:6px;">GET /api/v1/beneficiaries?key=' + key + '</code>' +
      '<code style="display:block;background:#F4F6F8;padding:10px;border-radius:8px;font-size:11.5px;margin-bottom:6px;">GET /api/v1/centres?key=' + key + '</code>' +
      '<code style="display:block;background:#F4F6F8;padding:10px;border-radius:8px;font-size:11.5px;">GET /api/v1/summary?key=' + key + '</code>' +
      '</div>';
    res.send(renderShell({ title: 'API Integration', activeMenu: 'Settings', user: req.session.user, bodyHtml: bodyHtml }));
  });

  app.post('/settings/api-key/regenerate', ctx.requireAuth, ctx.requireRole('psc', 'ict'), (req, res) => {
    const key = crypto.randomBytes(24).toString('hex');
    db.prepare("INSERT INTO settings (key, value) VALUES ('api_key', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").run(key);
    logAudit({ user: req.session.user, module: 'API Integration', action: 'API Key Regenerated' });
    res.redirect('/settings/api-key');
  });

  // Only non-confidential fields are exposed. Rows in a restricted category (GBV Survivor) are omitted,
  // and no category, contact detail, NIN, photo, case, referral or document is ever returned.
  app.get('/api/v1/beneficiaries', requireApiKey, (req, res) => {
    const rows = db.prepare(`SELECT u.display_id, u.full_name, b.state_of_origin AS state, b.lga, u.status
      FROM users u JOIN beneficiaries b ON b.user_id = u.id WHERE u.role_key = 'ben' AND COALESCE(b.vulnerability_category,'') != 'GBV Survivor' ORDER BY u.id DESC LIMIT 500`).all();
    res.json({ count: rows.length, data: rows });
  });
  app.get('/api/v1/centres', requireApiKey, (req, res) => {
    const rows = db.prepare('SELECT smart_number, centre_name, centre_type, location, capacity, status FROM centres ORDER BY id DESC LIMIT 500').all();
    res.json({ count: rows.length, data: rows });
  });
  app.get('/api/v1/summary', requireApiKey, (req, res) => {
    const n = (sql) => db.prepare(sql).get().n;
    res.json({
      beneficiaries: n("SELECT COUNT(*) n FROM users WHERE role_key='ben' AND status='active'"),
      active_programmes: n("SELECT COUNT(*) n FROM programmes WHERE status IN ('Planned','Ongoing')"),
      centres: n('SELECT COUNT(*) n FROM centres'),
      total_capacity: n('SELECT COALESCE(SUM(capacity),0) n FROM centres'),
    });
  });
};
