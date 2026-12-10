const { DatabaseSync } = require('node:sqlite');
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const DATA_DIR = path.resolve(process.env.DATA_DIR || path.join(__dirname, '..', 'data'));
const UPLOAD_DIR = path.join(DATA_DIR, 'uploads');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

const db = new DatabaseSync(path.join(DATA_DIR, 'propsite.db'));
db.exec(`
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;
CREATE TABLE IF NOT EXISTS tenants (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, slug TEXT NOT NULL UNIQUE, domain TEXT UNIQUE,
  plan TEXT NOT NULL DEFAULT 'starter', active INTEGER NOT NULL DEFAULT 1, expires_on TEXT,
  theme TEXT NOT NULL DEFAULT 'modern', color TEXT NOT NULL DEFAULT '#0f766e',
  hero_title TEXT DEFAULT '', tagline TEXT DEFAULT '', about TEXT DEFAULT '',
  city TEXT DEFAULT '', phone TEXT DEFAULT '', whatsapp TEXT DEFAULT '', email TEXT DEFAULT '',
  address TEXT DEFAULT '', rera TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, tenant_id INTEGER REFERENCES tenants(id) ON DELETE CASCADE,
  email TEXT NOT NULL UNIQUE, pass_hash TEXT NOT NULL, role TEXT NOT NULL CHECK (role IN ('super','client'))
);
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL, expires INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS properties (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  category TEXT NOT NULL, title TEXT NOT NULL, location TEXT DEFAULT '', price INTEGER DEFAULT 0,
  area TEXT DEFAULT '', bedrooms TEXT DEFAULT '', furnishing TEXT DEFAULT '', pg_for TEXT DEFAULT '',
  description TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'available', closed_on TEXT,
  buyer_private TEXT DEFAULT '', created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS images (
  id INTEGER PRIMARY KEY, property_id INTEGER NOT NULL REFERENCES properties(id) ON DELETE CASCADE, file TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS leads (
  id INTEGER PRIMARY KEY, tenant_id INTEGER NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  property_id INTEGER REFERENCES properties(id) ON DELETE SET NULL,
  name TEXT NOT NULL, phone TEXT NOT NULL, message TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'new',
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS idx_prop ON properties(tenant_id, status, category);
`);

if (!db.prepare('PRAGMA table_info(tenants)').all().some((c) => c.name === 'alert_email')) db.exec("ALTER TABLE tenants ADD COLUMN alert_email TEXT DEFAULT ''");

if (!db.prepare('PRAGMA table_info(tenants)').all().some((c) => c.name === 'alert_whatsapp')) db.exec("ALTER TABLE tenants ADD COLUMN alert_whatsapp TEXT DEFAULT ''");

const q = {
  get: (sql, ...a) => db.prepare(sql).get(...a),
  all: (sql, ...a) => db.prepare(sql).all(...a),
  run: (sql, ...a) => db.prepare(sql).run(...a),
};

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  return `${salt}:${crypto.scryptSync(password, salt, 64).toString('hex')}`;
}
function checkPassword(password, stored) {
  const [salt, hash] = stored.split(':');
  return crypto.timingSafeEqual(Buffer.from(hash, 'hex'), crypto.scryptSync(password, salt, 64));
}

function ensureSuperAdmin() {
  if (q.get("SELECT 1 FROM users WHERE role='super'")) return;
  const email = (process.env.SUPER_EMAIL || 'admin@example.com').toLowerCase();
  const password = process.env.SUPER_PASSWORD || crypto.randomBytes(9).toString('base64url');
  q.run("INSERT INTO users (email, pass_hash, role) VALUES (?,?,'super')", email, hashPassword(password));
  console.log(`Super admin bana: ${email}`);
  if (!process.env.SUPER_PASSWORD) console.log(`Password (sirf ek baar dikhega): ${password}`);
}

module.exports = { q, db, DATA_DIR, UPLOAD_DIR, hashPassword, checkPassword, ensureSuperAdmin };
