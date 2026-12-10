const express = require('express');
const { q } = require('./db');
const { CATEGORIES, esc, clean, money, closedLabel, isLive, limited } = require('./util');
const { page } = require('./layout');
const mail = require('./mail');
const wa = require('./wa');

// req.tenant aur req.base pehle se set hote hain (server.js)
const router = express.Router({ mergeParams: true });
router.use((req, res, next) => {
  if (!isLive(req.tenant)) return res.status(503).send(page('Website unavailable', '<main class="auth card"><h1>Website abhi band hai</h1></main>'));
  next();
});

const waLink = (t, text) => `https://wa.me/${esc(t.whatsapp)}?text=${encodeURIComponent(text)}`;

function searchForm(req, { type = '', q: text = '', max = 0 } = {}) {
  const budgets = [[10000, '₹10,000 / month tak'], [25000, '₹25,000 / month tak'], [2500000, '₹25 Lakh tak'], [5000000, '₹50 Lakh tak'], [10000000, '₹1 Cr tak'], [50000000, '₹5 Cr tak']];
  if (max && !budgets.some(([v]) => v === max)) budgets.push([max, `₹${max.toLocaleString('en-IN')} tak`]);
  const opt = (v, label, cur) => `<option value="${v}"${String(v) === String(cur) ? ' selected' : ''}>${label}</option>`;
  return `<form class="search" action="${req.base}/search">
    <label>Kya chahiye<select name="type">${opt('', 'Sab properties', type)}${Object.entries(CATEGORIES).map(([k, v]) => opt(k, v.label, type)).join('')}</select></label>
    <label>Area ya naam<input name="q" value="${esc(text)}" placeholder="Jaise Vaishali Nagar"></label>
    <label>Budget<select name="max">${opt('', 'Koi bhi', max || '')}${budgets.map(([v, l]) => opt(v, l, max)).join('')}</select></label>
    <button class="btn">Search karein</button></form>`;
}

function shell(req, title, body) {
  const t = req.tenant;
  const b = req.base;
  const wa = t.whatsapp && !req.hideFloat ? `<a class="wa" href="${waLink(t, 'Namaste, mujhe property ke baare mein jaankari chahiye.')}" target="_blank" rel="noopener">WhatsApp</a>` : '';
  const cats = q.all("SELECT DISTINCT category FROM properties WHERE tenant_id=? AND status='available'", t.id).map((r) => r.category);
  return page(`${title} | ${t.name}`, `
  <header class="site-head"><a class="brand" href="${b}/">${esc(t.name)}</a>
    <nav>${Object.entries(CATEGORIES).filter(([k]) => cats.includes(k)).map(([k, v]) => `<a href="${b}/c/${k}">${v.label}</a>`).join('')}
    <a href="${b}/sold">Sold / Rented</a><a href="${b}/#contact">Contact</a></nav>
    ${t.phone ? `<a class="btn call" href="tel:${esc(t.phone)}">Call karein</a>` : ''}</header>
  ${body}
  <footer class="site-foot"><b>${esc(t.name)}</b><span>${esc(t.address)}</span>
    <span>${t.phone ? `<a href="tel:${esc(t.phone)}">${esc(t.phone)}</a>` : ''} ${esc(t.email)}</span>${t.rera ? `<span>RERA: ${esc(t.rera)}</span>` : ''}</footer>${wa}<script src="/static/site.js" defer></script>`,
  { bodyClass: `site theme-${t.theme}`, style: `--brand:${t.color}` });
}

function cards(req, rows) {
  if (!rows.length) return '<p class="muted">Abhi yahan koi property nahi hai.</p>';
  return `<div class="cards">${rows.map((p) => {
    const closed = p.status === 'closed';
    const meta = [p.area, p.bedrooms && `${p.bedrooms} BHK/Room`, p.pg_for, p.furnishing].filter(Boolean).join(' · ');
    return `<a class="listing${closed ? ' closed' : ''}" href="${req.base}/p/${p.id}">
      <div class="photo">${p.photo ? `<img src="/uploads/${esc(p.photo)}" alt="${esc(p.title)}" loading="lazy">` : `<span>${esc(CATEGORIES[p.category].label)}</span>`}
      ${closed ? `<em>${closedLabel(p.category)}</em>` : ''}</div>
      <div class="info"><small>${esc(CATEGORIES[p.category].label)}</small><h3>${esc(p.title)}</h3>
      <p>${esc(p.location)}</p><p class="muted">${esc(meta)}</p>${closed ? '' : `<strong>${money(p.price, p.category)}</strong>`}</div></a>`;
  }).join('')}</div>`;
}

