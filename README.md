# Support AI Agent for E-commerce (MVP) — demoed on a shoe store

**The product is the AGENT. The shoe store is only the demo vehicle** —
a real storefront (60 shoes) that exists so you can watch the agent work:
ask it anything about the shoes, in your language, by chat or by voice call.

Built by Chetan Sawale — Node.js + Express backend, vanilla-JS storefront,
no paid service needed to run the demo.

## What the agent can do

The agent lives behind one endpoint — `POST /api/chat { message }` — and
behind the Twilio voice webhooks, so chat and phone calls get the same brain
(`server/lib/agent.js`). It answers **only** from the shoe catalog, orders
and policies — it never invents a price, size or delivery date. When it
doesn't know, it says so and escalates to a human instead of guessing.

| Capability | Example question | What you get back |
|---|---|---|
| Explain any of the 60 shoes | "Tell me about the Nike Air Zoom Runner" | Price, MRP, rating, material, sole, sizes UK 6–11, stock, delivery days, return window |
| Compare two shoes | "compare Nike Air Zoom Runner and Adidas Ultraboost Flow" | Side-by-side cards + which is cheaper |
| Recommend by use | "best shoes for gym" / "recommend shoes for trekking" | Top 3 by rating for that use |
| Recommend by budget | "recommend shoes for running under 5000" | Top 3 under ₹5,000; if nothing fits, it says so and shows the cheapest instead |
| Size / fit help | "what size should I take for running shoes UK 9? I have wide feet" | True-to-size guide + wide-feet advice + the shoe's fit note |
| Order tracking | "track my order ORD1002" | Status, items, total, tracking line, expected delivery |
| Returns / refunds | "what is the return policy for shoes?" / "how do I get a refund?" | 7-day unworn return, free size exchange, refund timelines |
| Delivery / payment | "how long does delivery take to Mumbai?" | Free delivery above ₹499, 2–4 days; UPI / card / COD / EMI |
| Multilingual | "मुझे running के लिए जूते बताओ" (Hindi), "मला office साठी formal shoes सुचवा" (Marathi) | Detects the language and replies in it — en, hi, mr, ta, bn, te, es |
| Human escalation | "talk to a human" — or any question it can't answer | "Connecting you to a human…" + full chat shared, so nothing is repeated |
| Voice calls (Twilio) | Call the Twilio number and say "recommend shoes for running" | Same answers, spoken back — see "Twilio setup" below |

Full tested examples with real replies: [TEST_LOG.md](TEST_LOG.md) (Part 1).

## The demo store (secondary — just enough to show the agent)

- 60 shoes — running, sneakers, formal, sports, sandals, boots — with
  photos, filters (category / brand / price / size / gender), search,
  product detail modal, cart, mock checkout, order tracking (`ORD1001`–`ORD1005`).
- Floating "Help" button on every page opens the agent widget
  (`widget/widget.js` + `widget.css` — paste 2 lines on any site to embed it).
- Auth — sign up / log in with email + password (bcrypt hashes), OTP login
  by email, and "Continue with Google". Checkout requires login. Sessions
  are JWTs in an httpOnly cookie (plus a Bearer token for the API).

## How to run

```bash
cd support-ai-agent
npm install
npm run dev        # or: npm start
# open http://localhost:3000
```

No API key is needed — the chat agent is rule-based and works offline.
Demo login: **demo@shoestore.in / Demo1234**.

Try the chat:
- "recommend shoes for running"
- "what size should I take for Nike running shoes UK 9?"
- "compare Nike Air Zoom Runner and Adidas Ultraboost Flow"
- "track my order ORD1002"
- "what is the return policy for shoes?"

## Architecture (text diagram)

```
Browser (demo-store.html + widget.js)
   │  GET  /api/products?category=Running&brand=Nike...
   │  POST /api/chat { message }        POST /api/checkout (login required)
   │  POST /api/auth/signup|login|send-otp|verify-otp, GET /api/auth/me
   ▼
Express server (server/server.js)
   ├─ lib/agent.js        intent + language detection, grounded answers
   ├─ routes/auth.js      email/password + OTP (bcrypt + JWT)
   ├─ routes/auth-google.js  Google OAuth2 (plain, no Passport)
   ├─ routes/twilio-voice.js TwiML voice webhooks
   └─ data/*.json         products (60 shoes), orders, policies, users
Phone ── Twilio ──► POST /voice, /voice/respond (same agent as chat)
```

## Project map

