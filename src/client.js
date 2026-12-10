const express = require('express');
const multer = require('multer');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { q, UPLOAD_DIR, checkPassword } = require('./db');
const { CATEGORIES, PLANS, THEMES, esc, clean, money, closedLabel, today, limited } = require('./util');
const { panel, csrf, field, select } = require('./layout');
const { requireRole, checkCsrf, setPassword } = require('./auth');
const ai = require('./ai');
const wa = require('./wa');

const router = express.Router();
router.use(requireRole('client'), (req, res, next) => {
  req.tenant = q.get('SELECT * FROM tenants WHERE id=?', req.user.tenant_id);
  if (!req.tenant.active) return res.status(403).send('Your account is disabled. Contact the admin.');
  next();
});

const LINKS = [['/panel', 'Dashboard'], ['/panel/properties', 'Listings'], ['/panel/leads', 'Leads'], ['/panel/website', 'Website Design']];
const catOptions = Object.fromEntries(Object.entries(CATEGORIES).map(([k, v]) => [k, v.label]));
const back = (res, url, msg) => res.redirect(`${url}?msg=${encodeURIComponent(msg)}`);

// ---------- uploads: sirf asli JPG / PNG / WEBP ----------
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024, files: 6 } });
function imageType(buf) {
  if (buf.length > 12 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return 'jpg';
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return 'png';
  if (buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') return 'webp';
  return null;
}
function saveImages(propertyId, files = []) {
  let skipped = 0;
  let count = q.get('SELECT COUNT(*) n FROM images WHERE property_id=?', propertyId).n;
  for (const f of files) {
    const ext = imageType(f.buffer);
    if (!ext || count >= 10) { skipped++; continue; }
    const name = `${crypto.randomUUID()}.${ext}`;
    fs.writeFileSync(path.join(UPLOAD_DIR, name), f.buffer);
    q.run('INSERT INTO images (property_id, file) VALUES (?,?)', propertyId, name);
    count++;
  }
  return skipped;
}
const withPhotos = [
  (req, res, next) => upload.array('photos', 6)(req, res, (err) => (err ? res.status(400).send('Photo upload failed: max 6 photos, 4 MB each.') : next())),
  checkCsrf,
];

router.get('/', (req, res) => {
  const t = req.tenant;
  const n = (sql) => q.get(sql, t.id).n;
  const stats = [['Available', n("SELECT COUNT(*) n FROM properties WHERE tenant_id=? AND status='available'")],
    ['Sold / Rented', n("SELECT COUNT(*) n FROM properties WHERE tenant_id=? AND status='closed'")],
    ['New leads', n("SELECT COUNT(*) n FROM leads WHERE tenant_id=? AND status='new'")],
    ['Total leads', n('SELECT COUNT(*) n FROM leads WHERE tenant_id=?')]];
  res.send(panel(req, `Welcome, ${t.name}`, LINKS, `
  <div class="stats">${stats.map(([k, v]) => `<div class="card"><b>${v}</b><span>${k}</span></div>`).join('')}</div>
  <section class="card"><p><a class="btn" href="/panel/properties/new">+ New property</a>
  <a class="btn ghost" href="/site/${esc(t.slug)}/" target="_blank">View my website</a></p>
  <p class="muted">Domain: ${esc(t.domain || 'not connected yet')} · Plan: ${esc(t.plan)} ${t.expires_on ? `(until ${esc(t.expires_on)})` : ''}</p></section>
  <section class="card"><h2>Change password</h2><form method="post" action="/panel/password" class="grid">${csrf(req.user)}
  ${field('Current password', 'old', '', 'type="password" required')}${field('New password', 'password', '', 'type="password" minlength="8" required')}
  <button class="btn">Change</button></form></section>`));
});

router.post('/password', checkCsrf, (req, res) => {
  const next = String(req.body.password || '');
  if (!checkPassword(String(req.body.old || ''), req.user.pass_hash) || next.length < 8) return back(res, '/panel', 'The current password is wrong or the new one is too short.');
  setPassword(req.user.id, next);
  res.redirect('/login');
});

router.get('/properties', (req, res) => {
  const cat = CATEGORIES[req.query.category] ? req.query.category : null;
  const rows = q.all(`SELECT * FROM properties WHERE tenant_id=? ${cat ? 'AND category=?' : ''} ORDER BY id DESC`, req.tenant.id, ...(cat ? [cat] : []));
  res.send(panel(req, 'Listings', LINKS, `
  <p><a class="btn" href="/panel/properties/new">+ New property</a></p>
  <div class="chips"><a href="/panel/properties" class="${cat ? '' : 'on'}">All</a>${Object.entries(catOptions).map(([k, v]) => `<a href="?category=${k}" class="${cat === k ? 'on' : ''}">${v}</a>`).join('')}</div>
  <section class="card scroll"><table><tr><th>Property</th><th>Type</th><th>Price</th><th>Status</th><th></th></tr>
  ${rows.map((p) => `<tr><td>${esc(p.title)}<div class="muted">${esc(p.location)}</div></td><td>${esc(catOptions[p.category])}</td><td>${money(p.price, p.category)}</td>
    <td><span class="pill ${p.status === 'available' ? 'ok' : 'off'}">${p.status === 'available' ? 'Available' : closedLabel(p.category)}</span></td>
    <td><a href="/panel/properties/${p.id}">Edit</a></td></tr>`).join('') || '<tr><td colspan="5">No listings yet.</td></tr>'}</table></section>`));
});

function readProperty(body) {
  return {
    category: CATEGORIES[body.category] ? body.category : 'plot',
    title: clean(body.title, 120), location: clean(body.location, 120),
    price: Math.min(Math.max(Math.round(Number(body.price) || 0), 0), 1e12),
    area: clean(body.area, 60), bedrooms: clean(body.bedrooms, 20), furnishing: clean(body.furnishing, 40),
    pg_for: clean(body.pg_for, 20), description: clean(body.description, 3000),
  };
}
const COLS = ['category', 'title', 'location', 'price', 'area', 'bedrooms', 'furnishing', 'pg_for', 'description'];

function propertyForm(req, p, images = []) {
  const action = p.id ? `/panel/properties/${p.id}` : '/panel/properties';
  return panel(req, p.id ? 'Edit property' : 'New property', LINKS, `
  <section class="card"><form method="post" action="${action}" enctype="multipart/form-data" class="grid" id="pform">${csrf(req.user)}
    ${select('Type', 'category', catOptions, p.category || 'plot')}
    ${field('Title', 'title', p.title, 'required placeholder="2 BHK flat, Vaishali Nagar"')}
    ${field('Location', 'location', p.location)}
    ${field('Price ₹ (per month for rent)', 'price', p.price || '', 'type="number" min="0"')}
    ${field('Area', 'area', p.area, 'placeholder="150 sq yard / 1100 sq ft"')}
    ${field('BHK / Rooms', 'bedrooms', p.bedrooms)}
    ${select('Furnishing', 'furnishing', { '': '-', Unfurnished: 'Unfurnished', 'Semi-furnished': 'Semi-furnished', 'Fully furnished': 'Fully furnished' }, p.furnishing || '')}
    ${select('PG for', 'pg_for', { '': '-', Boys: 'Boys', Girls: 'Girls', 'Co-living': 'Co-living' }, p.pg_for || '')}
    <label class="wide">Description<textarea name="description" rows="5">${esc(p.description)}</textarea></label>
    <div class="wide"><button type="button" class="btn ghost" id="aibtn" data-csrf="${esc(req.user.csrf)}">✨ Write description with AI</button> <span class="muted" id="aimsg"></span></div>
    <label class="wide">Photos (JPG/PNG/WEBP, up to 6 at a time, 4 MB each)<input type="file" name="photos" accept="image/jpeg,image/png,image/webp" multiple></label>
    <button class="btn">Save</button>
  </form></section>
  ${images.length ? `<section class="card"><h2>Photos</h2><div class="thumbs">${images.map((i) => `<form method="post" action="/panel/images/${i.id}/delete">${csrf(req.user)}<img src="/uploads/${esc(i.file)}" alt=""><button class="btn ghost">Remove</button></form>`).join('')}</div></section>` : ''}
  ${p.id ? (p.status === 'available' ? `<section class="card"><h2>Mark as ${closedLabel(p.category)}</h2>
    <form method="post" action="${action}/close" class="grid">${csrf(req.user)}
    ${field('Date', 'closed_on', today(), 'type="date" required')}
    ${field('Buyer / tenant (private, not shown on the website)', 'buyer_private', '')}
    <button class="btn">${closedLabel(p.category)}</button></form></section>`
    : `<section class="card"><p>${closedLabel(p.category)}: ${esc(p.closed_on)} ${p.buyer_private ? `· ${esc(p.buyer_private)} (private)` : ''}</p>
    <form method="post" action="${action}/reopen">${csrf(req.user)}<button class="btn ghost">Mark as available again</button></form></section>`)
    + `<section class="card danger"><form method="post" action="${action}/delete" onsubmit="return confirm('Delete this listing?')">${csrf(req.user)}<button class="btn red">Delete listing</button></form></section>` : ''}
  <script src="/static/panel.js"></script>`);
}

router.get('/properties/new', (req, res) => res.send(propertyForm(req, {})));

router.post('/properties', ...withPhotos, (req, res) => {
  const count = q.get('SELECT COUNT(*) n FROM properties WHERE tenant_id=?', req.tenant.id).n;
  if (count >= PLANS[req.tenant.plan]) return back(res, '/panel/properties', 'Listing limit reached for your plan. Ask the admin to upgrade it.');
  const p = readProperty(req.body);
  if (!p.title) return back(res, '/panel/properties/new', 'Title is required.');
  const { lastInsertRowid } = q.run(`INSERT INTO properties (tenant_id, ${COLS}) VALUES (?${',?'.repeat(COLS.length)})`, req.tenant.id, ...COLS.map((c) => p[c]));
  const skipped = saveImages(Number(lastInsertRowid), req.files);
  back(res, `/panel/properties/${lastInsertRowid}`, skipped ? `Saved, but ${skipped} file(s) were skipped (not a photo or over the limit).` : 'Listing saved.');
});

// Har query tenant_id ke saath: ek client dusre ka data nahi chhoo sakta
router.param('pid', (req, res, next, pid) => {
  req.property = q.get('SELECT * FROM properties WHERE id=? AND tenant_id=?', Number(pid), req.tenant.id);
  if (!req.property) return res.status(404).send('Property not found');
  next();
});

router.get('/properties/:pid', (req, res) => res.send(propertyForm(req, req.property, q.all('SELECT * FROM images WHERE property_id=?', req.property.id))));

router.post('/properties/:pid', ...withPhotos, (req, res) => {
  const url = `/panel/properties/${req.property.id}`;
  const p = readProperty(req.body);
  if (!p.title) return back(res, url, 'Title is required.');
  q.run(`UPDATE properties SET ${COLS.map((c) => `${c}=?`)} WHERE id=?`, ...COLS.map((c) => p[c]), req.property.id);
  const skipped = saveImages(req.property.id, req.files);
  back(res, url, skipped ? `Saved, but ${skipped} file(s) were rejected.` : 'Saved.');
});

router.post('/properties/:pid/close', checkCsrf, (req, res) => {
  const date = /^\d{4}-\d{2}-\d{2}$/.test(req.body.closed_on) ? req.body.closed_on : today();
  q.run("UPDATE properties SET status='closed', closed_on=?, buyer_private=? WHERE id=?", date, clean(req.body.buyer_private, 120), req.property.id);
  back(res, `/panel/properties/${req.property.id}`, 'Marked. It now appears on the Sold / Rented page.');
});
router.post('/properties/:pid/reopen', checkCsrf, (req, res) => {
  q.run("UPDATE properties SET status='available', closed_on=NULL, buyer_private='' WHERE id=?", req.property.id);
  back(res, `/panel/properties/${req.property.id}`, 'Marked available again.');
});
router.post('/properties/:pid/delete', checkCsrf, (req, res) => {
  const files = q.all('SELECT file FROM images WHERE property_id=?', req.property.id);
  q.run('DELETE FROM properties WHERE id=?', req.property.id);
  for (const { file } of files) fs.rmSync(path.join(UPLOAD_DIR, file), { force: true });
  back(res, '/panel/properties', 'Listing deleted.');
});
router.post('/images/:iid/delete', checkCsrf, (req, res) => {
  const img = q.get('SELECT i.* FROM images i JOIN properties p ON p.id=i.property_id WHERE i.id=? AND p.tenant_id=?', Number(req.params.iid), req.tenant.id);
  if (!img) return res.status(404).send('Photo not found');
  q.run('DELETE FROM images WHERE id=?', img.id);
  fs.rmSync(path.join(UPLOAD_DIR, img.file), { force: true });
  back(res, `/panel/properties/${img.property_id}`, 'Photo removed.');
});

// ---------- AI ----------
const aiAllowed = (tenantId) => !limited(`ai:${tenantId}`, Number(process.env.AI_DAILY_LIMIT) || 50, 24 * 3600 * 1000);

router.post('/ai/description', checkCsrf, async (req, res) => {
  if (!aiAllowed(req.tenant.id)) return res.status(429).json({ error: "Today's AI limit is used up." });
  try { res.json(await ai.describeProperty(readProperty(req.body))); }
  catch (e) { console.error(e.message); res.status(502).json({ error: 'AI is not responding right now.' }); }
});
router.post('/ai/website', checkCsrf, async (req, res) => {
  if (!aiAllowed(req.tenant.id)) return back(res, '/panel/website', "Today's AI limit is used up.");
  try {
    const c = await ai.siteContent(req.tenant);
    q.run('UPDATE tenants SET hero_title=?, tagline=?, about=? WHERE id=?', clean(c.hero_title, 120), clean(c.tagline, 200), clean(c.about, 1500), req.tenant.id);
    back(res, '/panel/website', c.ai ? 'AI wrote the content. Please read and check it.' : 'Filled basic content (no AI key is set).');
  } catch (e) { console.error(e.message); back(res, '/panel/website', 'AI is not responding right now.'); }
});

// ---------- website builder ----------
router.get('/website', (req, res) => {
  const t = req.tenant;
  res.send(panel(req, 'Website Design', LINKS, `
  <section class="card"><form method="post" action="/panel/website" class="grid">${csrf(req.user)}
    ${field('Business name', 'name', t.name, 'required')}
    ${select('Template', 'theme', THEMES, t.theme)}
    ${field('Brand color', 'color', t.color, 'type="color"')}
    ${field('City', 'city', t.city)}
    ${field('Main heading', 'hero_title', t.hero_title)}
    ${field('Tagline', 'tagline', t.tagline)}
    <label class="wide">About us<textarea name="about" rows="4">${esc(t.about)}</textarea></label>
    ${field('Phone', 'phone', t.phone, 'inputmode="tel"')}
    ${field('WhatsApp (with country code)', 'whatsapp', t.whatsapp, 'placeholder="919876543210"')}
    ${field('Email (shown on the website)', 'email', t.email, 'type="email"')}
    ${field('Lead alert email (new enquiries are sent here)', 'alert_email', t.alert_email, 'type="email"')}
    ${field('Lead alert WhatsApp number (with 91)', 'alert_whatsapp', t.alert_whatsapp, 'inputmode="tel" placeholder="919876543210"')}
    ${field('Address', 'address', t.address)}
    ${field('RERA number', 'rera', t.rera)}
    <button class="btn">Save</button>
  </form></section>
  <section class="card"><form method="post" action="/panel/ai/website">${csrf(req.user)}
    <button class="btn ghost">✨ Write heading and about with AI</button>
    <a href="/site/${esc(t.slug)}/" target="_blank">View website</a>
    <p class="muted">This replaces the current heading, tagline and about text.</p></form></section>`));
});
router.post('/website', checkCsrf, (req, res) => {
  const b = req.body;
  q.run(`UPDATE tenants SET name=?, theme=?, color=?, city=?, hero_title=?, tagline=?, about=?, phone=?, whatsapp=?, email=?, alert_email=?, alert_whatsapp=?, address=?, rera=? WHERE id=?`,
    clean(b.name, 80) || req.tenant.name, THEMES[b.theme] ? b.theme : 'modern', /^#[0-9a-f]{6}$/i.test(b.color) ? b.color : req.tenant.color,
    clean(b.city, 60), clean(b.hero_title, 120), clean(b.tagline, 200), clean(b.about, 1500), clean(b.phone, 20),
    clean(b.whatsapp, 20).replace(/\D/g, ''), clean(b.email, 120), clean(b.alert_email, 120).replace(/[\r\n,;]/g, ''), clean(b.alert_whatsapp, 20).replace(/\D/g, ''), clean(b.address, 200), clean(b.rera, 60), req.tenant.id);
  back(res, '/panel/website', 'Website updated.');
});

// ---------- leads ----------
const LEAD_STATUS = { new: 'New', called: 'Contacted', visit: 'Site visit', won: 'Deal done', lost: 'Closed' };
router.get('/leads', (req, res) => {
  const leads = q.all('SELECT l.*, p.title FROM leads l LEFT JOIN properties p ON p.id=l.property_id WHERE l.tenant_id=? ORDER BY l.id DESC LIMIT 500', req.tenant.id);
  res.send(panel(req, 'Leads', LINKS, `<section class="card scroll"><table><tr><th>Name</th><th>Phone</th><th>Property / message</th><th>Received (UTC)</th><th>Status</th></tr>
  ${leads.map((l) => `<tr><td>${esc(l.name)}</td><td><a href="tel:${esc(l.phone)}">${esc(l.phone)}</a><br><a href="${esc(wa.replyLink(req.tenant, l, l.title))}" target="_blank" rel="noopener">WhatsApp</a></td><td>${esc(l.title || 'General')}<div class="muted">${esc(l.message)}</div></td><td>${esc(l.created_at)}</td>
    <td><form method="post" action="/panel/leads/${l.id}" class="inline">${csrf(req.user)}${select('', 'status', LEAD_STATUS, l.status)}<button class="btn ghost">Save</button></form></td></tr>`).join('') || '<tr><td colspan="5">No leads yet.</td></tr>'}</table></section>`));
});
router.post('/leads/:lid', checkCsrf, (req, res) => {
  if (LEAD_STATUS[req.body.status]) q.run('UPDATE leads SET status=? WHERE id=? AND tenant_id=?', req.body.status, Number(req.params.lid), req.tenant.id);
  back(res, '/panel/leads', 'Status saved.');
});

module.exports = router;
