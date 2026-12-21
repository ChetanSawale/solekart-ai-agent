# TEST_LOG — ShoeStore Support AI Agent

**Date:** 2026-12-09 (IST)
**How to reproduce:**
```bash
cd support-ai-agent
npm install
DEMO_MODE=true JWT_SECRET=test-secret-for-local-testing-only PORT=3000 node server/server.js
# in another terminal:
curl -s -X POST http://localhost:3000/api/chat -H 'Content-Type: application/json' \
  -d '{"message":"recommend shoes for running under 5000"}'
```
(JWT_SECRET above is a throwaway test value, passed only as an env var — it is
not in any file. Test users created during the auth run were deleted afterwards;
`server/data/users.json` is back to the single demo account.)

> **The agent is the product.** Part 1 (agent) is tested first and in depth.
> The store (Part 2) is only the demo vehicle — it just has to work.

---

## Part 1 — Agent tests (POST /api/chat) — 14/14 PASS

### A1. Explain a shoe — PASS
**Q:** `Tell me about the Nike Air Zoom Runner`
→ intent `product`, lang `en`, escalate `false`, products `S001, S008`
> • Air Zoom Runner (S001) — ₹7995 (MRP ₹10995) | ★ 4.6 (2314 reviews)
> Lightweight road-running shoe with responsive cushioning and breathable mesh. Built for daily runs and long distances.
> Brand: Nike | Running | Men | Colour: Black / Volt
> Material: Engineered mesh | Sole: EVA + rubber | Best for: running
> Sizes: UK 6, UK 7, UK 8, UK 9, UK 10, UK 11 | In stock (48 left) | Delivery in 2 days | 7-day return

### A2. Compare two shoes — PASS
**Q:** `compare Nike Air Zoom Runner and Adidas Ultraboost Flow`
→ intent `compare`, products `S002, S001`
> Here's a quick comparison of the two products:
> • Ultraboost Flow (S002) — ₹12999 (MRP ₹16999) | ★ 4.7 (1876 reviews) … Material: Primeknit textile | Sole: Boost foam | Best for: running
> • Air Zoom Runner (S001) — ₹7995 (MRP ₹10995) | ★ 4.6 (2314 reviews) … Material: Engineered mesh | Sole: EVA + rubber | Best for: running
> (plus a "Cheaper: …" line at the end)

### A3. Size / fit help — PASS
**Q:** `what size should I take for running shoes UK 9? I have wide feet`
→ intent `size`, products `S001`
> Size help: most of our shoes are true to size — order your usual UK size. Running shoes: go half a size up if you are between sizes. Formal leather shoes stretch slightly, so your usual size is fine.
> Wide feet: pick a roomy fit, or go one size up in running and sports shoes.
> • Air Zoom Runner (S001) — ₹7995 … Sizes: UK 6–11 | In stock (48 left) …

### A4. Recommend by use + budget — PASS
**Q:** `recommend shoes for running under 5000`
→ intent `recommend`, products `S010, S011, S009`
> Here are my top picks for you: (running under ₹5,000)
> • Ignite Speed (S010) — ₹4999 … Best for: running, gym
> • Gel Contend 8 (S011) — ₹4499 … Best for: running, walking
> • Run Falcon 3 (S009) — ₹3999 … (third pick)

### A5. Order tracking — PASS
**Q:** `track my order ORD1002`
→ intent `order`, orderId `ORD1002`
> Order ORD1002 — Out for delivery
> Items: Ultraboost Flow (UK 10)
> Total: ₹12999 | Placed: 2026-12-07
> Out for delivery — arriving today by 9 PM
> Expected delivery: 2026-12-10

### A6. Returns — PASS
**Q:** `what is the return policy for shoes?`
→ intent `return`
> Here's our return policy:
> You can return unworn shoes within 7 days of delivery for a full refund, as long as they are in the original box with tags attached. Try them indoors on a clean floor — if they have been worn outside, we cannot accept the return. … Pickup is free.
> (plus the free size-exchange paragraph)

### A7. Hindi — PASS
**Q:** `मुझे running के लिए जूते बताओ`
→ intent `product`, lang **`hi`**, products `S001, S002` — correctly detected Hindi and answered with running shoes.

### A8. Refund — PASS
**Q:** `how do I get a refund?` → intent `refund` — correct refund timeline (2 working days to start, 3–5 working days to UPI/cards).

### A9. Delivery — PASS
**Q:** `how long does delivery take to Mumbai?` → intent `delivery` — free above ₹499, 2–4 days, all-India.

### A10. Doesn't know → escalates, doesn't guess — PASS
**Q:** `do you sell purple unicorn shoes with wings?`
→ intent `product`, escalate **`true`**, products `[]`
> I'm sorry, I couldn't find that in our store information. Could you rephrase it, or say the product name / order ID? You can also type 'human' to talk to a person.

### A11. Human handoff — PASS
**Q:** `talk to a human` → intent `human`, escalate **`true`** — "Connecting you to a human support agent… I've shared your chat so far."

