const express = require('express');
const fs = require('node:fs');
const path = require('node:path');
const { q, db, hashPassword, UPLOAD_DIR } = require('./db');
const { PLANS, esc, clean, isLive } = require('./util');
const { panel, csrf, field, select } = require('./layout');
const { requireRole, checkCsrf, setPassword } = require('./auth');

const router = express.Router();
router.use(requireRole('super'), checkCsrf);

const LINKS = [['/admin', 'Clients']];
const planOptions = Object.fromEntries(Object.entries(PLANS).map(([k, v]) => [k, `${k} (${v >= 100000 ? 'unlimited' : v} listings)`]));
const back = (res, url, msg) => res.redirect(`${url}?msg=${encodeURIComponent(msg)}`);

const slugify = (v) => clean(v, 40).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
function normalizeDomain(v) {
  const d = clean(v, 253).toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '').replace(/^www\./, '');
  if (!d) return null;
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/.test(d)) throw new Error('Domain sahi format mein likhein, jaise sharmabuilders.com');
  const reserved = [process.env.ADMIN_HOST, process.env.BASE_DOMAIN].filter(Boolean).map((x) => x.toLowerCase());
  if (reserved.some((r) => d === r || d.endsWith(`.${r}`))) throw new Error('Ye domain platform ke liye reserved hai');
  return d;
}
const validDate = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(v || '') ? v : null);