| File | What it is |
|---|---|
| `server/server.js` | Express app, all API routes, static store |
| `server/lib/agent.js` | Intent + language detection, grounded replies |
| `server/data/products.json` | 60 shoes with Unsplash photos, prices, sizes UK 6–11, ratings |
| `server/data/orders.json` | 5 sample orders (ORD1001–ORD1005) |
| `server/data/policies.json` | Returns, refunds, shipping, payment, size guide |
| `server/data/users.json` | Demo user store (bcrypt hashes only, never plain text) |
| `server/routes/auth.js` | Signup / login / logout / OTP / me |
| `server/routes/auth-google.js` | Google OAuth2 start + callback |
| `server/routes/twilio-voice.js` | Twilio voice webhooks |
| `widget/demo-store.html` | The shoe store + login modal + cart + tracking |
| `widget/widget.js` + `widget.css` | Embeddable chat widget (paste 2 lines on any site) |
| `.env.example` | Every env var, all empty — copy to `.env` |

## Auth setup

### 1. Environment variables

```bash
cp .env.example .env
```

| Variable | What it is | Required? |
|---|---|---|
| `JWT_SECRET` | Long random string for signing login sessions. Generate: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` | Yes for real use (dev fallback warns loudly) |
| `DEMO_MODE` | `true` = OTP is returned in the API response + server log (see below) | Demo only |
| `GOOGLE_CLIENT_ID` / `GOOGLE_CLIENT_SECRET` | Google OAuth client (see below) | Only for Google sign-in |
| `GOOGLE_REDIRECT_URI` | `http://localhost:3000/api/auth/google/callback` | Only for Google sign-in |
| `SENDGRID_API_KEY` + `EMAIL_FROM` | SendGrid key + verified sender — OTP + order/status/return emails | For real email |
| `EMPLOYEE_EMAIL` / `EMPLOYEE_PASSWORD` | Real employee login (replaces public demo password) + order alert inbox | Yes in production |
| `NODE_ENV=production` | Secure cookies, HSTS, demo OTP off, server refuses to start without `JWT_SECRET` | Yes in production |
| `GEMINI_API_KEY` | Optional — future LLM upgrade for the agent | No |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN` / `TWILIO_PHONE_NUMBER` | Twilio voice | Only for real calls |

**Never commit `.env`. Never paste a key in chat or in code.**

### 2. Demo OTP note — read this

OTP login works without any email service while `DEMO_MODE=true`:

1. In the store, open Log in → OTP login → enter your email → Send OTP.
2. The 6-digit OTP is **shown on screen** and printed in the server console.
3. Enter it → you are logged in and your email is marked verified.

This is demo-only on purpose. When `SENDGRID_API_KEY` + `EMAIL_FROM` are
set, the OTP is emailed via SendGrid (`server/lib/notify.js`) and never
returned in the response. In production without SendGrid, send-otp
returns a clear 503 instead of pretending. OTPs expire after 10 minutes,
one request per 30 seconds, max 5 wrong attempts, rate-limited.

### 3. Google Sign-In setup

1. Google Cloud Console → create a project → APIs & Services → Credentials
   → Create Credentials → OAuth client ID → Web application.
2. Authorised redirect URI: `http://localhost:3000/api/auth/google/callback`
   (add your live domain later).
3. Put the client ID + secret in `.env` and restart the server.
4. Click "Continue with Google" in the store.

If the keys are missing, the button does **not** crash: it redirects back
with a clear message — *"Google sign-in needs setup — see README"* — and
email login keeps working.

### 4. Twilio setup (voice calls)

1. Twilio Console → get a phone number (use your existing Twilio credits).
2. Expose the server publicly while testing (`ngrok http 3000`, or deploy on Render).
3. In Twilio, set the number's Voice webhook to `https://<your-url>/voice` (POST).
4. Set `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_PHONE_NUMBER` in `.env`.
5. Call the number and talk — e.g. "recommend shoes for running".

The voice route uses Twilio's own speech-to-text and text-to-speech, so no
extra voice API key is needed. If the agent escalates to a human, it dials
`HUMAN_SUPPORT_NUMBER` when that env var is set.

## LLM upgrade (later, optional)

`server/lib/agent.js` has a marked TODO: when `GEMINI_API_KEY` is set, pass
the matched shoes + policies to Gemini and let it rewrite the reply in
natural language. Keep the rule-based engine as the fallback and guardrail —
the model must only use the catalog context you give it, so it cannot invent
prices or stock.

## Pitch points (for companies)