### A12. Marathi — PASS
**Q:** `मला office साठी formal shoes सुचवा`
→ intent `recommend`, lang **`mr`**, products `S025, S029, S060`
> तुमच्यासाठी माझे top picks: (office)
> • Oxford Classic Leather (S025) — ₹8999 … Best for: office
> • Loafer Slip-On (S029) — ₹6999 … Best for: office, daily wear …

### A13. Recommend by use (gym) — PASS
**Q:** `best shoes for gym` → intent `recommend`, products `S036, S035, S041` (Powerlift Trainer, Court Smash Pro, Gym Flex 2).

### A14. Budget too low — honest, not silent — PASS
**Q:** `best running shoes under 500`
→ intent `recommend`
> I couldn't find running shoes under ₹500 — the cheapest running shoes start at ₹2499. Here they are: [S012, S009, S011]

---

## Part 2 — Auth, store & voice (supporting checks)

| # | Test | Result |
|---|---|---|
| B1 | Signup `test@shoestore.in` / Test1234 | 201, user created, `emailVerified: false`, JWT issued |
| B2 | Duplicate signup, same email | 400 "already exists" |
| B3 | Login, wrong password | 401 "Wrong email or password" |
| B4 | Login, correct password | 200, JWT (188 chars) |
| B5a/b/c | `GET /api/auth/me` via cookie / via Bearer / with no auth | 200 / 200 / **401** |
| B6 | `POST /api/checkout` without login | **401** "Login required" |
| B7 | `POST /api/checkout` with login (2 items) | 200, order `ORD1588`, total ₹14,994 |
| B8 | `POST /api/auth/send-otp` (demo mode) | 200, OTP returned (`demoMode: true`) + logged to server console |
| B9 | Verify OTP, wrong code `000000` | 401 |
| B10 | Verify OTP, correct code | 200, new account `otp@shoestore.in`, `emailVerified: true`, JWT issued |
| B11 | Immediate OTP resend while one is live | **429** (30-second guard); after a successful verify a fresh OTP is allowed |
| B12 | Logout | 200, cookie cleared |
| B13 | `GET /api/auth/google` (no Google keys set) | **302 → `/?google_error=not-configured`** — no crash |
| B14 | `GET /api/products` | 60 shoes |
| B15 | `GET /api/products?category=Running` | 12 |
| B16 | `GET /api/products/S001` | Air Zoom Runner, Unsplash `image_url` present |
| B17 | `GET /api/orders/ORD9999` | 404 |
| B18 | `POST /voice` (Twilio webhook) | 200, TwiML `<Gather input="speech">` greeting |
| B19 | `POST /voice/respond` with `SpeechResult=recommend shoes for running` | 200, TwiML `<Say>` with the agent's running-shoe picks |
| B20 | `GET /api/products?category=Formal&maxPrice=5000` | 5 shoes, e.g. Derby Comfort Plus |
| B21 | `GET /api/policies` | keys: returns, refunds, shipping, payment, exchange, sizeGuide, warranty |

## Bugs found during testing — all fixed before finishing

1. **Generic word "shoes" matched random products.** "Purple unicorn shoes" returned formal shoes, because the word "shoes" appears in many descriptions. Fix: `shoe/shoes/footwear/pair` added to the stop-word list in `agent.js` — "running shoes" now matches on "running". A10 now correctly falls back + escalates.
2. **Marathi was detected as Hindi.** JS `\b` (word boundary) is ASCII-only and never matches around Devanagari, so the Marathi markers never fired. Fix: substring test instead of `\b…\b`, plus `साठी` as a Marathi marker. A12 now returns `lang: mr`.
3. **Default use "daily wear" broke budget search.** `.replace('daily','daily wear')` turned the default `'daily wear'` into `'daily wear wear'`, so "cheap shoes under 2000" found nothing. Fix: only map `'daily'` → `'daily wear'` (`useKey`). A4/A14 now work.
4. **"Wide feet" got no specific advice.** Size answers now add a wide-feet line when the query mentions it (A3).

## Known limitations (honest notes)

- **Product details are in English; the framing is translated.** In Hindi/Marathi replies the intro, stock label and size help are translated, but shoe names/descriptions come from the English catalog. Full translation needs the LLM upgrade (Gemini) — see README.
- **Rule-based, not LLM, yet.** The agent matches keywords + catalog data. It cannot handle very free-form phrasing ("something stylish for a wedding under 4k" works via `party`/`wedding` only if those words appear). Gemini upgrade is the next step.
- **OTP store is in-memory** (restarts clear pending OTPs) and **users live in JSON**, not MongoDB — fine for the demo, not for production.
- **Twilio voice was tested with curl, not a real phone call** — a real call needs Twilio credits + a public URL (ngrok/Render). See README "Twilio setup".
- **Google sign-in was tested only for the not-configured path** (302, no crash) — the full OAuth flow needs real Google keys.

---

## Part 3 — Interactivity re-test (10 Dec 2026, after the "real work" fixes)

