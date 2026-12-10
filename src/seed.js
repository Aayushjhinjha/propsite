// Demo data: npm run seed  (for testing only, all names are fictional)
const { q, hashPassword, ensureSuperAdmin } = require('./db');
const crypto = require('node:crypto');
ensureSuperAdmin();
if (q.get("SELECT 1 FROM tenants WHERE slug='demo'")) { console.log('Demo already exists.'); process.exit(0); }
const { lastInsertRowid: id } = q.run(`INSERT INTO tenants (name, slug, city, theme, color, hero_title, tagline, about, phone)
  VALUES ('Demo Builders','demo','Jaipur','modern','#0f766e','Find your property in Jaipur','Plots, flats, buildings and PGs in one place','This is a demo website.','0000000000')`);
const password = crypto.randomBytes(9).toString('base64url');
q.run("INSERT INTO users (tenant_id,email,pass_hash,role) VALUES (?,'demo@example.com',?,'client')", id, hashPassword(password));
const rows = [
  ['plot', 'Corner plot, 200 sq yard', 'Ajmer Road', 4500000, '200 sq yard', '', '', 'available'],
  ['building_sale', '3 floor commercial building', 'Tonk Road', 32500000, '4500 sq ft', '', '', 'available'],
  ['flat_sale', '3 BHK flat', 'Vaishali Nagar', 7800000, '1450 sq ft', '3', '', 'available'],
  ['flat_rent', '2 BHK family flat', 'Mansarovar', 16000, '950 sq ft', '2', '', 'available'],
  ['building_rent', 'Entire office building', 'C-Scheme', 180000, '6000 sq ft', '', '', 'available'],
  ['pg_rent', 'Girls PG, 2 sharing', 'Malviya Nagar', 7500, '', '2', 'Girls', 'available'],
  ['plot', 'Park facing plot', 'Jagatpura', 3600000, '150 sq yard', '', '', 'closed'],
  ['flat_sale', '2 BHK flat', 'Sodala', 4200000, '1000 sq ft', '2', '', 'closed'],
  ['flat_rent', '1 BHK flat', 'Sitapura', 9000, '550 sq ft', '1', '', 'closed'],
];
for (const r of rows) q.run(`INSERT INTO properties (tenant_id,category,title,location,price,area,bedrooms,pg_for,status,closed_on)
  VALUES (?,?,?,?,?,?,?,?,?,?)`, id, ...r, r[7] === 'closed' ? '2026-11-15' : null);
console.log(`Demo ready: /site/demo/\nClient login: demo@example.com / ${password}`);
