const { esc, CATEGORIES } = require('./util');

const NOINDEX = '<meta name="robots" content="noindex">';
// Custom domain ho to wahi canonical, warna jis host se page khula
const origin = (req) => (req.base === '' && req.tenant.domain ? `https://${req.tenant.domain}` : `${req.protocol}://${req.get('host')}`);
const abs = (req, path = '') => origin(req) + req.base + path;
const trim = (s, n = 155) => {
  const t = String(s ?? '').replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1).trimEnd()}…` : t;
};
const ld = (obj) => `<script type="application/ld+json">${JSON.stringify(obj).replace(/</g, '\\u003c')}</script>`;
const clear = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== '' && v != null));

function headTags(req, { description, path = '/', image, type = 'website', noindex = false, jsonld, title }) {
  const t = req.tenant;
  const hidden = noindex || req.base !== ''; // /site/<slug>/ sirf preview hai, Google se door rakho
  const url = abs(req, path);
  const desc = trim(description);
  return [
    desc && `<meta name="description" content="${esc(desc)}">`,
    hidden ? '<meta name="robots" content="noindex,follow">' : `<link rel="canonical" href="${esc(url)}">`,
    `<meta property="og:site_name" content="${esc(t.name)}">`,
    `<meta property="og:type" content="${type}">`,
    `<meta property="og:title" content="${esc(title)}">`,
    desc && `<meta property="og:description" content="${esc(desc)}">`,
    `<meta property="og:url" content="${esc(url)}">`,
    image && `<meta property="og:image" content="${esc(origin(req) + image)}">`,
    `<meta name="twitter:card" content="${image ? 'summary_large_image' : 'summary'}">`,
    jsonld && ld(jsonld),
  ].filter(Boolean).join('\n');
}

const agentLd = (req) => {
  const t = req.tenant;
  return clear({ '@context': 'https://schema.org', '@type': 'RealEstateAgent', name: t.name, url: abs(req, '/'), telephone: t.phone, email: t.email,
    address: clear({ '@type': 'PostalAddress', streetAddress: t.address, addressLocality: t.city, addressCountry: 'IN' }) });
};

const listingLd = (req, p, images, closed) => clear({ '@context': 'https://schema.org', '@type': 'RealEstateListing', name: p.title,
  description: trim(p.description, 300), url: abs(req, `/p/${p.id}`), datePosted: String(p.created_at || '').slice(0, 10),
  image: images.length ? images.map((i) => origin(req) + `/uploads/${i.file}`) : '',
  offers: p.price > 0 ? { '@type': 'Offer', price: p.price, priceCurrency: 'INR', availability: closed ? 'https://schema.org/SoldOut' : 'https://schema.org/InStock' } : '' });

const xml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' }[c]));

function sitemap(req, q) {
  const t = req.tenant;
  const props = q.all("SELECT id, created_at FROM properties WHERE tenant_id=? AND status='available' ORDER BY id DESC LIMIT 5000", t.id);
  const cats = q.all("SELECT DISTINCT category FROM properties WHERE tenant_id=? AND status='available'", t.id).map((r) => r.category).filter((c) => CATEGORIES[c]);
  const urls = [['/', ''], ...cats.map((c) => [`/c/${c}`, '']), ...props.map((p) => [`/p/${p.id}`, String(p.created_at || '').slice(0, 10)])];
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.map(([path, last]) =>
    `<url><loc>${xml(abs(req, path))}</loc>${last ? `<lastmod>${last}</lastmod>` : ''}</url>`).join('\n')}\n</urlset>\n`;
}

const robots = (req) => (req.base === '' ? `User-agent: *\nAllow: /\nDisallow: /search\nSitemap: ${abs(req, '/sitemap.xml')}\n` : 'User-agent: *\nDisallow: /\n');

module.exports = { NOINDEX, headTags, agentLd, listingLd, sitemap, robots, abs, trim };
