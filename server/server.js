// server.js — Express server for the Shoe Store Support AI Agent.
//
// Run:  npm install && npm run dev        (then open http://localhost:3000)
// Endpoints:
//   GET  /                     -> demo shoe store (widget/demo-store.html)
//   GET  /api/health           -> status + which integrations are configured
//   GET  /api/products?...     -> active shoes (stock included)
//   GET  /api/products/:id
//   GET  /api/orders/:id       -> public tracking view (owner/employee: full)
//   GET  /api/orders           -> my order history (login)
//   POST /api/orders/:id/return-> request a return (owner, delivered orders)
//   GET/POST/PATCH/DELETE /api/addresses[/:id]  -> address book (login)
//   POST /api/coupons/validate -> check a coupon before checkout (login)
//   POST /api/chat { message } -> agent answer (rate limited)
//   POST /api/auth/signup|login|logout|send-otp|verify-otp, GET /api/auth/me
//   GET  /api/auth/google[/callback]
//   POST /api/checkout         -> place order (login, stock+coupon enforced)
//   Employee (role=employee only):
//     GET /api/employee/orders|orders/:id|stats
//     PATCH /api/employee/orders/:id/status | /return
//     GET/POST/PATCH/DELETE /api/employee/products[/:id]
//     GET/POST/PATCH/DELETE /api/employee/coupons[/:code]
//   POST /voice, /voice/respond -> Twilio voice webhooks
//
// Storage is JSON files under server/data/ until MongoDB is wired
// (MONGODB_URI later) — every write goes through saveJson() below.

try { require('dotenv').config(); } catch { /* dotenv not installed yet */ }

const express = require('express');
const cookieParser = require('cookie-parser');
const fs = require('fs');
const path = require('path');
const { answerQueryLive, loadJson } = require('./lib/agent');
const { isGeminiConfigured, geminiModel } = require('./lib/gemini');
const { securityHeaders, sameOriginOnly, rateLimit, cleanText } = require('./lib/security');
const notify = require('./lib/notify');
const twilioVoice = require('./routes/twilio-voice');
const authRouter = require('./routes/auth');
const { requireAuth, requireEmployee, loadUsers, saveUsers, employeeIsDemo } = require('./routes/auth');
const authGoogleRouter = require('./routes/auth-google');

const app = express();
const PORT = process.env.PORT || 3000;
app.set('trust proxy', true);
app.disable('x-powered-by');