Server: `DEMO_MODE=true JWT_SECRET=test-only-secret PORT=3103 node server/server.js`. Agent untouched — the 14/14 Part 1 checks were spot-re-checked (recommend / compare / size / order / return / refund / Hindi / human) and all returned the correct intents.

| Check | Result |
|---|---|
| `node --check` widget.js, server.js, auth.js, inline storefront script | PASS |
| Every `getElementById` / `querySelector('#…')` target in demo-store.html exists | PASS — none missing |
| Filters via API: Running 12, Nike search 6, UK 9 ≤ ₹5000: 27 | PASS |
| Checkout without login | 401 PASS |
| Checkout logged in (₹7,995) → deliveryFee 0, total 7,995 | PASS |
| **Track the new order ID** (`GET /api/orders/ORD1216`) | **200 `Placed`, items `Air Zoom Runner (UK 9) x1` — was 404 before the fix** |
| Checkout sub-₹499 basket → deliveryFee 49, total 149 | PASS |
| Google sign-in (no keys) | 302 `?google_error=not-configured` PASS |
| Voice webhook `POST /voice` | 200 TwiML `<Gather input="speech">` PASS |
| Signup → 201, unverified; send-OTP → 200; resend <30 s → 429; wrong OTP → 401; correct OTP → 200, `/me` verified | PASS |
| `GET /` contains checkout-modal, wishlist-modal, filters-btn, co-place-btn, pm-size-warn; widget.js/css 200 | PASS |
| Server log | No errors |
| Test data (test orders + test user) removed; orders.json/users.json restored byte-identical from git | Done |

Not click-tested in a browser (no headless browser available): the click-through the user asked for — shoe → Add without size (must block) → pick size → add → bag → qty/remove → Checkout → address/payment → Place order → Track new order ID — still needs a human click-through at `http://localhost:3000`.

---

## Part 4 — Gemini + Twilio wiring scaffold (11 Dec 2026, NO keys)

Scaffold only: `server/lib/gemini.js` (new), `answerQueryLive()` in `server/lib/agent.js`,
async `/api/chat` + guarded dotenv + `trust proxy` in `server/server.js`,
async live brain + language-aware Say/Gather + env-gated signature validation in
`server/routes/twilio-voice.js`, `.env.example` (`GEMINI_MODEL`, `HUMAN_SUPPORT_NUMBER`),
`npm install @google/genai@3.9.0 dotenv@18.0.10`. No `.env` created, no key values
anywhere, nothing committed or pushed. Full plan: `LIVE_WIRING_PLAN.md`.

| Check | Result |
|---|---|
| `node --check` gemini.js, agent.js, server.js, twilio-voice.js | PASS |
| Server starts with no keys, no `.env` | PASS — log: "Agent brain: rule-based (no GEMINI_API_KEY …)" |
| `GET /api/health` | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| Chat EN recommend under 5000 | PASS — intent recommend, source rule-based, correct products |
| Chat Hindi "मुझे running के लिए जूते चाहिए" | PASS — lang hi, source rule-based |
| Chat unknown "purple unicorn shoes" | PASS — escalate true, source rule-based (no guessing) |
| Chat order ORD1002 | PASS — orderId ORD1002, source rule-based |
| `POST /voice` (curl, no signature) | 200 TwiML `<Gather input="speech" language="en-IN">` PASS |
| `POST /voice/respond` SpeechResult="track my order ORD1002" | 200 TwiML, spoken "Order ORD1002 — Out for delivery …" PASS |
| `POST /voice/respond` Hindi speech | 200 TwiML, `<Say … language="hi-IN">` PASS — language-aware voice works |
| `rewriteReply()` with no key | Returns `null` without touching the network PASS |
| Dummy-key fallback (`GEMINI_API_KEY=dummy-fallback-test`, NOT a real key) | Gemini call failed → logged warning → `source: rule-based`, correct reply, 15 s abort PASS |
| Abort fix | First dummy-key run left the HTTP request dangling (one-shot script alive ~10 min); fixed with `AbortController` + `config.abortSignal` — re-run exited cleanly in ~15.5 s PASS |

Not verified (needs keys — see LIVE_WIRING_PLAN.md §3): a real Gemini rewrite
(`source: gemini`, Hindi/Marathi free-form, compare, size help), a real Twilio
phone call, non-Hindi `<Say>` voices, signature validation with a real
`TWILIO_AUTH_TOKEN` + `twilio` package, SendGrid OTP email, Render deploy.

## Part 5 — AJIO minimalist UI redesign (16 Dec 2026, no keys)

Scope: `widget/demo-store.html`, `widget/widget.css`, `widget/widget.js`,
`UI_REDESIGN.md` §6. Gemini/Twilio scaffold untouched; nothing committed
or pushed by this task.

