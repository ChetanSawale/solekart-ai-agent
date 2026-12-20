// routes/auth.js — email/password + OTP auth for the shoe store.
//
// Storage: server/data/users.json (demo store — replace with MongoDB later).
// Passwords are NEVER stored in plain text: bcrypt hashes only (bcryptjs).
// Sessions: JWT (jsonwebtoken), 7-day expiry, sent BOTH ways:
//   - httpOnly cookie `token` (browser sends it automatically), and
//   - JSON response { token } so the frontend can also use an
//     `Authorization: Bearer <token>` header.
// JWT_SECRET comes from .env. If it is missing we use a dev-only fallback
// and print a loud warning — never do that in production.
//
// OTP flow (email login without a password):
//   POST /api/auth/send-otp { email }  -> 6-digit OTP, valid 10 minutes.
//     DEMO ONLY: when DEMO_MODE=true the OTP is logged to the server console
//     AND returned in the response, so you can test without an email service.
//     When DEMO_MODE is not true, the OTP is never returned — it must be
//     emailed (see the SendGrid TODO below) and the response only says "sent".
//   POST /api/auth/verify-otp { email, otp } -> marks email verified, issues JWT.
//     If the email has no account yet, OTP login creates one (provider "otp").
//
// Endpoints: POST /api/auth/signup, /login, /logout, /send-otp, /verify-otp,
//            GET  /api/auth/me

const express = require('express');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const fs = require('fs');
const path = require('path');

const router = express.Router();
const USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');
const OTP_TTL_MS = 10 * 60 * 1000; // 10 minutes
const OTP_RESEND_MS = 30 * 1000;   // 30 seconds between sends, per email
const otps = new Map(); // email -> { code, expiresAt, lastSentAt } (in-memory, demo only)

const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
if (!process.env.JWT_SECRET) {
  console.warn('[auth] WARNING: JWT_SECRET is not set — using a dev-only fallback. Set JWT_SECRET in .env before going live.');
}
const DEMO_MODE = process.env.DEMO_MODE === 'true';

// --- tiny JSON "database" helpers ---
function loadUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch { return []; }
}
function saveUsers(users) {
  fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
}
function publicUser(u) {
  return { id: u.id, name: u.name, email: u.email, emailVerified: !!u.emailVerified, provider: u.provider || 'local', role: u.role || 'customer' };
}

// Seeded employee account (demo): employee@solekart.in / Employee1234.
// Created on first boot if missing so a fresh clone has an employee login
// without manual setup. The password is bcrypt-hashed like every other
// account — change it before any real deployment.
function ensureEmployeeSeed() {
  const users = loadUsers();
  if (users.some((u) => u.email === 'employee@solekart.in')) return;
  users.push({
    id: 'E001', name: 'SoleKart Employee', email: 'employee@solekart.in',
    passwordHash: bcrypt.hashSync('Employee1234', 10),
    emailVerified: true, provider: 'local', role: 'employee',
    createdAt: new Date().toISOString(),
  });
  try { saveUsers(users); } catch (e) { console.warn('[auth] could not seed employee account:', e.message); }
}
ensureEmployeeSeed();
function issueToken(res, user) {
  const token = jwt.sign({ id: user.id, email: user.email, role: user.role || 'customer' }, JWT_SECRET, { expiresIn: '7d' });
  // httpOnly = JavaScript on the page cannot read it (protects against XSS theft).
  res.cookie('token', token, { httpOnly: true, sameSite: 'lax', maxAge: 7 * 24 * 60 * 60 * 1000 });
  return token;
}
// Middleware: attach req.user if a valid JWT is present (cookie or Bearer header).
function requireAuth(req, res, next) {
  const fromCookie = req.cookies && req.cookies.token;
  const fromHeader = (req.headers.authorization || '').replace(/^Bearer\s+/i, '');
  const token = fromCookie || fromHeader;
  if (!token) return res.status(401).json({ error: 'Login required. Please log in first.' });
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    const user = loadUsers().find((u) => u.id === payload.id);
    if (!user) return res.status(401).json({ error: 'Account not found. Please log in again.' });
    req.user = publicUser(user);
    next();
  } catch {
    return res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
  }
}

const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || '').trim());
const normEmail = (e) => String(e || '').trim().toLowerCase();

// POST /api/auth/signup { name, email, password }
router.post('/signup', async (req, res) => {
  const { name, email, password } = req.body || {};
  if (!name || !isEmail(email) || !password || password.length < 6) {
    return res.status(400).json({ error: 'Send name, a valid email, and a password of at least 6 characters.' });
  }
  const users = loadUsers();
  if (users.some((u) => u.email === normEmail(email))) {
    return res.status(400).json({ error: 'An account with this email already exists. Try logging in.' });
  }
  const user = {
    id: 'U' + Date.now().toString(36).toUpperCase(),
    name: String(name).trim(),
    email: normEmail(email),
    passwordHash: await bcrypt.hash(password, 10), // bcrypt, 10 rounds
    emailVerified: false,
    provider: 'local',
    role: 'customer',
    createdAt: new Date().toISOString(),
  };
  users.push(user);
  saveUsers(users);
  const token = issueToken(res, user);
  res.status(201).json({ user: publicUser(user), token, message: 'Account created. Verify your email with OTP to unlock full access.' });
});