const LIST = 'SELECT p.*, (SELECT file FROM images i WHERE i.property_id=p.id ORDER BY i.id LIMIT 1) AS photo FROM properties p WHERE p.tenant_id=?';

const leadForm = (req, propertyId = '') => `
  <form method="post" action="${req.base}/enquiry" class="lead card" id="contact">
    <h2>Site visit / jaankari chahiye?</h2>
    ${req.query.sent ? '<p class="notice">Dhanyavaad! Hum jald call karenge.</p>' : ''}
    <input type="hidden" name="property_id" value="${propertyId}">
    <input class="hp" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
    <label>Aapka naam<input name="name" required maxlength="80"></label>
    <label>Mobile number<input name="phone" required inputmode="tel" pattern="[0-9+ \\-]{8,15}"></label>
    <label>Message<textarea name="message" rows="3" maxlength="500"></textarea></label>
    <button class="btn">Bhejein</button>
    <p class="muted">Aapki details sirf ${esc(req.tenant.name)} ko aapse sampark karne ke liye bheji jayengi.</p>
  </form>`;

router.get('/', (req, res) => {
  const t = req.tenant;
  const latest = q.all(`${LIST} AND p.status='available' ORDER BY p.id DESC LIMIT 9`, t.id);
  const counts = Object.fromEntries(q.all("SELECT category, COUNT(*) n FROM properties WHERE tenant_id=? AND status='available' GROUP BY category", t.id).map((r) => [r.category, r.n]));
  const sold = q.all(`${LIST} AND p.status='closed' ORDER BY p.closed_on DESC LIMIT 3`, t.id);
  res.send(shell(req, 'Home', `
  <section class="hero"><div class="hero-in"><h1>${esc(t.hero_title || `${t.name} mein aapka swagat hai`)}</h1><p>${esc(t.tagline)}</p>${searchForm(req)}</div></section>
  <main class="wrap">
    <div class="cats">${Object.entries(CATEGORIES).map(([k, v]) => `<a class="card" href="${req.base}/c/${k}"><b>${v.label}</b><span>${counts[k] || 0} available</span></a>`).join('')}</div>
    <h2>Nayi properties</h2>${cards(req, latest)}
    ${sold.length ? `<h2>Haal hi mein bik chuki / kiraye par gayi</h2>${cards(req, sold)}<p><a href="${req.base}/sold">Sab dekhein →</a></p>` : ''}
    ${t.about ? `<section class="card"><h2>Hamare baare mein</h2><p class="pre">${esc(t.about)}</p></section>` : ''}
    ${leadForm(req)}
  </main>`));
});

function results(req, res, type, heading) {
  const text = clean(req.query.q, 60);
  const max = Number(req.query.max) > 0 ? Number(req.query.max) : 0;
  const rows = q.all(`${LIST} AND p.status='available' AND (?='' OR p.category=?) AND (?='' OR instr(lower(p.title || ' ' || p.location), lower(?))>0) AND (?=0 OR (p.price>0 AND p.price<=?)) ORDER BY p.id DESC`,
    req.tenant.id, type, type, text, text, max, max);
  res.send(shell(req, heading, `<main class="wrap"><h1>${heading}</h1>${searchForm(req, { type, q: text, max })}
    <p class="muted">${rows.length} property mili</p>
    ${rows.length ? cards(req, rows) : `<div class="card empty"><p>Is search mein koi property nahi mili. Budget ya area badal kar dekhein, ya apni zaroorat humein bhejein.</p><a class="btn" href="${req.base}/#contact">Zaroorat bhejein</a></div>`}</main>`));
}

router.get('/search', (req, res) => {
  const type = Object.hasOwn(CATEGORIES, String(req.query.type)) ? String(req.query.type) : '';
  results(req, res, type, type ? CATEGORIES[type].label : 'Search results');
});

router.get('/c/:category', (req, res, next) => {
  const cat = req.params.category;
  if (!Object.hasOwn(CATEGORIES, cat)) return next();
  results(req, res, cat, CATEGORIES[cat].label);
});

router.get('/sold', (req, res) => {
  const rows = q.all(`${LIST} AND p.status='closed' ORDER BY p.closed_on DESC`, req.tenant.id);
  const groups = Object.entries(CATEGORIES).map(([k, v]) => [k, v, rows.filter((r) => r.category === k)]).filter(([, , r]) => r.length);
  res.send(shell(req, 'Sold / Rented', `<main class="wrap"><h1>Hamara kaam: Sold aur Rented properties</h1>
    <p>Ab tak ${rows.length} deal poori hui.</p>${groups.map(([k, v, r]) => `<h2>${v.label} — ${closedLabel(k)} (${r.length})</h2>${cards(req, r)}`).join('') || cards(req, [])}</main>`));
});