| Check | Result |
|---|---|
| `node --check widget/widget.js` + extracted inline script | PASS |
| ID resolution (100 `getElementById` + `querySelector('#…')` refs) | PASS — none missing |
| AJIO tokens present (4-col grid, 3:4 image, Quick View, Add to Bag, teal accent); lime/orange absent | PASS |
| `GET /api/health` (port 3107) | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| `GET /api/products` | 60 PASS |
| `POST /api/chat` "Recommend shoes for running under 5000" | PASS — intent `recommend`, correct picks |
| `GET /`, `/widget.css`, `/widget.js` | 200 PASS (home 83,837 bytes) |
| `.env` / key values | No `.env`; key-pattern scan clean PASS |
| Server log | Clean (dev JWT warning only); test server stopped |

Not click-verified (no browser available): hover Quick View, modal/drawer
motion, mobile 2-column layout, size-warning shake — code-audited only.

## Part 6 — Distinctly SoleKart pass (16 Dec 2026, no keys)

Scope: `widget/demo-store.html`, `widget/widget.css`, `widget/widget.js`,
`UI_REDESIGN.md` §7. Server/agent/auth/package untouched; nothing
committed or pushed by this task (parent verifies + pushes).

| Check | Result |
|---|---|
| `node --check widget/widget.js` + extracted inline script | PASS |
| ID resolution (110 `getElementById`/`querySelector('#…')` refs) | PASS — none missing |
| Distinctiveness tokens (lime `#C8F04A`, hero chips, Ask-AI card link, AI Help pill, logo mark, size hint); teal `#0f766e` absent | PASS |
| `GET /api/health` (port 3119) | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| `GET /api/products` | 60 PASS |
| `POST /api/chat` "Recommend shoes for running under 5000" | PASS — intent `recommend`, correct picks |
| `GET /`, `/widget.css`, `/widget.js` | 200 PASS (home 87,705 bytes) |
| `.env` / key values | No `.env`; key-pattern scan clean PASS |
| Server log | Clean (dev JWT warning only); test server stopped |

Not click-verified (no browser available): hero query chips, per-card
"Ask AI about this shoe" links, hover Quick View, modal/drawer motion,
mobile layout — code-audited only.

## Part 7 — Multi-page + premium palette + options audit (17 Dec 2026, no keys)

Scope: `widget/demo-store.html`, `widget/widget.css`, `widget/widget.js`,
`UI_REDESIGN.md` §8. Server/agent/auth/package untouched; nothing
committed or pushed by this task (parent verifies + pushes).
User feedback addressed: only one page → hash-routed pages; colours
disliked → ivory/charcoal/tan palette; options not functioning → full
audit below.

### Routes added (all hash-based, Back works, scroll-to-top, active nav)
`#/home`, `#/shop`, `#/shop/Running|Sneakers|Formal|Sports|Sandals|Boots`
(+ `?q=` search), `#/product/<id>`, `#/wishlist`, `#/bag`, `#/checkout`,
`#/track[/<orderId>]`, `#/login[/signup|/otp]`. Header, footer and AI
chat overlay persist. Unknown route → home; unknown product → not-found
page with Shop / Ask AI.

### Palette
Ivory `#FAF8F5` / white, charcoal `#1C1B1A`, tan `#B08D57` accent
(discount tags charcoal-on-tan, contrast 5.56:1; white-on-tan 3.09:1
never used), stone `#F1ECE6`, warm grey `#6F6A64` (5.05:1 on ivory).
Old accent + its name: 0 occurrences in `widget/` (grep). No gradients.