app.use(securityHeaders);
app.use('/api', sameOriginOnly);
app.use(express.json({ limit: '100kb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));
app.use(cookieParser());
app.use(express.static(path.join(__dirname, '..', 'widget')));

const DATA = (f) => path.join(__dirname, 'data', f);
const products = loadJson('products.json');
const orders = loadJson('orders.json');
const policies = loadJson('policies.json');
let coupons = [];
try { coupons = JSON.parse(fs.readFileSync(DATA('coupons.json'), 'utf8')); } catch { coupons = []; }
function saveJson(file, data) {
  try { fs.writeFileSync(DATA(file), JSON.stringify(data, null, 2)); }
  catch (e) { console.warn(`[store] could not save ${file}:`, e.message); }
}
const saveOrders = () => saveJson('orders.json', orders);
const saveProducts = () => saveJson('products.json', products);
const saveCoupons = () => saveJson('coupons.json', coupons);
const findProduct = (id) => products.find((p) => p.id.toLowerCase() === String(id || '').toLowerCase());
const findOrder = (id) => orders.find((o) => o.id.toLowerCase() === String(id || '').toLowerCase());
const activeProducts = () => products.filter((p) => p.active !== false);

app.get('/api/health', (req, res) => res.json({
  ok: true, products: activeProducts().length, orders: orders.length,
  llm: isGeminiConfigured() ? 'gemini' : 'rule-based',
  geminiConfigured: isGeminiConfigured(),
  emailConfigured: notify.emailConfigured(),
  smsConfigured: notify.smsConfigured(),
  googleConfigured: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
  employeeDemoPassword: employeeIsDemo(),
  production: process.env.NODE_ENV === 'production',
  warnings: [
    ...(employeeIsDemo() ? ['Demo employee password in use — set EMPLOYEE_EMAIL + EMPLOYEE_PASSWORD.'] : []),
    ...(!process.env.JWT_SECRET ? ['JWT_SECRET not set — dev fallback in use.'] : []),
    ...(!notify.emailConfigured() ? ['SendGrid not configured — OTP/order emails are skipped (demo OTP only).'] : []),
  ],
}));

// ---- catalog (active only; employee API sees everything) ----
app.get('/api/products', (req, res) => {
  const { category, brand, gender, search, minPrice, maxPrice, size } = req.query;
  let out = activeProducts();
  if (category) out = out.filter((p) => p.category.toLowerCase() === String(category).toLowerCase());
  if (brand) out = out.filter((p) => p.brand.toLowerCase() === String(brand).toLowerCase());
  if (gender) out = out.filter((p) => p.gender.toLowerCase() === String(gender).toLowerCase());
  if (size) out = out.filter((p) => p.sizes.includes(size));
  if (minPrice) out = out.filter((p) => p.price >= Number(minPrice));
  if (maxPrice) out = out.filter((p) => p.price <= Number(maxPrice));
  if (search) {
    const q = cleanText(search, 100).toLowerCase();
    out = out.filter((p) => [p.name, p.brand, p.category, p.description, p.best_for, p.colour].join(' ').toLowerCase().includes(q));
  }
  res.json(out);
});
app.get('/api/products/:id', (req, res) => {
  const p = findProduct(req.params.id);
  if (!p || p.active === false) return res.status(404).json({ error: 'Shoe not found.' });
  res.json(p);
});
app.get('/api/policies', (req, res) => res.json(policies));

// ---- chat ----
app.post('/api/chat',
  rateLimit({ windowMs: 60 * 1000, max: 30, key: () => 'chat' }),
  async (req, res) => {
    const message = cleanText(req.body && req.body.message, 1000);
    if (!message) return res.status(400).json({ error: 'Send { "message": "..." }' });
    const answer = await answerQueryLive(message, { products: activeProducts(), orders, policies });
    if (answer.products) {
      answer.productDetails = answer.products.map((id) => findProduct(id)).filter(Boolean);
    }
    res.json(answer);
  });

// ---- auth ----
app.use('/api/auth', authRouter);
app.use('/api/auth', authGoogleRouter);

// ---- coupons ----
function couponDiscount(coupon, subtotal) {
  if (!coupon || coupon.active === false) return { error: 'This coupon is not active.' };
  if (coupon.expiresOn && new Date().toISOString().slice(0, 10) > coupon.expiresOn) {
    return { error: 'This coupon has expired.' };
  }
  if (coupon.usageLimit != null && (coupon.usedCount || 0) >= coupon.usageLimit) {
    return { error: 'This coupon has reached its usage limit.' };
  }
  if (coupon.minOrder && subtotal < coupon.minOrder) {
    return { error: `This coupon needs a minimum order of ₹${coupon.minOrder}.` };
  }
  let discount = coupon.type === 'percent'
    ? Math.round(subtotal * Number(coupon.value) / 100)
    : Number(coupon.value);
  if (coupon.maxDiscount) discount = Math.min(discount, coupon.maxDiscount);
  discount = Math.min(discount, subtotal);
  return { discount };
}
const findCoupon = (code) => coupons.find((c) => c.code.toUpperCase() === String(code || '').trim().toUpperCase());
app.post('/api/coupons/validate', requireAuth,
  rateLimit({ windowMs: 60 * 1000, max: 20, key: (r) => 'coupon:' + r.user.id }),
  (req, res) => {
    const subtotal = Math.max(0, Number(req.body && req.body.subtotal) || 0);
    const coupon = findCoupon(req.body && req.body.code);
    if (!coupon) return res.status(404).json({ error: 'Coupon not found.' });
    const r = couponDiscount(coupon, subtotal);
    if (r.error) return res.status(400).json({ error: r.error });
    res.json({ ok: true, code: coupon.code, discount: r.discount });
  });

// ---- address book ----
function validAddress(a) {
  return a && cleanText(a.name, 80) && /^[6-9]\d{9}$/.test(String(a.phone || '').trim())
    && cleanText(a.address, 300) && cleanText(a.city, 80) && /^\d{6}$/.test(String(a.pin || '').trim());
}
function sanitizeAddress(a, id) {
  return {
    id: id || 'A' + Date.now().toString(36).toUpperCase(),
    label: cleanText(a.label, 30) || 'Home',
    name: cleanText(a.name, 80), phone: String(a.phone).trim(),
    address: cleanText(a.address, 300), city: cleanText(a.city, 80),
    pin: String(a.pin).trim(), isDefault: !!a.isDefault,
  };
}
function myRecord(req) { return loadUsers().find((u) => u.id === req.user.id); }
app.get('/api/addresses', requireAuth, (req, res) => {
  const u = myRecord(req);
  res.json({ addresses: (u && u.addresses) || [] });
});
app.post('/api/addresses', requireAuth, (req, res) => {
  if (!validAddress(req.body)) return res.status(400).json({ error: 'Send name, 10-digit phone, address, city and 6-digit PIN.' });
  const users = loadUsers();
  const u = users.find((x) => x.id === req.user.id);
  u.addresses = u.addresses || [];
  const addr = sanitizeAddress(req.body);
  if (addr.isDefault || !u.addresses.length) {
    u.addresses.forEach((a) => { a.isDefault = false; });
    addr.isDefault = true;
  }
  u.addresses.push(addr);
  saveUsers(users);
  res.status(201).json({ ok: true, address: addr, addresses: u.addresses });
});
app.patch('/api/addresses/:id', requireAuth, (req, res) => {
  const users = loadUsers();
  const u = users.find((x) => x.id === req.user.id);
  const idx = (u.addresses || []).findIndex((a) => a.id === req.params.id);
  if (idx === -1) return res.status(404).json({ error: 'Address not found.' });
  const merged = { ...u.addresses[idx], ...(req.body || {}) };
  if (!validAddress(merged)) return res.status(400).json({ error: 'Send name, 10-digit phone, address, city and 6-digit PIN.' });
  u.addresses[idx] = sanitizeAddress(merged, req.params.id);
  if (u.addresses[idx].isDefault) u.addresses.forEach((a, i) => { if (i !== idx) a.isDefault = false; });
  saveUsers(users);
  res.json({ ok: true, address: u.addresses[idx], addresses: u.addresses });
});
app.delete('/api/addresses/:id', requireAuth, (req, res) => {
  const users = loadUsers();
  const u = users.find((x) => x.id === req.user.id);
  const before = (u.addresses || []).length;
  u.addresses = (u.addresses || []).filter((a) => a.id !== req.params.id);
  if (u.addresses.length === before) return res.status(404).json({ error: 'Address not found.' });
  if (u.addresses.length && !u.addresses.some((a) => a.isDefault)) u.addresses[0].isDefault = true;
  saveUsers(users);
  res.json({ ok: true, addresses: u.addresses });
});

// ---- checkout: server-authoritative prices, stock, coupon ----
// Client-sent prices are IGNORED. Stock is validated for the whole cart
// before anything is decremented, so a failed checkout changes nothing.
app.post('/api/checkout', requireAuth,
  rateLimit({ windowMs: 10 * 60 * 1000, max: 10, key: (r) => 'checkout:' + r.user.id }),
  async (req, res) => {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items : [];
    if (!items.length || items.length > 20) return res.status(400).json({ error: 'Your cart is empty.' });

    // Delivery details: saved address or inline fields.
    let delivery = null;
    if (body.addressId) {
      const u = myRecord(req);
      delivery = ((u && u.addresses) || []).find((a) => a.id === body.addressId);
      if (!delivery) return res.status(400).json({ error: 'Saved address not found.' });
    } else {
      delivery = { name: body.name, phone: body.phone, address: body.address, city: body.city, pin: body.pin };
      if (!validAddress(delivery)) {
        return res.status(400).json({ error: 'Send name, 10-digit phone, address, city and 6-digit PIN.' });
      }
      delivery = sanitizeAddress(delivery);
      if (body.saveAddress) {
        const users = loadUsers();
        const u = users.find((x) => x.id === req.user.id);
        u.addresses = u.addresses || [];
        if (!u.addresses.length) delivery.isDefault = true;
        u.addresses.push(delivery);
        saveUsers(users);
      }
    }
    const payment = ['UPI', 'Card', 'COD'].includes(body.payment) ? body.payment : 'COD';

    // Validate + price every line from the catalog.
    const wanted = new Map(); // productId -> total qty
    const lineItems = [];
    for (const it of items) {
      const p = findProduct(it.id);
      const qty = Math.floor(Number(it.qty) || 0);
      if (!p || p.active === false) return res.status(400).json({ error: `Product ${cleanText(it.id, 20)} is not available.` });
      if (qty < 1 || qty > 10) return res.status(400).json({ error: 'Quantity must be between 1 and 10 per item.' });
      if (it.size && !p.sizes.includes(it.size)) return res.status(400).json({ error: `Size ${cleanText(it.size, 10)} is not available for ${p.name}.` });
      wanted.set(p.id, (wanted.get(p.id) || 0) + qty);
      lineItems.push({ id: p.id, name: p.name, size: it.size || '', qty, price: p.price });
    }
    for (const [id, qty] of wanted) {
      const p = findProduct(id);
      if ((p.stock || 0) < qty) {
        return res.status(409).json({ error: p.stock > 0
          ? `Only ${p.stock} left of ${p.name} — reduce the quantity.`
          : `${p.name} is out of stock.` });
      }
    }
    const subtotal = lineItems.reduce((s, li) => s + li.price * li.qty, 0);
    let discount = 0; let couponCode = '';
    if (body.couponCode) {
      const coupon = findCoupon(body.couponCode);
      if (!coupon) return res.status(400).json({ error: 'Coupon not found.' });
      const r = couponDiscount(coupon, subtotal);
      if (r.error) return res.status(400).json({ error: r.error });
      discount = r.discount; couponCode = coupon.code;
    }
    const deliveryFee = subtotal - discount >= 499 ? 0 : 49;
    const total = subtotal - discount + deliveryFee;

    // Commit: decrement stock, count coupon, persist order.
    for (const [id, qty] of wanted) findProduct(id).stock -= qty;
    saveProducts();
    if (couponCode) { findCoupon(couponCode).usedCount = (findCoupon(couponCode).usedCount || 0) + 1; saveCoupons(); }
    const numeric = orders.map((o) => parseInt(String(o.id).replace(/\D/g, ''), 10) || 1000);
    const orderId = 'ORD' + (Math.max(1005, ...numeric) + 1);
    const order = {
      id: orderId, userId: req.user.id,
      customer: delivery.name, customerEmail: req.user.email,
      phone: delivery.phone, address: delivery.address, city: delivery.city, pin: delivery.pin,
      payment,
      items: lineItems.map((li) => li.id),
      itemNames: lineItems.map((li) => `${li.name}${li.size ? ' (' + li.size + ')' : ''} x${li.qty}`),
      lineItems, subtotal, discount, couponCode, deliveryFee, total,
      placedOn: new Date().toISOString().slice(0, 10),
      placedAt: new Date().toISOString(),
      status: 'Placed', tracking: 'Order placed — we will pack it soon.',
      notifications: [],
    };
    orders.push(order);
    saveOrders();
    await notify.notifyOrderEvent(order, 'placed'); // never throws
    saveOrders();
    res.json({
      ok: true, orderId, subtotal, discount, couponCode, deliveryFee, total,
      items: lineItems.length,
      message: `Order ${orderId} placed. Thank you, ${req.user.name}! (Demo checkout — no payment was taken.)`,
    });
  });

// ---- customer orders: history, tracking, returns ----
function orderView(o, full) {
  const lineItems = Array.isArray(o.lineItems) && o.lineItems.length ? o.lineItems
    : (o.items || []).map((id, i) => {
        const p = findProduct(id);
        return { id, name: (o.itemNames || [])[i] || (p ? p.name : id), size: '', qty: 1, price: p ? p.price : 0 };
      });
  const base = {
    id: o.id, placedOn: o.placedOn, placedAt: o.placedAt || null,
    items: lineItems, itemNames: o.itemNames || [],
    subtotal: o.subtotal != null ? o.subtotal : null,
    discount: o.discount || 0, couponCode: o.couponCode || '',
    deliveryFee: o.deliveryFee != null ? o.deliveryFee : null,
    total: o.total, status: o.status, tracking: o.tracking || '',
    payment: o.payment || '',
    returnRequest: o.returnRequest || null,
    refundStatus: o.refundStatus || null,
  };
  if (!full) return base;
  return {
    ...base, customer: o.customer || '', customerEmail: o.customerEmail || '',
    phone: o.phone || '', address: o.address || '', city: o.city || '', pin: o.pin || '',
    notifications: o.notifications || [],
  };
}
function optionalUser(req) {
  // Attach req.user if a valid session exists, without rejecting guests
  // (public tracking by order ID stays available like a real store).
  return new Promise((resolve) => {
    requireAuth(req, { status: () => ({ json: () => resolve(null) }) }, () => resolve(req.user));
  });
}
app.get('/api/orders', requireAuth, (req, res) => {
  const mine = orders
    .filter((o) => o.userId === req.user.id || (o.customerEmail && o.customerEmail === req.user.email))
    .sort((a, b) => String(b.placedAt || b.placedOn).localeCompare(String(a.placedAt || a.placedOn)));
  res.json({ orders: mine.map((o) => orderView(o, true)) });
});
app.get('/api/orders/:id', async (req, res) => {
  const o = findOrder(req.params.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  const user = await optionalUser(req);
  const full = user && (user.role === 'employee' || o.userId === user.id
    || (o.customerEmail && o.customerEmail === user.email));
  res.json(orderView(o, !!full));
});
const RETURN_WINDOW_DAYS = 7;
app.post('/api/orders/:id/return', requireAuth,
  rateLimit({ windowMs: 60 * 60 * 1000, max: 5, key: (r) => 'return:' + r.user.id }),
  async (req, res) => {
    const o = findOrder(req.params.id);
    if (!o || !(o.userId === req.user.id || (o.customerEmail && o.customerEmail === req.user.email))) {
      return res.status(404).json({ error: 'Order not found.' });
    }
    if (o.status !== 'Delivered') return res.status(409).json({ error: 'Returns can be requested after delivery.' });
    if (o.returnRequest && ['Requested', 'Approved'].includes(o.returnRequest.status)) {
      return res.status(409).json({ error: 'A return is already in progress for this order.' });
    }
    const delivered = new Date(o.deliveredOn || o.placedOn);
    if ((Date.now() - delivered.getTime()) / 86400000 > RETURN_WINDOW_DAYS + 1) {
      return res.status(409).json({ error: `Return window (${RETURN_WINDOW_DAYS} days after delivery) has closed for this order.` });
    }
    const reason = cleanText(req.body && req.body.reason, 300);
    if (!reason) return res.status(400).json({ error: 'Please give a return reason.' });
    o.returnRequest = { status: 'Requested', reason, requestedAt: new Date().toISOString() };
    o.refundStatus = 'Pending';
    saveOrders();
    await notify.notifyOrderEvent(o, 'returnRequested');
    saveOrders();
    res.json({ ok: true, order: orderView(o, true) });
  });

// ---- employee: orders ----
const ORDER_FLOW = ['Placed', 'Packed', 'Shipped', 'Delivered'];
const STATUS_TRACKING = {
  Placed: 'Order placed — we will pack it soon.',
  Packed: 'Packed — will ship today.',
  Shipped: 'Shipped — in transit to you.',
  Delivered: 'Delivered. Thank you for shopping with SoleKart!',
  Cancelled: 'Order cancelled. Any payment will be refunded.',
};
function restock(order) {
  if (order.restocked) return;
  const lines = Array.isArray(order.lineItems) && order.lineItems.length
    ? order.lineItems : (order.items || []).map((id) => ({ id, qty: 1 }));
  for (const li of lines) {
    const p = findProduct(li.id);
    if (p) p.stock = (p.stock || 0) + (Number(li.qty) || 1);
  }
  order.restocked = true;
  saveProducts();
}
app.get('/api/employee/orders', requireEmployee, (req, res) => {
  const sorted = [...orders].sort((a, b) =>
    String(b.placedAt || b.placedOn).localeCompare(String(a.placedAt || a.placedOn)));
  res.json({ orders: sorted.map((o) => orderView(o, true)) });
});
app.get('/api/employee/orders/:id', requireEmployee, (req, res) => {
  const o = findOrder(req.params.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  res.json({ order: orderView(o, true) });
});
app.patch('/api/employee/orders/:id/status', requireEmployee, async (req, res) => {
  const o = findOrder(req.params.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  const next = (req.body && req.body.status) || '';
  if (![...ORDER_FLOW, 'Cancelled'].includes(next)) {
    return res.status(400).json({ error: `Status must be one of: ${[...ORDER_FLOW, 'Cancelled'].join(', ')}.` });
  }
  const cur = o.status;
  const allowed = next === 'Cancelled'
    ? ['Placed', 'Packed', 'Shipped'].includes(cur)
    : (ORDER_FLOW.indexOf(next) === ORDER_FLOW.indexOf(cur) + 1)
      || (cur === 'Out for delivery' && next === 'Delivered');
  if (!allowed) {
    return res.status(409).json({ error: `Cannot move order from "${cur}" to "${next}". Flow: Placed -> Packed -> Shipped -> Delivered (or Cancelled before delivery).` });
  }
  o.status = next;
  o.tracking = STATUS_TRACKING[next];
  if (next === 'Delivered') o.deliveredOn = new Date().toISOString().slice(0, 10);
  if (next === 'Cancelled') { restock(o); o.refundStatus = o.payment === 'COD' ? 'Not applicable (COD)' : 'Pending'; }
  saveOrders();
  await notify.notifyOrderEvent(o, 'status');
  saveOrders();
  res.json({ ok: true, order: orderView(o, true) });
});
app.patch('/api/employee/orders/:id/return', requireEmployee, async (req, res) => {
  const o = findOrder(req.params.id);
  if (!o) return res.status(404).json({ error: 'Order not found.' });
  if (!o.returnRequest) return res.status(409).json({ error: 'No return requested for this order.' });
  const action = (req.body && req.body.action) || '';
  const cur = o.returnRequest.status;
  if (action === 'approve' && cur === 'Requested') {
    o.returnRequest.status = 'Approved';
    o.returnRequest.decidedAt = new Date().toISOString();
    o.refundStatus = 'Approved';
    o.tracking = 'Return approved — pickup will be arranged. Refund after inspection.';
    restock(o);
  } else if (action === 'reject' && cur === 'Requested') {
    o.returnRequest.status = 'Rejected';
    o.returnRequest.decidedAt = new Date().toISOString();
    o.refundStatus = 'Rejected';
  } else if (action === 'refunded' && cur === 'Approved') {
    // No payment gateway yet: employee marks the manual refund done.
    o.refundStatus = 'Refunded';
    o.tracking = 'Refund processed to the original payment method.';
  } else {
    return res.status(409).json({ error: `Cannot "${cleanText(action, 20)}" a return in state "${cur}".` });
  }
  saveOrders();
  await notify.notifyOrderEvent(o, 'returnDecided');
  saveOrders();
  res.json({ ok: true, order: orderView(o, true) });
});
app.get('/api/employee/stats', requireEmployee, (req, res) => {
  const byStatus = {};
  let revenue = 0;
  const today = new Date().toISOString().slice(0, 10);
  let todaysOrders = 0;
  for (const o of orders) {
    byStatus[o.status] = (byStatus[o.status] || 0) + 1;
    if (o.status !== 'Cancelled') revenue += Number(o.total) || 0;
    if (o.placedOn === today) todaysOrders += 1;
  }
  const lowStock = products.filter((p) => p.active !== false && (p.stock || 0) <= 5).length;
  const pendingReturns = orders.filter((o) => o.returnRequest && o.returnRequest.status === 'Requested').length;
  res.json({ totalOrders: orders.length, revenue, byStatus, todaysOrders, lowStock, pendingReturns });
});

// ---- employee: product management ----
app.get('/api/employee/products', requireEmployee, (req, res) => res.json({ products }));
app.post('/api/employee/products', requireEmployee, (req, res) => {
  const b = req.body || {};
  const name = cleanText(b.name, 100);
  const price = Math.round(Number(b.price));
  if (!name || !price || price < 1) return res.status(400).json({ error: 'Send a product name and a valid price.' });
  const numeric = products.map((p) => parseInt(String(p.id).replace(/\D/g, ''), 10) || 0);
  const product = {
    id: 'S' + String(Math.max(60, ...numeric) + 1).padStart(3, '0'),
    name, brand: cleanText(b.brand, 50) || 'SoleKart',
    category: ['Running', 'Sneakers', 'Formal', 'Sports', 'Sandals', 'Boots'].includes(b.category) ? b.category : 'Sneakers',
    gender: ['Men', 'Women', 'Unisex'].includes(b.gender) ? b.gender : 'Unisex',
    colour: cleanText(b.colour, 50) || 'Black',
    price, mrp: Math.max(price, Math.round(Number(b.mrp)) || price),
    rating: 4.0, reviews: 0,
    sizes: ['UK 6', 'UK 7', 'UK 8', 'UK 9', 'UK 10', 'UK 11'],
    material: cleanText(b.material, 80) || 'Mesh', sole: 'Rubber',
    best_for: cleanText(b.best_for, 50) || 'daily wear',
    description: cleanText(b.description, 500) || name,
    stock: Math.max(0, Math.floor(Number(b.stock) || 0)),
    active: true, deliveryDays: 3, returnDays: 7,
    image_url: cleanText(b.image_url, 500) || 'https://images.unsplash.com/photo-1542291026-7eec264c27ff?q=80&w=800&auto=format&fit=crop',
    specs: { fit: 'True to size', sole: 'Rubber', best_for: cleanText(b.best_for, 50) || 'daily wear', material: cleanText(b.material, 80) || 'Mesh' },
  };
  products.push(product);
  saveProducts();
  res.status(201).json({ ok: true, product });
});
app.patch('/api/employee/products/:id', requireEmployee, (req, res) => {
  const p = findProduct(req.params.id);
  if (!p) return res.status(404).json({ error: 'Product not found.' });
  const b = req.body || {};
  if (b.price != null) {
    const price = Math.round(Number(b.price));
    if (!price || price < 1) return res.status(400).json({ error: 'Price must be a positive number.' });
    p.price = price;
  }
  if (b.mrp != null) p.mrp = Math.max(p.price, Math.round(Number(b.mrp)) || p.price);
  if (b.stock != null) {
    const stock = Math.floor(Number(b.stock));
    if (Number.isNaN(stock) || stock < 0 || stock > 100000) return res.status(400).json({ error: 'Stock must be 0 or more.' });
    p.stock = stock;
  }
  if (b.active != null) p.active = !!b.active;
  if (b.name != null && cleanText(b.name, 100)) p.name = cleanText(b.name, 100);
  saveProducts();
  res.json({ ok: true, product: p });
});
app.delete('/api/employee/products/:id', requireEmployee, (req, res) => {
  const p = findProduct(req.params.id);
  if (!p) return res.status(404).json({ error: 'Product not found.' });
  p.active = false; // deactivate, never hard-delete (old orders reference it)
  saveProducts();
  res.json({ ok: true, product: p });
});

// ---- employee: coupons ----
app.get('/api/employee/coupons', requireEmployee, (req, res) => res.json({ coupons }));
app.post('/api/employee/coupons', requireEmployee, (req, res) => {
  const b = req.body || {};
  const code = cleanText(b.code, 30).toUpperCase().replace(/\s+/g, '');
  const type = b.type === 'flat' ? 'flat' : 'percent';
  const value = Number(b.value);
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return res.status(400).json({ error: 'Coupon code must be 3-30 letters/numbers.' });
  if (!value || value < 1 || (type === 'percent' && value > 90)) return res.status(400).json({ error: 'Coupon value is invalid.' });
  if (findCoupon(code)) return res.status(409).json({ error: 'A coupon with this code already exists.' });
  const coupon = {
    code, type, value,
    minOrder: Math.max(0, Number(b.minOrder) || 0),
    maxDiscount: b.maxDiscount ? Math.max(0, Number(b.maxDiscount)) : null,
    expiresOn: /^\d{4}-\d{2}-\d{2}$/.test(b.expiresOn || '') ? b.expiresOn : null,
    usageLimit: b.usageLimit ? Math.max(1, Math.floor(Number(b.usageLimit))) : null,
    usedCount: 0, active: true, createdAt: new Date().toISOString(),
  };
  coupons.push(coupon);
  saveCoupons();
  res.status(201).json({ ok: true, coupon });
});
app.patch('/api/employee/coupons/:code', requireEmployee, (req, res) => {
  const c = findCoupon(req.params.code);
  if (!c) return res.status(404).json({ error: 'Coupon not found.' });
  if ((req.body || {}).active != null) c.active = !!req.body.active;
  saveCoupons();
  res.json({ ok: true, coupon: c });
});
app.delete('/api/employee/coupons/:code', requireEmployee, (req, res) => {
  const c = findCoupon(req.params.code);
  if (!c) return res.status(404).json({ error: 'Coupon not found.' });
  c.active = false;
  saveCoupons();
  res.json({ ok: true, coupon: c });
});

// Twilio voice webhooks — no credentials needed to run; Twilio calls these URLs.
app.use('/', twilioVoice);

app.get('/', (req, res) => res.sendFile(path.join(__dirname, '..', 'widget', 'demo-store.html')));

// JSON errors (body too large, malformed JSON) instead of HTML stack pages.
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err && err.type === 'entity.too.large') return res.status(413).json({ error: 'Request too large.' });
  if (err && err instanceof SyntaxError) return res.status(400).json({ error: 'Invalid JSON.' });
  console.error('[server]', err && err.message);
  return res.status(500).json({ error: 'Something went wrong. Please try again.' });
});

if (require.main === module) {
  app.listen(PORT, () => {
    console.log(`Shoe Store Support AI Agent running at http://localhost:${PORT}`);
    console.log(`Catalog: ${activeProducts().length} shoes | Orders: ${orders.length}`);
    console.log(isGeminiConfigured()
      ? `Agent brain: Gemini (${geminiModel()}) — replies are rule-grounded rewrites.`
      : 'Agent brain: rule-based (no GEMINI_API_KEY — set it in .env to enable Gemini rewrites).');
    console.log(`Email (SendGrid): ${notify.emailConfigured() ? 'configured' : 'NOT configured — OTP/order emails skipped'}`);
    console.log(`SMS (Twilio): ${notify.smsConfigured() ? 'configured' : 'NOT configured — order SMS skipped'}`);
    if (employeeIsDemo()) console.warn('[server] WARNING: demo employee password in use — set EMPLOYEE_EMAIL + EMPLOYEE_PASSWORD.');
  });
}
module.exports = app;
