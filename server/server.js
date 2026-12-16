// server.js — Express server for the Shoe Store Support AI Agent.
//
// Run:  npm install && npm run dev        (then open http://localhost:3000)
// Endpoints:
//   GET  /                     -> demo shoe store (widget/demo-store.html)
//   GET  /api/health           -> { ok: true, products: 60 }
//   GET  /api/products?category=&brand=&search=&minPrice=&maxPrice=&size=
//   GET  /api/products/:id     -> one shoe (S001..S060)
//   GET  /api/orders/:id       -> one order (ORD1001..ORD1005)
//   GET  /api/policies         -> returns / refunds / shipping / payment / size guide
//   POST /api/chat { message } -> { intent, language, reply, products, orderId, escalate }
//   POST /api/auth/signup|login|logout|send-otp|verify-otp, GET /api/auth/me
//   GET  /api/auth/google, /api/auth/google/callback -> Google sign-in (see routes/auth-google.js)
//   POST /api/checkout (login required) -> mock order confirmation
//   POST /voice, /voice/respond -> Twilio voice webhooks (see routes/twilio-voice.js)

// Load .env if the dotenv package is installed. Guarded on purpose: the
// server must still start when dotenv is missing (env vars then come from
// the shell). After `npm install dotenv`, values from .env are picked up.
// NOTE: this must stay above the auth/agent requires — they read
// process.env (JWT_SECRET, GEMINI_API_KEY) at load time.
try { require('dotenv').config(); } catch { /* dotenv not installed yet */ }

const express = require('express');
const cookieParser = require('cookie-parser');
const fs = require('fs');
const path = require('path');
const { answerQuery, answerQueryLive, loadJson } = require('./lib/agent');
const { isGeminiConfigured, geminiModel } = require('./lib/gemini');
const twilioVoice = require('./routes/twilio-voice');
const authRouter = require('./routes/auth');
const { requireAuth } = require('./routes/auth');
const authGoogleRouter = require('./routes/auth-google');

const app = express();
const PORT = process.env.PORT || 3000;
// Trust the proxy headers (X-Forwarded-Proto/Host) from ngrok / Render so
// req.protocol + req.get('host') are the PUBLIC URL. Needed for Twilio
// signature validation (twilio-voice.js) and the Google callback URL.
app.set('trust proxy', true);

app.use(express.json());
app.use(express.urlencoded({ extended: true })); // Twilio posts form-encoded data
app.use(cookieParser()); // reads the httpOnly `token` cookie set by auth
app.use(express.static(path.join(__dirname, '..', 'widget'))); // widget.js, widget.css, demo-store.html

const products = loadJson('products.json');
const orders = loadJson('orders.json');
const policies = loadJson('policies.json');

app.get('/api/health', (req, res) => res.json({
  ok: true, products: products.length, orders: orders.length,
  // Which brain answers chat right now — 'gemini' only when GEMINI_API_KEY
  // is set in the environment; otherwise the rule-based engine.
  llm: isGeminiConfigured() ? 'gemini' : 'rule-based',
  geminiConfigured: isGeminiConfigured(),
}));

// List shoes, with filters the store page uses.
app.get('/api/products', (req, res) => {
  const { category, brand, gender, search, minPrice, maxPrice, size } = req.query;
  let out = products;
  if (category) out = out.filter((p) => p.category.toLowerCase() === category.toLowerCase());
  if (brand) out = out.filter((p) => p.brand.toLowerCase() === brand.toLowerCase());
  if (gender) out = out.filter((p) => p.gender.toLowerCase() === gender.toLowerCase());
  if (size) out = out.filter((p) => p.sizes.includes(size));
  if (minPrice) out = out.filter((p) => p.price >= Number(minPrice));
  if (maxPrice) out = out.filter((p) => p.price <= Number(maxPrice));
  if (search) {
    const q = search.toLowerCase();
    out = out.filter((p) => [p.name, p.brand, p.category, p.description, p.best_for, p.colour].join(' ').toLowerCase().includes(q));
  }
  res.json(out);
});

app.get('/api/products/:id', (req, res) => {
  const p = products.find((x) => x.id.toLowerCase() === req.params.id.toLowerCase());
  if (!p) return res.status(404).json({ error: 'Shoe not found. IDs are S001 to S060.' });
  res.json(p);
});