router.get('/p/:id', (req, res, next) => {
  const p = q.get('SELECT * FROM properties WHERE id=? AND tenant_id=?', Number(req.params.id), req.tenant.id);
  if (!p) return next();
  const images = q.all('SELECT file FROM images WHERE property_id=? ORDER BY id', p.id);
  const closed = p.status === 'closed';
  const facts = [['Type', CATEGORIES[p.category].label], ['Location', p.location], ['Area', p.area], ['BHK / Rooms', p.bedrooms], ['Furnishing', p.furnishing], ['PG for', p.pg_for]].filter(([, v]) => v);
  const t = req.tenant;
  const similar = q.all(`${LIST} AND p.status='available' AND p.category=? AND p.id<>? ORDER BY p.id DESC LIMIT 3`, t.id, p.category, p.id);
  const contact = [t.phone && `<a class="btn" href="tel:${esc(t.phone)}">Call karein</a>`,
    t.whatsapp && `<a class="btn wa-btn" target="_blank" rel="noopener" href="${waLink(t, `Namaste, mujhe "${p.title}" (${p.location}) ke baare mein jaankari chahiye.`)}">WhatsApp karein</a>`,
    `<a class="btn ghost" href="#contact">Site visit maangein</a>`].filter(Boolean).join('');
  req.hideFloat = true;
  res.send(shell(req, p.title, `<main class="wrap">
    <div class="detail">
      <div>
        ${images.length ? `<div class="gallery"><img id="mainphoto" src="/uploads/${esc(images[0].file)}" alt="${esc(p.title)}">
          ${images.length > 1 ? `<div class="strip">${images.map((i, n) => `<button type="button" data-src="/uploads/${esc(i.file)}" aria-label="Photo ${n + 1}"${n ? '' : ' class="on"'}><img src="/uploads/${esc(i.file)}" alt=""></button>`).join('')}</div>` : ''}</div>`
          : `<div class="photo none"><span>Photo jald aayegi</span></div>`}
        <section class="card"><table>${facts.map(([k, v]) => `<tr><th>${k}</th><td>${esc(v)}</td></tr>`).join('')}</table><p class="pre">${esc(p.description)}</p></section>
      </div>
      <aside>
        <div class="card summary"><h1>${esc(p.title)}</h1><p class="muted">${esc(p.location)}</p>
          <p class="price">${closed ? `<span class="pill off">${closedLabel(p.category)}</span>` : money(p.price, p.category)}</p>
          <div class="actions">${contact}</div></div>
        ${leadForm(req, closed ? '' : p.id)}
      </aside>
    </div>
    ${similar.length ? `<h2>Aisi aur properties</h2>${cards(req, similar)}` : ''}</main>`));
});

router.post('/enquiry', (req, res) => {
  const b = req.body || {};
  const done = `${req.base}/?sent=1#contact`;
  if (b.website) return res.redirect(done); // bot trap
  if (limited(`lead:${req.ip}`, 8, 3600 * 1000)) return res.status(429).send('Bahut zyada requests. Thodi der baad try karein.');
  const name = clean(b.name, 80);
  const phone = clean(b.phone, 15);
  if (!name || phone.replace(/\D/g, '').length < 8) return res.status(400).send('Naam aur sahi mobile number likhein.');
  const prop = q.get('SELECT id FROM properties WHERE id=? AND tenant_id=?', Number(b.property_id) || 0, req.tenant.id);
  const message = clean(b.message, 500);
  q.run('INSERT INTO leads (tenant_id, property_id, name, phone, message) VALUES (?,?,?,?,?)', req.tenant.id, prop?.id ?? null, name, phone, message);
  const full = prop && q.get('SELECT title, category, location FROM properties WHERE id=?', prop.id);
  mail.notifyLead(req.tenant, { name, phone, message }, full).catch((e) => console.error('Lead email fail:', e.message));
  wa.notifyWhatsApp(req.tenant, { name, phone }, full).catch((e) => console.error('Lead WhatsApp fail:', e.message));
  res.redirect(done);
});

router.use((req, res) => res.status(404).send(shell(req, 'Nahi mila', '<main class="wrap"><h1>Page nahi mila</h1></main>')));

module.exports = router;