### Options audit — every interactive element (PASS = already worked,
### FIXED = was dead/wrong and now works)
Header: logo → `#/home` FIXED (was `/` reload); Home nav FIXED (new);
Shop nav FIXED (new); category nav ×6 → category pages FIXED; search
input/suggestions (case-insensitive) PASS; search clear ✕ FIXED (new);
search Enter → shop FIXED; AI Help pill PASS; Track button FIXED (new);
wishlist icon → wishlist page FIXED (was modal); bag icon → bag page
FIXED (was drawer); Log in → login page FIXED (was modal); Log out PASS
(now also returns home); user name display PASS.
Home: hero Ask AI PASS; Shop now → `#/shop` FIXED (was scroll);
example chips ×4 PASS; agent-strip Ask AI PASS; category tiles ×6 →
category pages FIXED; View all 60 shoes FIXED (new); trust row static
text (no control) PASS; voice "Ask about voice calls" PASS.
Shop: sidebar category radios FIXED (navigate); brand radios FIXED
(selection no longer resets on sidebar rebuild); price radios PASS;
size pills FIXED (selection preserved); gender pills PASS; 40%-off
checkbox PASS; Clear all PASS (also resets sort + search clear state);
active chips ×7 remove buttons PASS; sort dropdown PASS; mobile
Filters open/close/overlay/Apply PASS; mobile nav FIXED (was hidden,
now scrollable); empty-grid Clear all filters PASS.
Cards: card click → product page FIXED (was modal); Quick View hover →
size-picker modal PASS; wishlist heart toggle PASS (updates wishlist
page + count); Add to Bag → product page size picker FIXED; Ask AI
about this shoe PASS.
Product page + Quick View: size pills (required, warning + shake,
Add disabled until picked) PASS; quantity −/+ PASS; Add to Bag →
bag page FIXED; Ask AI PASS; Save/Saved wishlist toggle FIXED (new);
Size guide → chat PASS; Back to shop / Close / ✕ FIXED; backdrop click
(Quick View) PASS; not-found Shop/Ask AI FIXED (new).
Wishlist page: View → product page FIXED; Add to Bag → product page
FIXED; Remove PASS (re-renders page); empty-state Shop shoes FIXED;
Continue shopping FIXED.
Bag page: quantity −/+ PASS; Remove PASS; Clear cart PASS; Continue
shopping FIXED (new); Checkout → checkout page FIXED; delivery
progress + MRP savings PASS (moved from drawer).
Checkout page: logged-out guard → login + return FIXED; unverified →
OTP tab FIXED; empty-bag guard → bag + notice FIXED; name/phone
(10-digit, 6–9)/address/city/PIN (6-digit) validation PASS; payment
UPI/Card/COD PASS; Place order → confirmation + trackable ID PASS
(server unchanged, not re-submitted in this test to avoid mutating
orders data); Track <id> → `#/track/<id>` FIXED; Continue shopping →
shop FIXED; Back to bag FIXED; expired-session 401 → login FIXED.
Track page: Track button PASS; Enter key FIXED; Ask AI to track PASS;
invalid ID error PASS; timeline PASS.
Login page: tabs (login/signup/OTP, hash-synced) FIXED; email login
PASS (demo account verified via API); signup → OTP tab + auto-send
PASS; Send OTP + 30s resend countdown + 429 message PASS; Verify OTP
PASS; Continue with Google PASS (real `/api/auth/google` href, server
handles not-configured); Back to home FIXED; post-login return to
checkout/shop FIXED.
Footer: Shop categories ×6 real `#/shop/<Category>` hrefs FIXED (were
`href="#"`); Track order → `#/track` FIXED; Returns / Size guide /
Talk to agent / Why SoleKart / Voice / 7 languages → chat PASS
(preventDefault kept, hrefs no longer dead `#`).
Chat widget: floating AI Help open/close PASS; language picker ×7
(selected state + greeting) PASS; quick buttons ×5 PASS; suggested
questions ×5 PASS; Send + Enter PASS; Send disabled in flight PASS;
Voice button PASS (widget answers voice itself); agent card View →
product page FIXED; agent card Add to Bag → product page FIXED;
Esc closes Quick View → filters → chat PASS.
Dead-link scan: `href="#"` occurrences in `widget/` = 0. Inline
`onclick` remaining: 1 (empty-grid Clear filters, target exists).

### Verification (local server port 3127)
| Check | Result |
|---|---|
| `node --check widget/widget.js` + extracted inline script | PASS |
| ID resolution (118 ids, 0 duplicates; 109 refs; 45 handler targets) | PASS — none missing |
| Pages present (`page-home/shop/product/wishlist/bag/checkout/track/login`) | PASS |
| Old accent/name + gradients + `href="#"` in `widget/` | 0 occurrences PASS |
| `GET /api/health` | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| `GET /` / `/widget.css` / `/widget.js` | 200 / 200 / 200 (home 95,676 bytes) PASS |
| `GET /api/products` | 60 PASS |
| `GET /api/products?category=Running&search=nike` | 2 (Air Zoom Runner, Air Swift Run) PASS |
| `GET /api/products/S001` | Air Zoom Runner, UK 6–11 PASS |
| `GET /api/orders/ORD1002` | Out for delivery, Ultraboost Flow (UK 10) PASS |
| `POST /api/chat` recommend under 5000 | intent recommend, source rule-based, 3 cards PASS |
| `POST /api/chat` Hindi query | language hi PASS |
| `POST /api/chat` unknown query | escalate true, source rule-based PASS |
| `POST /api/auth/login` demo account | user + token returned PASS |
| `.env` / key values | No `.env` file; nothing created PASS |
| Server log | Clean (dev JWT warning only); test server stopped PASS |

Not click-verified (no browser available in this task): hash
navigation/Back, page transitions, hover Quick View, mobile nav and
filter drawer, size-warning shake, checkout submit click-through —
code-audited + syntax/ID/API-checked only. Human click test:
home → Shop → Running → product → Add without size (must block) →
pick size → bag → checkout (log in) → place order → Track ID →
wishlist heart → wishlist page → footer links → chat Ask AI.

## Part 8 — Brutalism + click-to-complete-view (17 Dec 2026)

Scope: `widget/demo-store.html`, `widget/widget.css`, `widget/widget.js`
only (+ docs). Server/agent/auth/package untouched. Not committed/pushed
(parent verifies + pushes). No `.env`, no key values.

