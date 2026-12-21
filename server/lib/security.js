// security.js — headers + in-memory rate limiting (no extra deps).
// Rate limits are per-IP sliding windows; good enough for one container.
// Behind a proxy, Express `trust proxy` makes req.ip the client IP.

function securityHeaders(req, res, next) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  // Microphone allowed for our own voice popup; everything else off.
  res.setHeader('Permissions-Policy', 'microphone=(self), camera=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline'",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com",
    "img-src 'self' data: https:",
    "connect-src 'self'",
    "media-src 'self' blob:",
    "frame-ancestors 'self'",
    "base-uri 'self'",
    "form-action 'self' https://accounts.google.com",
  ].join('; '));
  if (process.env.NODE_ENV === 'production') {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }
  next();
}

// CORS locked to own origin: browsers sending a foreign Origin to /api
// are refused. Same-origin requests (the store itself) pass, as do
// non-browser clients with no Origin header (curl, Twilio webhooks are
// outside /api). Set ALLOWED_ORIGIN to permit one extra frontend origin.
function sameOriginOnly(req, res, next) {
  const origin = req.get('origin');
  if (!origin) return next();
  try {
    const o = new URL(origin);
    if (o.host === req.get('host')) return next();
    if (process.env.ALLOWED_ORIGIN && origin === process.env.ALLOWED_ORIGIN) return next();
  } catch { /* malformed origin -> refuse below */ }
  return res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
}

const buckets = new Map(); // key -> [timestamps]
// rateLimit({ windowMs, max, key }) — key(req) extra discriminator
// (e.g. email) so one attacker cannot lock out everyone, and one
// account cannot be brute-forced from many IPs either.
function rateLimit({ windowMs, max, key }) {
  return (req, res, next) => {
    const now = Date.now();
    const id = `${req.ip || 'unknown'}|${key ? key(req) : req.path}`;
    const hits = (buckets.get(id) || []).filter((t) => now - t < windowMs);
    if (hits.length >= max) {
      const retry = Math.ceil((windowMs - (now - hits[0])) / 1000);
      res.setHeader('Retry-After', String(retry));
      return res.status(429).json({ error: `Too many attempts. Please wait ${retry} seconds and try again.` });
    }
    hits.push(now);
    buckets.set(id, hits);
    if (buckets.size > 10000) { // crude memory guard
      for (const [k, v] of buckets) if (!v.length || now - v[v.length - 1] > windowMs) buckets.delete(k);
    }
    next();
  };
}

// Strip control characters and cap length for free-text inputs.
function cleanText(v, max = 500) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

module.exports = { securityHeaders, sameOriginOnly, rateLimit, cleanText };
