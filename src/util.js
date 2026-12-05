const CATEGORIES = {
  plot: { label: 'Plot / Land', deal: 'sale' },
  building_sale: { label: 'Building (Sale)', deal: 'sale' },
  flat_sale: { label: 'Flat (Sale)', deal: 'sale' },
  flat_rent: { label: 'Flat on Rent', deal: 'rent' },
  building_rent: { label: 'Building on Rent', deal: 'rent' },
  pg_rent: { label: 'PG on Rent', deal: 'rent' },
};
const PLANS = { starter: 25, pro: 200, business: 100000 };
const THEMES = { modern: 'Modern', classic: 'Classic Builder', luxury: 'Luxury Dark' };

const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);

function money(n, category) {
  if (!n) return 'Price on request';
  let s;
  if (n >= 1e7) s = `₹${+(n / 1e7).toFixed(2)} Cr`;
  else if (n >= 1e5) s = `₹${+(n / 1e5).toFixed(2)} Lakh`;
  else s = `₹${n.toLocaleString('en-IN')}`;
  return CATEGORIES[category]?.deal === 'rent' ? `${s} / month` : s;
}
const closedLabel = (category) => (CATEGORIES[category]?.deal === 'rent' ? 'Rented Out' : 'Sold');
const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const isLive = (t) => !!t && t.active === 1 && (!t.expires_on || t.expires_on >= today());

// Simple in-memory limiter (single server ke liye kaafi)
const hits = new Map();
function limited(key, max, windowMs) {
  const now = Date.now();
  if (hits.size > 5000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
  let h = hits.get(key);
  if (!h || h.reset < now) hits.set(key, (h = { n: 0, reset: now + windowMs }));
  return ++h.n > max;
}

module.exports = { CATEGORIES, PLANS, THEMES, esc, clean, money, closedLabel, today, isLive, limited };