| Check | Result |
|---|---|
| Palette grep over `widget/` | Only `#000000` (343), `#FFFFFF` (160), `#F5F5F5` (37), `#737373` (36), `#E5E5E5` (24) PASS |
| Accent words (tan/ivory/charcoal/lime/teal/navy/amber/cobalt/stone/gradient, word-boundary) | 0 in `widget/` PASS |
| `border-radius` non-zero | 0 occurrences PASS |
| rgba remaining | Black overlays only (modal/filters); soft shadows replaced with hard offsets PASS |
| `node --check widget/widget.js` + extracted inline script | PASS |
| IDs / refs | 120 IDs, 0 duplicates, 110 ID refs, 0 missing PASS |
| Dead `href="#"` | 0 PASS |
| Server port 3131 `GET /api/health` | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| `GET /` / `/widget.css` / `/widget.js` | 200 (110,957 B) / 200 / 200; served home contains BRUTALISM OVERRIDE and only the 5 hexes PASS |
| `GET /api/products` | 60 PASS |
| `GET /api/products/S001` | Nike Air Zoom Runner, ₹7,995/MRP ₹10,995, ★4.6 (2,314), sizes UK 6–11, description, material/sole/best-for/colour, stock 48, delivery 2 days PASS |
| `POST /api/chat` recommend running under 5000 | intent recommend, rule-based picks PASS |
| `GET /api/orders/ORD1002` | Order returned PASS |
| `.env` / keys | No `.env` file PASS |
| Server log | Clean; test server stopped PASS |

### Click-to-complete-view check (explicit)

| Click target | Expected | Evidence |
|---|---|---|
| Shoe image / name / brand / price / rating / card body | Opens complete `#/product/<id>` page | Card `d.onclick = navigate('#/product/' + p.id)`; cursor pointer on card/img/name/brand/price/rating/size-hint PASS (code-audited) |
| Invisible Quick View bar over image bottom | Must NOT intercept image click | Was `opacity:0` but clickable — FIXED: `pointer-events:none`, `auto` only on card hover/focus-within; mobile `display:none` PASS |
| Discount badge | Must not block click | `pointer-events:none` PASS |
| Wishlist heart / Ask AI / Add to Bag / Quick View | Own action only, no hijack | All four `e.stopPropagation()` (5 stopPropagation incl. agent-card Add) PASS |
| Keyboard on card | Enter/Space opens product page | `role=link`, `tabindex=0`, `onkeydown` handler PASS |
| Agent chat card / Add | Opens product page, chat closes first | `widget.js` card + Add handlers, Add stopPropagation PASS |
| Complete product page contents | Large image, brand, full name, price/MRP/discount, rating/reviews, Description, fit note, required size, qty, Add, wishlist, Ask AI, Specifications, Delivery & returns, Back | All present in `renderProduct` (Description/Specifications/Delivery blocks added this pass); S001 API fields verified above PASS |

Not click-verified (no browser available in this task): actual mouse/
touch clicks, hover Quick View reveal, grid-line rendering, mobile
layout, shake animation — code-audited + syntax/ID/API-checked only.
Human click test: shop → click shoe image (complete page must open) →
click name → Back → heart (stays, saves) → Ask AI (chat opens) →
Add to Bag (product page, size required) → pick size → bag → checkout.

## Part 9 — Agent panel redesign + safety-orange accent (17 Dec 2026)

Scope: widget/widget.css (rewritten), widget/widget.js (panel markup,
welcome state, message rows, product rows, minimize/lang-toggle),
widget/demo-store.html (one-accent override block + savings tags).
Server/agent/auth untouched. No commit/push (parent verifies + pushes).

Design: refined brutalist assistant panel per §10 of UI_REDESIGN.md —
quiet ASK AI launcher, 400px docked rail / full-screen phone, black
header with LANG/CALL/minimize/close squares, welcome hierarchy with
suggested chips, labelled timestamped messages, THINKING orange squares,
compact product rows with VIEW/ADD, pinned composer with CALL + SEND +
human-handoff hint. One accent #FF4D00 storewide + panel, sparingly;
base black/white/grey, radius 0, hard shadows unchanged.

Behaviour preserved: open/close/minimize (conversation kept, restored
on reopen, persists across page navigation), Ask AI per shoe + hero
chips open chat with context, send/receive, Send disabled in flight,
language switching (picker now behind LANG), voice CALL buttons,
product VIEW/ADD open complete product page with size-required flow and
chat closing first, Esc closes (store handler), chat never covers
checkout/login (store closes panel first), mobile full-screen sheet,
launcher above bottom bar, no auto-open/greeting bubble.

Verification results appended below after the run. Honest limit: no
browser click-through available in this task — code-audited + syntax/
ID/API-checked only. Human click test: ASK AI launcher → welcome chips
→ ask → product row VIEW/ADD → minimize → reopen (conversation intact)
→ LANG pick → CALL → Talk to a human → Esc → phone width full-screen.

