const { test, before, after } = require('node:test');
const assert = require('node:assert');
const http = require('node:http');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'propsite-'));
Object.assign(process.env, { SUPER_EMAIL: 'boss@example.com', SUPER_PASSWORD: 'super-pass-123', ADMIN_HOST: 'panel.test', BASE_DOMAIN: 'sites.test', NODE_ENV: 'test', ANTHROPIC_API_KEY: '' });
const app = require('../src/server');
const { q } = require('../src/db');
let server, port;
before(() => new Promise((r) => { server = app.listen(0, () => { port = server.address().port; r(); }); }));
after(() => { server.close(); require('../src/db').db.close(); fs.rmSync(process.env.DATA_DIR, { recursive: true, force: true }); });

function call(url, { method = 'GET', host = 'localhost', cookie, form, body, type } = {}) {
  const data = form ? new URLSearchParams(form).toString() : body;
  return new Promise((resolve, reject) => {
    const headers = { host };
    if (cookie) headers.cookie = cookie;
    if (data) Object.assign(headers, { 'content-type': type || 'application/x-www-form-urlencoded', 'content-length': Buffer.byteLength(data) });
    const req = http.request({ port, path: url, method, headers }, (res) => {
      let text = '';
      res.on('data', (c) => (text += c));
      res.on('end', () => resolve({ status: res.statusCode, text, headers: res.headers }));
    });
    req.on('error', reject);
    req.end(data);
  });
}
async function login(email, password) {
  const res = await call('/login', { method: 'POST', form: { email, password } });
  assert.equal(res.status, 302);
  const cookie = res.headers['set-cookie'][0].split(';')[0];
  const home = await call(res.headers.location, { cookie });
  return { cookie, _csrf: home.text.match(/name="_csrf" value="([^"]+)"/)[1] };
}
function multipart(fields, files = []) {
  const b = 'XBOUNDARY';
  const parts = Object.entries(fields).map(([k, v]) => Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
  for (const f of files) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="photos"; filename="${f.name}"\r\nContent-Type: image/png\r\n\r\n`), f.data, Buffer.from('\r\n'));
  parts.push(Buffer.from(`--${b}--\r\n`));
  return { body: Buffer.concat(parts), type: `multipart/form-data; boundary=${b}` };
}

let boss, a, b;
test('super admin client banata hai', async () => {
  boss = await login('boss@example.com', 'super-pass-123');
  for (const [name, slug, domain] of [['Alpha Estates', 'alpha', 'https://www.alpha.test/'], ['Beta Builders', 'beta', 'beta.example']]) {
    const res = await call('/admin/tenants', { method: 'POST', cookie: boss.cookie, form: { _csrf: boss._csrf, name, slug, domain, email: `${slug}@example.com`, password: 'client-pass-1', plan: 'starter' } });
    assert.match(decodeURIComponent(res.headers.location), /Website created/);
  }
  a = await login('alpha@example.com', 'client-pass-1');
  b = await login('beta@example.com', 'client-pass-1');
});

test('client listing + photo, galat file reject', async () => {
  const png = Buffer.from('89504e470d0a1a0a0000000d49484452', 'hex');
  const res = await call('/panel/properties', { method: 'POST', cookie: a.cookie, ...multipart({ _csrf: a._csrf, category: 'plot', title: '<script>x</script> Plot', price: '4500000' },
    [{ name: 'a.png', data: png }, { name: 'evil.png', data: Buffer.from('<html>bad</html>') }]) });
  assert.equal(res.status, 302);
  assert.equal(q.get('SELECT COUNT(*) n FROM images').n, 1);
});

test('apne domain par apni website, XSS escape, panel nahi khulta', async () => {
  const home = await call('/', { host: 'www.alpha.test' });
  assert.equal(home.status, 200);
  assert.match(home.text, /Alpha Estates/);
  assert.ok(!home.text.includes('<script>x'));
  assert.match((await call('/c/plot', { host: 'alpha.sites.test' })).text, /45 Lakh/);
  assert.ok(!(await call('/', { host: 'beta.example' })).text.includes('Plot</h3>'));
  assert.equal((await call('/admin', { host: 'alpha.test', cookie: boss.cookie })).status, 404);
  assert.equal((await call('/', { host: 'unknown.test' })).status, 404);
  assert.equal((await call('/internal/domain-check?domain=alpha.test')).status, 200);
  assert.equal((await call('/internal/domain-check?domain=nobody.test')).status, 404);
});

test('ek client dusre ka data nahi chhoo sakta, CSRF zaroori', async () => {
  const pid = q.get('SELECT id FROM properties').id;
  const iid = q.get('SELECT id FROM images').id;
  assert.equal((await call(`/panel/properties/${pid}`, { cookie: b.cookie })).status, 404);
  assert.equal((await call(`/panel/properties/${pid}/delete`, { method: 'POST', cookie: b.cookie, form: { _csrf: b._csrf } })).status, 404);
  assert.equal((await call(`/panel/images/${iid}/delete`, { method: 'POST', cookie: b.cookie, form: { _csrf: b._csrf } })).status, 404);
  assert.equal((await call(`/panel/properties/${pid}/delete`, { method: 'POST', cookie: a.cookie, form: {} })).status, 403);
  assert.equal((await call(`/p/${pid}`, { host: 'beta.example' })).status, 404);
  assert.equal((await call('/admin', { cookie: a.cookie })).status, 403);
});

test('lead, sold page, private buyer chhupa rehta hai', async () => {
  const pid = q.get('SELECT id FROM properties').id;
  await call('/enquiry', { method: 'POST', host: 'alpha.test', form: { name: 'Ravi', phone: '9000000000', property_id: pid } });
  assert.match((await call('/panel/leads', { cookie: a.cookie })).text, /Ravi/);
  assert.ok(!(await call('/panel/leads', { cookie: b.cookie })).text.includes('Ravi'));
  await call(`/panel/properties/${pid}/close`, { method: 'POST', cookie: a.cookie, form: { _csrf: a._csrf, closed_on: '2026-12-01', buyer_private: 'SecretBuyer' } });
  const sold = await call('/sold', { host: 'alpha.test' });
  assert.match(sold.text, /Plot \/ Land — Sold \(1\)/);
  assert.ok(!sold.text.includes('SecretBuyer'));
  assert.ok(!(await call(`/p/${pid}`, { host: 'alpha.test' })).text.includes('SecretBuyer'));
});

test('search type, area aur budget se filter karta hai', async () => {
  const hit = await call('/search?type=flat_sale&q=&max=', { host: 'alpha.test' });
  assert.equal(hit.status, 200);
  assert.match(hit.text, /0 properties found/);
  assert.equal((await call('/search?type=__proto__&max=abc', { host: 'alpha.test' })).status, 200);
});

test('nayi enquiry par builder ko email jata hai, fail ho to bhi lead save', async () => {
  const mail = require('../src/mail');
  const sent = [];
  mail._setTransport({ sendMail: async (m) => { sent.push(m); } });
  q.run("UPDATE tenants SET alert_email='owner@alpha.test' WHERE slug='alpha'");
  await call('/enquiry', { method: 'POST', host: 'alpha.test', form: { name: 'Mail\nTest', phone: '9111111111', message: 'hello' } });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(sent.length, 1);
  assert.equal(sent[0].to, 'owner@alpha.test');
  assert.ok(!sent[0].subject.includes('\n'));
  assert.match(sent[0].text, /9111111111/);
  mail._setTransport({ sendMail: async () => { throw new Error('smtp down'); } });
  const before = q.get('SELECT COUNT(*) n FROM leads').n;
  const res = await call('/enquiry', { method: 'POST', host: 'alpha.test', form: { name: 'Raj', phone: '9222222222' } });
  assert.equal(res.status, 302);
  assert.equal(q.get('SELECT COUNT(*) n FROM leads').n, before + 1);
  mail._setTransport(undefined);
});

test('WhatsApp alert template ke saath jata hai, fail ho to lead save, reply link bante hain', async () => {
  const wa = require('../src/wa');
  Object.assign(process.env, { WA_TOKEN: 'tok', WA_PHONE_ID: '123', WA_TEMPLATE: 'new_lead' });
  const calls = [];
  wa._setFetch(async (url, opt) => { calls.push({ url, body: JSON.parse(opt.body), auth: opt.headers.authorization }); return { ok: true, status: 200 }; });
  q.run("UPDATE tenants SET alert_whatsapp='9876543210' WHERE slug='alpha'");
  await call('/enquiry', { method: 'POST', host: 'alpha.test', form: { name: 'Sita\nDevi', phone: '9333333333' } });
  await new Promise((r) => setTimeout(r, 50));
  assert.equal(calls.length, 1);
  assert.match(calls[0].url, /\/123\/messages$/);
  assert.equal(calls[0].auth, 'Bearer tok');
  assert.equal(calls[0].body.to, '919876543210');
  assert.equal(calls[0].body.template.name, 'new_lead');
  assert.equal(calls[0].body.template.components[0].parameters[0].text, 'Sita Devi');
  wa._setFetch(async () => ({ ok: false, status: 401 }));
  const before = q.get('SELECT COUNT(*) n FROM leads').n;
  assert.equal((await call('/enquiry', { method: 'POST', host: 'alpha.test', form: { name: 'Raj', phone: '9444444444' } })).status, 302);
  assert.equal(q.get('SELECT COUNT(*) n FROM leads').n, before + 1);
  assert.match((await call('/panel/leads', { cookie: a.cookie })).text, /https:\/\/wa\.me\/919333333333\?text=/);
  assert.equal(wa.toWaNumber('098765 43210'), '919876543210');
  wa._setFetch(null);
  delete process.env.WA_TOKEN;
});

test('AI fallback aur website builder', async () => {
  const res = await call('/panel/ai/description', { method: 'POST', cookie: a.cookie, form: { _csrf: a._csrf, category: 'pg_rent', title: 'Boys PG' } });
  assert.match(JSON.parse(res.text).text, /Boys PG/);
  await call('/panel/ai/website', { method: 'POST', cookie: a.cookie, form: { _csrf: a._csrf } });
  assert.ok(q.get("SELECT about FROM tenants WHERE slug='alpha'").about);
  await call('/panel/website', { method: 'POST', cookie: a.cookie, form: { _csrf: a._csrf, name: 'Alpha', theme: 'luxury', color: 'red;}bad' } });
  const t = q.get("SELECT theme, color, domain FROM tenants WHERE slug='alpha'");
  assert.deepEqual({ ...t }, { theme: 'luxury', color: '#0f766e', domain: 'alpha.test' });
});

test('super admin website band kar sakta hai', async () => {
  const id = q.get("SELECT id FROM tenants WHERE slug='alpha'").id;
  await call(`/admin/tenants/${id}`, { method: 'POST', cookie: boss.cookie, form: { _csrf: boss._csrf, domain: 'alpha.test', plan: 'pro', active: '0' } });
  assert.equal((await call('/', { host: 'alpha.test' })).status, 503);
  assert.equal((await call('/internal/domain-check?domain=alpha.test')).status, 404);
  assert.equal((await call('/panel', { cookie: a.cookie })).status, 403);
});