// POST /api/auth/login { email, password }
router.post('/login', async (req, res) => {
  const { email, password } = req.body || {};
  if (!isEmail(email) || !password) return res.status(400).json({ error: 'Send email and password.' });
  const user = loadUsers().find((u) => u.email === normEmail(email));
  if (!user || !user.passwordHash) return res.status(401).json({ error: 'Wrong email or password.' });
  const ok = await bcrypt.compare(password, user.passwordHash);
  if (!ok) return res.status(401).json({ error: 'Wrong email or password.' });
  const token = issueToken(res, user);
  res.json({ user: publicUser(user), token });
});

// POST /api/auth/logout — clears the cookie. Frontend also clears localStorage.
router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ ok: true, message: 'Logged out.' });
});

// GET /api/auth/me — who is logged in right now (cookie or Bearer token).
router.get('/me', requireAuth, (req, res) => res.json({ user: req.user }));

// POST /api/auth/send-otp { email }
router.post('/send-otp', (req, res) => {
  const { email } = req.body || {};
  if (!isEmail(email)) return res.status(400).json({ error: 'Send a valid email.' });
  const now = Date.now();
  const prev = otps.get(normEmail(email));
  if (prev && now - prev.lastSentAt < OTP_RESEND_MS) {
    return res.status(429).json({ error: 'OTP just sent — please wait 30 seconds before asking again.' });
  }
  const code = String(Math.floor(100000 + Math.random() * 900000)); // 6 digits
  otps.set(normEmail(email), { code, expiresAt: now + OTP_TTL_MS, lastSentAt: now });
  console.log(`[auth] OTP for ${normEmail(email)}: ${code} (valid 10 min)`);
  if (DEMO_MODE) {
    // DEMO ONLY — lets you test without an email service. Never return the
    // OTP in production; email it instead (see TODO below).
    return res.json({ ok: true, message: 'OTP sent (demo mode — shown below, check server console too).', otp: code, demoMode: true });
  }
  // TODO (real email): if SENDGRID_API_KEY is set, send the OTP with SendGrid:
  //   POST https://api.sendgrid.com/v3/mail/send with the code in the body.
  //   Until then, without DEMO_MODE the OTP only exists in the server log.
  return res.json({ ok: true, message: 'OTP sent to your email. It is valid for 10 minutes.' });
});

// POST /api/auth/verify-otp { email, otp }
router.post('/verify-otp', (req, res) => {
  const { email, otp } = req.body || {};
  if (!isEmail(email) || !otp) return res.status(400).json({ error: 'Send email and the 6-digit OTP.' });
  const rec = otps.get(normEmail(email));
  if (!rec) return res.status(400).json({ error: 'No OTP was sent to this email. Tap "Send OTP" first.' });
  if (Date.now() > rec.expiresAt) {
    otps.delete(normEmail(email));
    return res.status(400).json({ error: 'OTP expired (10 minutes). Please request a new one.' });
  }
  if (String(otp).trim() !== rec.code) return res.status(401).json({ error: 'Wrong OTP. Please try again.' });
  otps.delete(normEmail(email));
  const users = loadUsers();
  let user = users.find((u) => u.email === normEmail(email));
  if (!user) {
    // OTP login for a brand-new email: create a passwordless account.
    user = { id: 'U' + Date.now().toString(36).toUpperCase(), name: normEmail(email).split('@')[0], email: normEmail(email), passwordHash: null, emailVerified: true, provider: 'otp', role: 'customer', createdAt: new Date().toISOString() };
    users.push(user);
  } else {
    user.emailVerified = true;
  }
  saveUsers(users);
  const token = issueToken(res, user);
  res.json({ user: publicUser(user), token, message: 'Email verified. You are logged in.' });
});

// Middleware: employee-only routes. Logged out -> 401 (from requireAuth),
// logged-in customer -> 403. Role is read from the stored user record,
// never trusted from the token alone.
function requireEmployee(req, res, next) {
  requireAuth(req, res, () => {
    if (!req.user || req.user.role !== 'employee') {
      return res.status(403).json({ error: 'Employee access only. Log in with an employee account.' });
    }
    next();
  });
}

module.exports = router;
module.exports.requireAuth = requireAuth;
module.exports.requireEmployee = requireEmployee;
module.exports.publicUser = publicUser;
