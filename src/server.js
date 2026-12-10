const path = require('node:path');
const fs = require('node:fs');
const envFile = path.join(__dirname, '..', '.env');
if (fs.existsSync(envFile)) process.loadEnvFile(envFile);

const express = require('express');
const { q, UPLOAD_DIR, ensureSuperAdmin } = require('./db');
const { isLive } = require('./util');
const auth = require('./auth');
const admin = require('./admin');
const client = require('./client');
const site = require('./site');

ensureSuperAdmin();
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 'loopback'); // Caddy / Nginx isi server par
app.use((req, res, next) => {
  res.set({ 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'SAMEORIGIN', 'Referrer-Policy': 'strict-origin-when-cross-origin' });
  next();
});
app.use('/static', express.static(path.join(__dirname, '..', 'public')));
app.use('/uploads', express.static(UPLOAD_DIR, { maxAge: '7d' }));
app.use(express.urlencoded({ extended: false, limit: '64kb' }));

// Caddy on-demand SSL: sirf registered live domain ko certificate mile
app.get('/internal/domain-check', (req, res) => {
  const host = String(req.query.domain || '').toLowerCase();
  const adminHost = (process.env.ADMIN_HOST || '').toLowerCase();
  res.sendStatus((adminHost && host === adminHost) || isLive(findTenant(host)) ? 200 : 404);
});

function findTenant(hostname) {
  const host = String(hostname || '').toLowerCase().replace(/^www\./, '');
  if (!host) return undefined;
  const base = (process.env.BASE_DOMAIN || '').toLowerCase();
  if (base && host.endsWith(`.${base}`)) return q.get('SELECT * FROM tenants WHERE slug=?', host.slice(0, -base.length - 1));
  return q.get('SELECT * FROM tenants WHERE domain=?', host);
}

// 1) Client ke apne domain / subdomain par uski website
app.use((req, res, next) => {
  const tenant = findTenant(req.hostname);
  if (!tenant) return next();
  req.tenant = tenant;
  req.base = '';
  site(req, res, next);
});

// 2) Panel sirf admin host (ya local testing) par
app.use((req, res, next) => {
  const adminHost = (process.env.ADMIN_HOST || '').toLowerCase();
  const local = ['localhost', '127.0.0.1'].includes(req.hostname);
  if (adminHost && !local && String(req.hostname).toLowerCase() !== adminHost) return res.status(404).send('No website is configured for this domain.');
  next();
});

// Preview: /site/<slug>/
app.use('/site/:slug', (req, res, next) => {
  const tenant = q.get('SELECT * FROM tenants WHERE slug=?', req.params.slug);
  if (!tenant) return res.status(404).send('Website not found');
  req.tenant = tenant;
  req.base = `/site/${tenant.slug}`;
  site(req, res, next);
});

app.use(auth.loadUser);
app.use(auth.router);
app.use('/admin', admin);
app.use('/panel', client);
app.use((req, res) => res.status(404).send('Page not found'));
app.use((err, req, res, next) => {
  console.error(err);
  res.status(err.status || 500).send('Something went wrong. Please try again.');
});

if (require.main === module) {
  const port = Number(process.env.PORT) || 3001;
  app.listen(port, () => console.log(`PropSite running at http://localhost:${port}`));
}
module.exports = app;