| Check | Result |
|---|---|
| `node --check widget/widget.js` + extracted inline script | PASS |
| IDs / refs | HTML 120 IDs, 0 duplicates, 97 refs, 0 missing; widget 15 IDs, 0 missing refs PASS |
| Widget hex list | `#000000` ×340, `#FFFFFF` ×138, `#FF4D00` ×36, `#F5F5F5` ×30, `#737373` ×30, `#E5E5E5` ×24 — previous five plus safety orange only PASS |
| `border-radius` non-zero | 0 PASS |
| Dead `href="#"` | 0 PASS |
| Server port 3132 `GET /api/health` | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| `GET /` / `/widget.css` / `/widget.js` | 200 / 200 / 200; served home carries 34 × `#FF4D00` PASS |
| `POST /api/chat` recommend running under 5000 | intent recommend, rule-based picks PASS |
| `.env` / keys | No `.env` file PASS |
| Git status | Only TEST_LOG.md, UI_REDESIGN.md, widget/demo-store.html, widget/widget.css, widget/widget.js PASS |

## Part 10 — Black ↔ white inversion (17 Dec 2026)

User: "change black to white and white to black". Literal hex swap in
widget/demo-store.html + widget/widget.css (widget.js has no inline
colors): white surfaces → black, black text/borders → white,
`#F5F5F5`→`#111111`, `#E5E5E5`→`#333333`, `#737373`→`#A3A3A3`,
orange `#FF4D00` unchanged with black text kept on orange. Added
`color-scheme:dark`, `#A3A3A3` placeholders, orange selection.
Contrast audit (same-rule bg/text pairs): black/white 21:1, #111/white
18.88:1, orange/black 6.31:1, #333/#A3A3A3 disabled 5.01:1 — no
white-on-white or black-on-black (badges, toast, warnings, savings
tags, specs, timeline, chat labels checked).

| Check | Result |
|---|---|
| `node --check widget/widget.js` + extracted inline script | PASS |
| IDs / refs | HTML 120 IDs, 0 duplicates, 110 refs, 0 missing; widget 13 IDs, 0 missing PASS |
| Widget hex list | `#FFFFFF` ×315, `#000000` ×160, `#FF4D00` ×38, `#A3A3A3` ×31, `#111111` ×30, `#333333` ×24 — black/white/greys/orange only PASS |
| `border-radius` non-zero | 0 PASS |
| Dead `href="#"` | 0 PASS |
| Server port 3133 `GET /api/health` | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| `GET /` / `/widget.css` / `/widget.js` | 200 / 200 / 200; served body `background:#000000;color:#FFFFFF` PASS |
| `POST /api/chat` recommend running under 5000 | intent recommend, rule-based picks PASS |
| `.env` / keys | No `.env` file PASS |

Honest limit: no browser click-through available — inversion verified
by hex/contrast audit + syntax/ID/API checks, not clicked. Human click
test: home → shop → shoe complete view → size → bag → checkout →
track; ASK AI panel welcome → ask → product row → minimize/reopen;
footer, toast, warnings and inputs readable on black.

## Part 11 — Minimalist, white primary (17 Dec 2026)

User: "go to minimilist design and use white a primary color".
Brutalism override blocks removed from widget/demo-store.html, palette
swapped back to white surfaces / charcoal text, minimalist override
added; widget/widget.css rewritten minimalist; widget.js comment only.
Palette over `widget/`: `#FFFFFF`, `#111111`, `#333333`, `#737373`,
`#E5E5E5`, `#F1F1F1`, `#F7F7F7`, `#FF4D00` — white/black/greys/orange
only, no dark surfaces, no thick borders, no hard shadows, no
`border-radius:0` except nav underline buttons.

| Check | Result |
|---|---|
| `node --check widget/widget.js` + extracted inline script | PASS |
| IDs / refs | HTML 120 IDs, 0 duplicates, 110 refs, 0 missing; widget 15 IDs, 0 missing refs PASS |
| Widget hex list | `#FFFFFF` ×90, `#111111` ×170, `#333333` ×19, `#737373` ×32, `#E5E5E5` ×46, `#F1F1F1` ×12, `#F7F7F7` ×37, `#FF4D00` ×27 PASS |
| Dead `href="#"` | 0 PASS |
| Server port 3134 `GET /api/health` | `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}` PASS |
| `GET /` / `/widget.css` / `/widget.js` | 200 / 200 / 200; served body `background:#FFFFFF;color:#111111` PASS |
| `POST /api/chat` recommend running under 5000 | intent recommend, rule-based picks PASS |
| `.env` / keys | No `.env` file PASS |

Honest limit: no browser click-through available — verified by
hex/syntax/ID/API checks, not clicked. Human click test: home →
shop → shoe complete view → size → bag → checkout → track; ASK AI
pill → welcome chips → ask → product row View/Add → minimize/reopen;
phone width full-screen agent sheet, no overflow.

## Part 12 — Voice-first Ask AI popup (20 Dec 2026)

