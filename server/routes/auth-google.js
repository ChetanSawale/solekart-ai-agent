// routes/auth-google.js — "Continue with Google" (plain OAuth2, no Passport).
//
// Why plain OAuth2 instead of passport-google-oauth20? Fewer dependencies,
// and every step is visible in ~60 lines, so Chetan can explain it:
//   1. GET /api/auth/google            -> redirect to Google's consent screen.
//   2. Google redirects back to GET /api/auth/google/callback?code=...
//   3. We exchange the code for an access token, fetch the Google profile,
//      find-or-create a user (provider "google", emailVerified true),
//      issue our own JWT cookie, and redirect home.
//
// Setup (Google Cloud Console — https://console.cloud.google.com):
//   1. Create a project -> APIs & Services -> Credentials -> OAuth client ID
//      (type: Web application).
//   2. Authorised redirect URI: http://localhost:3000/api/auth/google/callback
//      (add your live domain later for production).
//   3. Put the values in .env: GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET,
//      GOOGLE_REDIRECT_URI (defaults to the localhost callback above).
//
// If the keys are NOT set, nothing crashes: /api/auth/google redirects to
// the store with ?google_error=not-configured, and the frontend shows
// "Google sign-in needs setup — see README". The rest of the store still works.

const express = require('express');
const fs = require('fs');
const path = require('path');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const { cookieOpts } = require('./auth');

const router = express.Router();
const USERS_FILE = path.join(__dirname, '..', 'data', 'users.json');
const JWT_SECRET = process.env.JWT_SECRET || 'dev-only-secret-change-me';
const states = new Map(); // state -> createdAt (CSRF check, in-memory, demo only)

function configured() {
  return Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET);
}
function redirectUri(req) {
  return process.env.GOOGLE_REDIRECT_URI || `${req.protocol}://${req.get('host')}/api/auth/google/callback`;
}
function loadUsers() {
  try { return JSON.parse(fs.readFileSync(USERS_FILE, 'utf8')); } catch { return []; }
}

// GET /api/auth/google — start Google sign-in.
router.get('/google', (req, res) => {
  if (!configured()) return res.redirect('/?google_error=not-configured');
  const state = crypto.randomBytes(24).toString('hex'); // CSRF token
  states.set(state, Date.now());
  const params = new URLSearchParams({
    client_id: process.env.GOOGLE_CLIENT_ID,
    redirect_uri: redirectUri(req),
    response_type: 'code',
    scope: 'openid email profile',
    state,
    access_type: 'offline',
    prompt: 'select_account',
  });
  res.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${params}`);
});

// GET /api/auth/google/callback — Google sends ?code=...&state=... here.
router.get('/google/callback', async (req, res) => {
  const { code, state } = req.query;
  if (!configured()) return res.redirect('/?google_error=not-configured');
  if (!code || !state || !states.has(state)) return res.redirect('/?google_error=invalid-state');
  const stateAge = Date.now() - states.get(state);
  states.delete(state);
  if (stateAge > 10 * 60 * 1000) return res.redirect('/?google_error=invalid-state');
  try {
    // 1. Exchange the code for tokens.
    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code, client_id: process.env.GOOGLE_CLIENT_ID, client_secret: process.env.GOOGLE_CLIENT_SECRET,
        redirect_uri: redirectUri(req), grant_type: 'authorization_code',
      }),
    });
    const tokens = await tokenRes.json();
    if (!tokens.access_token) throw new Error('Google token exchange failed.'); // never log token payloads
    // 2. Fetch the Google profile.
    const meRes = await fetch('https://www.googleapis.com/oauth2/v2/userinfo', {
      headers: { Authorization: `Bearer ${tokens.access_token}` },
    });
    const profile = await meRes.json();
    if (!profile.email || profile.verified_email === false) throw new Error('Google did not return a verified email.');
    // 3. Find-or-create a local user.
    const users = loadUsers();
    let user = users.find((u) => u.email === profile.email.toLowerCase());
    if (!user) {
      user = { id: 'U' + Date.now().toString(36).toUpperCase(), name: profile.name || profile.email.split('@')[0], email: profile.email.toLowerCase(), passwordHash: null, emailVerified: true, provider: 'google', googleId: profile.id, role: 'customer', addresses: [], createdAt: new Date().toISOString() };
      users.push(user);
    } else {
      user.emailVerified = true;
      user.googleId = profile.id;
    }
    fs.writeFileSync(USERS_FILE, JSON.stringify(users, null, 2));
    // 4. Issue our own JWT cookie and go home.
    const token = jwt.sign({ id: user.id, email: user.email, role: user.role || 'customer' }, JWT_SECRET, { expiresIn: '7d' });
    res.cookie('token', token, cookieOpts());
    res.redirect('/?google=ok');
  } catch (err) {
    console.error('[auth-google]', err.message);
    res.redirect('/?google_error=failed');
  }
});

module.exports = router;