- **The agent is the product:** it resolves product, size, compare, recommend,
  order and return questions in 7 languages, on chat and (via Twilio) on
  voice calls — tested end-to-end, see [TEST_LOG.md](TEST_LOG.md).
- **Grounded answers:** every reply comes from the catalog / orders / policies,
  with a human handoff when it doesn't know — no hallucinated prices.
- **Embeddable widget:** any store adds it with 2 lines of code; the same
  brain powers the voice calls, so chat and phone never disagree.
- Demo store proves it on 60 real shoes with filters, cart and checkout —
  not a mock-up screenshot.
- Auth included: email, OTP and Google sign-in, bcrypt passwords, JWT sessions.

## Tests

See [TEST_LOG.md](TEST_LOG.md) — chat (product / order / return), auth
(signup, login, OTP, Google-not-configured, checkout gate) run locally.

## Employee login + orders dashboard

Yes — customers can buy (bag → checkout → order ID → tracking), and staff
can see every order:

- Open **#/employee** (or the "Employee login" footer link).
- Demo employee account: `employee@solekart.in` / `Employee1234` — only
  until you set `EMPLOYEE_EMAIL` + `EMPLOYEE_PASSWORD` in the
  environment; on boot the employee record is created/updated with that
  password (bcrypt-hashed) and the demo password stops working. The
  customer demo account is unchanged: `demo@shoestore.in` / `Demo1234`.
- The dashboard shows total orders, revenue, orders today, orders waiting
  to pack, and every order newest-first with customer name/phone/address,
  items with size/qty/price, payment and total. Search and status filter
  included.
- Advance an order with **Mark Packed → Mark Shipped → Mark Delivered**
  (or Cancel before delivery). The customer's Track Order page shows the
  new status immediately.
- APIs (employee role only; logged out = 401, customer = 403):
  `GET /api/employee/orders`, `GET /api/employee/orders/:id`,
  `PATCH /api/employee/orders/:id/status`, `GET /api/employee/stats`.
  Invalid status values return 400, invalid transitions 409.


## Production must-haves (21 Dec 2026)

All env-gated with honest demo fallback — unset keys never fake success;
`/api/health` reports what is configured and warns about demo defaults.

1. **Real auth delivery** — OTP email via SendGrid
   (`SENDGRID_API_KEY` + verified `EMAIL_FROM`, e.g.
   chetansawale29@gmail.com); Google OAuth2 code flow complete
   (crypto state + expiry, verified-email check, session cookie);
   employee password from `EMPLOYEE_PASSWORD` env (see above).
   Live verification needs real keys; request shapes are mock-tested.
2. **Inventory** — per-product `stock` + `active`. Storefront shows
   In stock / Only X left / Out of stock and disables Add when out.
   Checkout is server-priced (client prices ignored), validates the
   whole cart, then decrements; cancel/approved return restocks.
   Employee **Products & stock** tab: search, edit price/stock,
   add product, activate/deactivate (deactivated = hidden from store).
3. **Notifications** — order placed / status change / return events
   email the customer, email the employee (`EMPLOYEE_EMAIL`), and SMS
   the customer via Twilio REST (+91 normalised). Every attempt is
   logged on the order (`sent` / `skipped` + reason / `failed`);
   notification failures never block checkout.
4. **Security** — CSP + nosniff + frame/referrer/permissions headers
   (microphone=self for the voice popup), HSTS in production, CORS
   locked to own origin (`ALLOWED_ORIGIN` for one extra), 100kb body
   limit, rate limits on login/signup/OTP/chat/checkout/coupons/
   returns (429 + Retry-After), generic auth errors with timing-safe
   bcrypt, httpOnly + SameSite cookies (Secure in production),
   input validation/sanitisation, public tracking strips PII.
5. **Returns, coupons, addresses, order history** — `#/orders` page:
   own orders only, track, buy again, request return (delivered,
   7-day window, reason). Employee approves/rejects (restock on
   approve) and marks refunded (manual until a payment gateway
   exists — refund status Pending/Approved/Refunded/Rejected).
   Coupons: employee creates percent/flat with min order, cap,
   expiry, usage limit; checkout validates server-side. Seeded demo
   coupon **WELCOME10** (10% off, min ₹999, max ₹1,000). Address book:
   CRUD + default, checkout picks a saved address or saves a new one.

Still not production: real payment gateway (UPI/Card are recorded, not
charged), MongoDB (JSON files until `MONGODB_URI` is wired), and the
container/deploy step (owner does that himself).
