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

const express = require('express');
const cookieParser = require('cookie-parser');
const path = require('path');
const { answerQuery, loadJson } = require('./lib/agent');
const twilioVoice = require('./routes/twilio-voice');
const authRouter = require('./routes/auth');
const { requireAuth } = require('./routes/auth');
const authGoogleRouter = require('./routes/auth-google');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.urlencoded({ extended: true })); // Twilio posts form-encoded data
app.use(cookieParser()); // reads the httpOnly `token` cookie set by auth
app.use(express.static(path.join(__dirname, '..', 'widget'))); // widget.js, widget.css, demo-store.html

const products = loadJson('products.json');
const orders = loadJson('orders.json');
const policies = loadJson('policies.json');

app.get('/api/health', (req, res) => res.json({ ok: true, products: products.length, orders: orders.length }));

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

// Chat — the agent answers only from the JSON data above.
app.post('/api/chat', (req, res) => {
  const message = (req.body && req.body.message) || '';
  if (!message.trim()) return res.status(400).json({ error: 'Send { "message": "..." }' });
  const answer = answerQuery(message, { products, orders, policies });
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
app.post('/api/checkout', requireAuth, (req, res) => {
  const items = Array.isArray(req.body && req.body.items) ? req.body.items : [];
  if (!items.length) return res.status(400).json({ error: 'Your cart is empty.' });
  const total = items.reduce((sum, it) => sum + (Number(it.price) || 0) * (Number(it.qty) || 1), 0);
  const orderId = 'ORD' + (1006 + Math.floor(Math.random() * 900));
  res.json({ ok: true, orderId, total, items: items.length, message: `Order ${orderId} placed. Thank you, ${req.user.name}! (Demo checkout — no payment was taken.)` });
});

// Twilio voice webhooks — no credentials needed to run; Twilio calls these URLs.
app.use('/', twilioVoice);

app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'widget', 'demo-store.html')));

app.listen(PORT, () => {
  console.log(`Shoe Store Support AI Agent running at http://localhost:${PORT}`);
  console.log(`Catalog: ${products.length} shoes | Orders: ${orders.length} | Try: POST /api/chat {"message":"recommend shoes for running"}`);
});