router.get('/', (req, res) => {
  const tenants = q.all(`SELECT t.*, (SELECT COUNT(*) FROM properties p WHERE p.tenant_id=t.id) AS listings,
    (SELECT COUNT(*) FROM leads l WHERE l.tenant_id=t.id) AS lead_count FROM tenants t ORDER BY t.id DESC`);
  const stats = [['Total clients', tenants.length], ['Live websites', tenants.filter(isLive).length],
    ['Listings', tenants.reduce((s, t) => s + t.listings, 0)], ['Leads', tenants.reduce((s, t) => s + t.lead_count, 0)]];
  res.send(panel(req, 'Super Admin', LINKS, `
  <div class="stats">${stats.map(([k, v]) => `<div class="card"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
  <section class="card"><h2>Naya client banayein</h2>
  <form method="post" action="/admin/tenants" class="grid">${csrf(req.user)}
    ${field('Business ka naam', 'name', '', 'required')}
    ${field('Slug (chhota naam)', 'slug', '', 'placeholder="sharma-builders"')}
    ${field('City', 'city')}
    ${field('Domain (optional)', 'domain', '', 'placeholder="sharmabuilders.com"')}
    ${field('Client login email', 'email', '', 'type="email" required')}
    ${field('Password (8+ akshar)', 'password', '', 'type="password" minlength="8" required')}
    ${select('Plan', 'plan', planOptions, 'starter')}
    ${field('Plan kab tak', 'expires_on', '', 'type="date"')}
    <button class="btn">Website banayein</button>
  </form></section>
  <section class="card"><h2>Saare clients</h2><div class="scroll"><table>
  <tr><th>Business</th><th>Domain</th><th>Plan</th><th>Listings</th><th>Leads</th><th>Status</th><th></th></tr>
  ${tenants.map((t) => `<tr><td>${esc(t.name)}</td><td>${esc(t.domain || '-')}</td><td>${esc(t.plan)}</td><td>${t.listings}</td><td>${t.lead_count}</td>
    <td><span class="pill ${isLive(t) ? 'ok' : 'off'}">${isLive(t) ? 'Live' : 'Band'}</span></td>
    <td><a href="/admin/tenants/${t.id}">Manage</a> · <a href="/site/${esc(t.slug)}/" target="_blank">Dekhein</a></td></tr>`).join('') || '<tr><td colspan="7">Abhi koi client nahi.</td></tr>'}
  </table></div></section>`));
});

router.post('/tenants', (req, res) => {
  const b = req.body;
  const name = clean(b.name, 80);
  const slug = slugify(b.slug || name);
  const email = clean(b.email).toLowerCase();
  const password = String(b.password || '');
  if (!name || !slug || !email.includes('@') || password.length < 8) return back(res, '/admin', 'Naam, slug, email aur 8+ akshar ka password zaroori hai.');
  let domain;
  try { domain = normalizeDomain(b.domain); } catch (e) { return back(res, '/admin', e.message); }
  db.exec('BEGIN');
  try {
    const { lastInsertRowid } = q.run('INSERT INTO tenants (name, slug, domain, city, plan, expires_on) VALUES (?,?,?,?,?,?)',
      name, slug, domain, clean(b.city, 60), PLANS[b.plan] ? b.plan : 'starter', validDate(b.expires_on));
    q.run("INSERT INTO users (tenant_id, email, pass_hash, role) VALUES (?,?,?,'client')", lastInsertRowid, email, hashPassword(password));
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    if (!/UNIQUE/.test(e.message)) throw e;
    return back(res, '/admin', 'Ye slug, domain ya email pehle se use mein hai.');
  }
  back(res, '/admin', `${name} ki website ban gayi.`);
});

router.param('id', (req, res, next, id) => {
  req.tenant = q.get('SELECT * FROM tenants WHERE id=?', Number(id));
  if (!req.tenant) return res.status(404).send('Client nahi mila');
  next();
});

router.get('/tenants/:id', (req, res) => {
  const t = req.tenant;
  const user = q.get('SELECT email FROM users WHERE tenant_id=?', t.id);
  res.send(panel(req, t.name, LINKS, `
  <section class="card"><h2>Plan aur domain</h2>
  <form method="post" action="/admin/tenants/${t.id}" class="grid">${csrf(req.user)}
    ${field('Domain', 'domain', t.domain || '', 'placeholder="sharmabuilders.com"')}
    ${select('Plan', 'plan', planOptions, t.plan)}
    ${field('Plan kab tak (khali = no limit)', 'expires_on', t.expires_on || '', 'type="date"')}
    ${select('Website status', 'active', { 1: 'Chalu', 0: 'Band' }, t.active)}
    <button class="btn">Save</button>
  </form>
  <p class="muted">Client login: ${esc(user?.email)} · Preview: <a href="/site/${esc(t.slug)}/" target="_blank">/site/${esc(t.slug)}/</a></p></section>
  <section class="card"><h2>Password reset</h2>
  <form method="post" action="/admin/tenants/${t.id}/password" class="grid">${csrf(req.user)}
    ${field('Naya password', 'password', '', 'type="password" minlength="8" required')}<button class="btn">Reset</button></form></section>
  <section class="card danger"><h2>Client delete karein</h2>
  <form method="post" action="/admin/tenants/${t.id}/delete" class="grid">${csrf(req.user)}
    ${field(`Pakka karne ke liye "${t.slug}" likhein`, 'confirm', '', 'required')}<button class="btn red">Hamesha ke liye delete</button></form></section>`));
});

router.post('/tenants/:id', (req, res) => {
  const url = `/admin/tenants/${req.tenant.id}`;
  try {
    q.run('UPDATE tenants SET domain=?, plan=?, expires_on=?, active=? WHERE id=?', normalizeDomain(req.body.domain),
      PLANS[req.body.plan] ? req.body.plan : 'starter', validDate(req.body.expires_on), req.body.active === '1' ? 1 : 0, req.tenant.id);
  } catch (e) {
    return back(res, url, /UNIQUE/.test(e.message) ? 'Ye domain kisi aur client ke paas hai.' : e.message);
  }
  back(res, url, 'Save ho gaya.');
});

router.post('/tenants/:id/password', (req, res) => {
  const url = `/admin/tenants/${req.tenant.id}`;
  const password = String(req.body.password || '');
  if (password.length < 8) return back(res, url, 'Password kam se kam 8 akshar ka ho.');
  const user = q.get('SELECT id FROM users WHERE tenant_id=?', req.tenant.id);
  setPassword(user.id, password);
  back(res, url, 'Password badal gaya.');
});

router.post('/tenants/:id/delete', (req, res) => {
  const t = req.tenant;
  if (req.body.confirm !== t.slug) return back(res, `/admin/tenants/${t.id}`, 'Slug match nahi hua, delete nahi kiya.');
  const files = q.all('SELECT i.file FROM images i JOIN properties p ON p.id=i.property_id WHERE p.tenant_id=?', t.id);
  q.run('DELETE FROM tenants WHERE id=?', t.id);
  for (const { file } of files) fs.rmSync(path.join(UPLOAD_DIR, file), { force: true });
  back(res, '/admin', `${t.name} delete ho gaya.`);
});

module.exports = router;