app.get('/api/orders/:id', (req, res) => {
  const o = orders.find((x) => x.id.toLowerCase() === req.params.id.toLowerCase());
  if (!o) return res.status(404).json({ error: 'Order not found. Try ORD1001 to ORD1005.' });
  res.json(o);
});

app.get('/api/policies', (req, res) => res.json(policies));

// Chat — the agent answers only from the JSON data above. Async because
// answerQueryLive() may rewrite the reply with Gemini when GEMINI_API_KEY
// is set; with no key it returns the rule-based answer immediately and the
// response shape is unchanged apart from the added `source` field.
app.post('/api/chat', async (req, res) => {
  const message = (req.body && req.body.message) || '';
  if (!message.trim()) return res.status(400).json({ error: 'Send { "message": "..." }' });
  const answer = await answerQueryLive(message, { products, orders, policies });
  // Attach full product details (with image_url) so the widget can show cards.
  if (answer.products) {
    answer.productDetails = answer.products
      .map((id) => products.find((p) => p.id === id))
      .filter(Boolean);
  }
  res.json(answer);
});

// Auth — email/password + OTP + Google sign-in.
app.use('/api/auth', authRouter);
app.use('/api/auth', authGoogleRouter);

// Checkout (mock) — login required. The frontend blocks checkout before this
// too; the server check is what actually enforces it.
//
// FIX (Dec 2026 interactivity audit): checkout used to return an orderId that
// did not exist anywhere — GET /api/orders/:id 404'd for it, so the "track
// your new order" step was dead. The order is now persisted (in memory AND
// in server/data/orders.json) so tracking works end to end. Delivery is
// FREE on subtotals >= 499, else a flat 49 — same rule the storefront shows.
// Response shape is unchanged, with subtotal/deliveryFee added.
const ORDERS_FILE = path.join(__dirname, 'data', 'orders.json');
app.post('/api/checkout', requireAuth, (req, res) => {
  const body = req.body || {};
  const items = Array.isArray(body.items) ? body.items : [];
  if (!items.length) return res.status(400).json({ error: 'Your cart is empty.' });
  const subtotal = items.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
  const deliveryFee = subtotal >= 499 ? 0 : 49;
  const total = subtotal + deliveryFee;
  const orderId = 'ORD' + (1006 + Math.floor(Math.random() * 900));
  const itemNames = items.map((it) => {
    const p = products.find((x) => x.id === it.id);
    return p ? `${p.name}${it.size ? ' (' + it.size + ')' : ''} x${Number(it.qty) || 1}` : `${it.id} x${Number(it.qty) || 1}`;
  });
  const order = {
    id: orderId,
    customer: req.user.name,
    address: body.address || '',
    payment: body.payment || '',
    items: items.map((it) => it.id),
    itemNames,
    total,
    placedOn: new Date().toISOString().slice(0, 10),
    status: 'Placed',
    tracking: 'Order placed — we will pack it soon.',
  };
  orders.push(order);
  try { fs.writeFileSync(ORDERS_FILE, JSON.stringify(orders, null, 2)); } catch (e) { console.warn('[checkout] could not save orders.json:', e.message); }
  res.json({ ok: true, orderId, subtotal, deliveryFee, total, items: items.length, message: `Order ${orderId} placed. Thank you, ${req.user.name}! (Demo checkout — no payment was taken.)` });
});

// Twilio voice webhooks — no credentials needed to run; Twilio calls these URLs.
app.use('/', twilioVoice);

app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'widget', 'demo-store.html')));

app.listen(PORT, () => {
  console.log(`Shoe Store Support AI Agent running at http://localhost:${PORT}`);
  console.log(`Catalog: ${products.length} shoes | Orders: ${orders.length} | Try: POST /api/chat {"message":"recommend shoes for running"}`);
  console.log(isGeminiConfigured()
    ? `Agent brain: Gemini (${geminiModel()}) — replies are rule-grounded rewrites.`
    : 'Agent brain: rule-based (no GEMINI_API_KEY — set it in .env to enable Gemini rewrites).');
});