User: "when i click on Ask ai it should show pop up and should be able
to talk in natural language not talk by typing okk implement this /
i'll share gemini key to you". Widget rewritten voice-first (big mic,
Tap and talk, language selector, interim transcript, Web Speech API
STT → `/api/chat` → speechSynthesis reply → auto re-listen loop,
Stop/End/interrupt, Type-instead fallback, plain-language mic/browser
errors); demo-store entry points updated (Ask AI opens voice popup,
Ask AI on a shoe opens with shoe context, chips ask + speak).
Not Gemini Live — browser voice + Gemini text brain once the key is
in `.env`; Gemini Live streaming is the next step after the key.

| Check | Result |
|---|---|
| `node --check widget/widget.js` + extracted inline script | PASS (see run log) |
| IDs / refs, dead `href="#"`, hex palette | PASS (see run log) |
| Server `GET /api/health` | 60 products, brain source reported PASS |
| `POST /api/chat` | reply + `source` field PASS |
| `.env` / keys | No `.env` file, no key values PASS |

Honest limit: microphone/speech cannot be click-tested headlessly.
User Chrome test: `npm run dev`, open http://localhost:3000 in
Chrome → Ask AI → allow mic → tap mic → say "Recommend running shoes
under 5000" (then try Hindi after switching language to हिन्दी) →
reply should speak aloud with shoe rows → speak again without
tapping (loop) → Stop, then End conversation → Ask AI on a shoe →
"Is it good for running?" → Type instead fallback → block mic
permission and confirm the plain-language error + typing fallback.

## Part 13 — Employee login + orders dashboard (20 Dec 2026)

End-to-end server test (port 3141, data files restored after):

| Check | Result |
|---|---|
| `GET /api/health` | 200, 60 products, 5 seeded orders PASS |
| Logged-out `GET /api/employee/orders` | 401 PASS |
| Customer login `demo@shoestore.in` | 200, `role: customer` PASS |
| Customer token on employee API | 403 PASS |
| Customer checkout (S001 UK 9, UPI, Mumbai 400069) | 200, order ORD1054, total ₹4,999 PASS |
| Employee login `employee@solekart.in` | 200, `role: employee` (seeded on boot) PASS |
| Employee orders list | New order visible with customer/phone/address/city/PIN, line item size/qty/price, payment, total PASS |
| Employee stats | 6 orders, revenue ₹59,484, today 1, by-status counts PASS |
| Invalid transition Placed→Delivered | 409 PASS |
| Invalid status value | 400 PASS |
| PATCH status → Packed | 200 PASS |
| Customer `GET /api/orders/ORD1054` after update | Shows `Packed` + new tracking text PASS |
| `node --check` server/auth/widget + inline script | PASS |
| IDs (136, 0 dupes), dead `href="#"` = 0, hex palette minimalist | PASS |
| `.env` / secrets | No `.env`, no key values PASS |

Honest limits: orders/users are JSON files (demo store, not a real
database); the seeded employee password is a public demo credential and
must change before production; dashboard refresh is manual (no live
push); employee UI verified by code/ID checks + API test, not a browser
click-through.


## Part 14 — Production must-haves (21 Dec 2026)

Live server + mock SendGrid/Twilio HTTP server (env
`SENDGRID_API_BASE`/`TWILIO_API_BASE` pointed at the mock; dummy keys).
Data files backed up before and restored after. **43/43 PASS:**

| Check | Result |
|---|---|
| Health config flags + warnings | PASS |
| Security headers (CSP/nosniff/permissions mic=self) | PASS |
| Foreign Origin → 403; oversized body → 413 | PASS |
| Google not-configured redirect | PASS |
| OTP emailed via mock SendGrid, code NOT in response, payload shape | PASS |
| Wrong OTP 401; correct OTP logs in | PASS |
| Demo employee password rejected when EMPLOYEE_PASSWORD set; env login works | PASS |
| Employee APIs 401 logged out / 403 customer | PASS |
| Address CRUD + default switch/delete restore | PASS |
| WELCOME10 discount capped; invalid 404; expired 400 | PASS |
| Out-of-stock checkout 409 | PASS |
| Checkout server price (client price ₹1 ignored) + coupon + saved address | PASS |
| Stock decremented; cancel restocks; return approve restocks | PASS |
| Notifications: 2 emails + 1 SMS sent to mock, +91 number, logged on order | PASS |
| Order history isolation; public tracking strips PII | PASS |
| Return request → approve → refunded; non-owner 404; tracking reflects | PASS |
| Employee price/stock edit live on storefront; add/deactivate product | PASS |
| Login rate limit → 429; chat still works | PASS |

Unconfigured run: demo OTP returned + labelled, checkout notifications
logged `skipped` (email/email-employee/SMS), demo-employee warning
logged, health warnings present. `NODE_ENV=production` without
`JWT_SECRET` exits 1 with a clear message.

Honest limits: SendGrid/Twilio/Google verified against mocks and
request shapes only — live delivery needs real keys. Refunds are
manual status tracking until a payment gateway exists. Stock is
product-level (not per-size). JSON store until MongoDB. Frontend
verified by syntax/ID checks, not browser click-through.
