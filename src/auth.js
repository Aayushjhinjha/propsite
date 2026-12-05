const crypto = require('node:crypto');
const express = require('express');
const { q, checkPassword, hashPassword } = require('./db');
const { esc, clean, limited } = require('./util');
const { page } = require('./layout');

const WEEK = 7 * 24 * 3600 * 1000;
const sha = (v) => crypto.createHash('sha256').update(v).digest('hex');
const readCookie = (req, name) => (req.headers.cookie || '').split(';').map((c) => c.trim().split('=')).find(([k]) => k === name)?.[1];
const cookieOpts = () => ({ httpOnly: true, sameSite: 'lax', secure: process.env.NODE_ENV === 'production', path: '/' });

function loadUser(req, res, next) {
  const token = readCookie(req, 'propsite_sid');
  if (token) {
    const row = q.get(`SELECT u.*, s.csrf FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token=? AND s.expires>?`, sha(token), Date.now());
    if (row) req.user = row;
  }
  next();
}
const requireRole = (role) => (req, res, next) => {
  if (!req.user) return res.redirect('/login');
  if (req.user.role !== role) return res.status(403).send('Access nahi hai');
  next();
};
function checkCsrf(req, res, next) {
  if (req.method === 'POST' && req.body?._csrf !== req.user.csrf) return res.status(403).send('Form expire ho gaya. Page refresh karke dobara try karein.');
  next();
}

const router = express.Router();
const loginPage = (msg = '') => page('Login', `
  <div class="auth card"><h1>PropSite Login</h1>${msg ? `<p class="alert">${esc(msg)}</p>` : ''}
  <form method="post" action="/login">
    <label>Email<input type="email" name="email" required autofocus></label>
    <label>Password<input type="password" name="password" required></label>
    <button class="btn">Login karein</button>
  </form></div>`);

router.get('/login', (req, res) => res.send(loginPage()));
router.post('/login', (req, res) => {
  const email = clean(req.body?.email).toLowerCase();
  if (limited(`login:${req.ip}`, 10, 15 * 60 * 1000)) return res.status(429).send(loginPage('Bahut zyada koshish. 15 minute baad try karein.'));
  const user = q.get('SELECT * FROM users WHERE email=?', email);
  if (!user || !checkPassword(String(req.body?.password || ''), user.pass_hash)) return res.status(401).send(loginPage('Email ya password galat hai.'));
  const token = crypto.randomBytes(32).toString('hex');
  q.run('DELETE FROM sessions WHERE expires<?', Date.now());
  q.run('INSERT INTO sessions (token, user_id, csrf, expires) VALUES (?,?,?,?)', sha(token), user.id, crypto.randomBytes(24).toString('hex'), Date.now() + WEEK);
  res.cookie('propsite_sid', token, { ...cookieOpts(), maxAge: WEEK });
  res.redirect(user.role === 'super' ? '/admin' : '/panel');
});
router.post('/logout', (req, res) => {
  const token = readCookie(req, 'propsite_sid');
  if (token) q.run('DELETE FROM sessions WHERE token=?', sha(token));
  res.clearCookie('propsite_sid', cookieOpts());
  res.redirect('/login');
});
router.get('/', (req, res) => res.redirect(req.user ? (req.user.role === 'super' ? '/admin' : '/panel') : '/login'));

function setPassword(userId, password) {
  q.run('UPDATE users SET pass_hash=? WHERE id=?', hashPassword(password), userId);
  q.run('DELETE FROM sessions WHERE user_id=?', userId);
}

module.exports = { router, loadUser, requireRole, checkCsrf, setPassword };
