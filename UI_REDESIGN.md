# UI Redesign — SoleKart (2026-12-09)

User feedback: "serious UI changes needed — look at functionality and design of other websites."
Scope: `widget/demo-store.html`, `widget/widget.css`, `widget/widget.js` ONLY.
`server/lib/agent.js`, auth routes and all API endpoints were NOT changed.
Nothing was pushed to GitHub and no tokens/keys were used.

## 1. Research — what the big sites do (web search, 9 Dec 2026)

| Site | Pattern borrowed |
|---|---|
| **Nike.com** | White canvas, black pill CTAs, editorial hero with big type, left sidebar filters with counts, hover shows quick-add / colour variants, search shows popular terms, sticky header |
| **Adidas.co.in** | Digital-flagship feel: assisted shopping ("find the right product/fit"), category-led navigation (Running / Lifestyle / Training), fast clean interface |
| **Myntra** | Left filter sidebar with counts (Brand (n), Price, Colour, Discount), sort by Recommended / Popularity / Price Low→High / High→Low / Discount / Rating, card = brand (bold) + name + green rating badge + price + struck MRP + discount %, wishlist heart on card |
| **Flipkart** | Price + struck MRP + discount % in green on every card, "Free delivery" trust line, COD / UPI / EMI, blue-grey ground with white cards, Buy Now + Add to Cart as a pair |
| **Allbirds (premium D2C)** | Calm warm canvas, one-line **fit note next to the size selector**, spec block (material / sole / best for) beside the price, price + free shipping + colour + size together, generous whitespace, small print ≥14px |

## 2. Before → After

### Storefront (`demo-store.html`)
| Before | After |
|---|---|
| Dark navy header, dark gradient hero, grey page | White sticky header, warm off-white canvas, editorial hero (huge type + featured-shoe photo + stats: 60 shoes / 7 languages / 4.6★ / 2–4 days) |
| "ShoeStore" name | **SoleKart** (+ AI badge), matching the live demo |
| Top filter row of bare `<select>`s, no counts | **Left sidebar (Myntra-style):** Category / Brand / Price / Size / Gender, each with counts; collapsible to stacked layout on mobile; original `<select>`s kept hidden in the DOM and driven by the sidebar, so `loadProducts()` behaviour is unchanged |
| No sorting | Sort dropdown: Recommended / Popularity / Price Low→High / High→Low / Better Discount / Rating (client-side; server has no sort param, deliberately untouched) |
| No discount % shown, plain rating text | Cards show price + struck MRP + **discount % in orange/green** (Flipkart), green **★ rating badge** (Myntra), "Free delivery" line, Bestseller / New / % OFF badge |
| Card click only; Add to Cart button at bottom | **Hover quick-add** (Nike) + Add to Cart + wishlist heart (♥/♡, saved in localStorage) on every card; hover zoom on image |
| No size choice before adding | Product modal is now 2-column with **size selector pills + fit note** (Allbirds) + spec table (material / sole / best for / colour) + stock / delivery / return line + "Ask AI about this shoe" |
| Cart = section you scroll to | **Slide-in cart drawer** (Nike/Adidas bag) with thumbnails, qty +/−, remove, subtotal, **free-delivery progress bar** towards ₹499; cart section on the page still works and stays in sync |
| Order tracking = plain text result | Tracking now renders a **Placed → Packed → Shipped → Out for delivery → Delivered timeline** |
| Plain hero, no trust signals | Promo strip (free delivery / 7-day returns / COD / 7 languages), trust strip (delivery / returns / COD / genuine), category tiles with real photos + counts, full footer (Shop / Help / Why SoleKart) |
| Search = bare input | Search with **popular-searches dropdown** (Nike-style) on focus |
| No feedback on add-to-cart | Toast notifications ("✓ Added to bag — …") |

### Agent as hero (`widget.css` + `widget.js`)
| Before | After |
|---|---|
| Small dark "💬 Help" pill in the corner | Prominent floating button: dark gradient + **lime border/glow, pulsing green online dot, "✦ AI Help / ASK IN 7 LANGUAGES"** |
| Chat opened to a bare greeting | Opens with greeting **+ 5 tappable suggested questions** ("Recommend shoes for running under ₹5000", compare, size/wide-feet, track ORD1002, Hindi question) + quick-reply chips + language picker |
| Chat header was plain text | Avatar (✦), "SoleKart AI Agent", **Online · replies in your language · 7 languages**, 📞 Voice button (asks the agent about voice calls) |
| Agent product cards: name + price only | Inline cards now show **price + struck MRP + discount % + green rating badge + sizes + "View →"**, click opens the product modal |
| Agent only reachable from the corner button | **"✦ Ask AI" in the header, hero, agent strip, product modal, footer links, track-order and voice sections** — `window.SoleKartAgent.ask(q)` drives it from anywhere |
| Typing indicator was static text | Animated "Agent is typing ●●●" |

### What was deliberately NOT changed
- `server/lib/agent.js`, `server/routes/*`, `server/server.js`, `server/data/*` — zero diff.
- All existing element IDs and API calls preserved (verified: all 30 required IDs present). Auth (email / signup / OTP / Google), checkout login-gate, order tracking and cart persistence all work exactly as before.
- All 60 shoes, all filters, search, cart, checkout, order tracking, chat widget.

## 3. Tests (run 9 Dec 2026, local server on ports 3101/3102)

| Check | Result |
|---|---|
| `node --check widget/widget.js` and `server/server.js` | PASS, no syntax errors |
| `git status` / `git diff --stat` | Only 3 files changed: `demo-store.html`, `widget.css`, `widget.js` (+924/−168 lines). No server files, no pushes |
| `GET /api/health` | PASS — `{ok:true, products:60, orders:5}` |
| `GET /api/products` (all / Running / search Nike) | PASS — 60 / 12 / 6 |
| `GET /` | PASS — HTTP 200, 65,802 bytes, contains SoleKart, widget.js, widget.css |
| `GET /widget.js`, `/widget.css` | PASS — HTTP 200 |
| `POST /api/chat` "recommend shoes for running under 5000" | PASS — intent `recommend`, en, products S010/S011/S009 |
| `POST /api/chat` Hindi "मुझे running के लिए जूते बताओ" | PASS — intent `product`, lang `hi` |
| `POST /api/chat` compare Nike vs Adidas | PASS — intent `compare`, 2 productDetails (cards render in widget) |
| `POST /api/chat` "track my order ORD1002" | PASS — intent `order`, ORD1002 |
| `POST /api/auth/login` demo@shoestore.in / Demo1234 | PASS — user "Demo Customer", token returned |
| `POST /api/checkout` without login | PASS — HTTP 401 (login gate intact) |
| `POST /api/auth/send-otp` demo@shoestore.in | PASS — OTP returned in demo mode (value not recorded here) |
| Server log | No errors / uncaught exceptions |
| Test servers | Stopped afterwards; no stray `server.js` process left running |

### Honest limits of this test
- No headless browser was available to this task, so the redesign was verified by server + API + static checks (all IDs present, JS syntax, endpoints live), **not** by clicking through the page in a browser. Before showing it to a company, open `http://localhost:3000` and click through: filters + sort, wishlist heart, quick-add, size picker in the modal, cart drawer, login/OTP, and the chat suggested questions.
- Product photos are the same 26 distinct Unsplash shoe photos reused across 60 products (as before) — the redesign did not add new photos.
- The live demo artifact (`support-ai-agent-mvp-demo`) was NOT edited by this task; it still shows the pre-redesign UI. The parent agent needs to apply this same redesign there (or rebuild the artifact from this code) if the public demo should match.

## 4. How to see it
```bash
cd ~/workspace/support-ai-agent
npm install
npm run dev        # http://localhost:3000 — demo login demo@shoestore.in / Demo1234
```

## 5. Interactivity fixes — 10 Dec 2026 ("make it work like a real website")

User feedback: components must actually work when clicked; "we have not even started the real work". Every handler was audited by reading the code + live curl tests (no headless browser available — DOM behaviour verified by code audit, ID checks and API tests, not by clicking in a browser; the parent agent should still click through once).

Scope: `widget/demo-store.html`, `widget/widget.js`, `widget/widget.css`, `server/server.js` (checkout persistence only). `server/lib/agent.js` and all API contracts were NOT changed — the agent's answers are byte-identical to the 14/14 TEST_LOG run.

### What was broken and what changed

| # | Broken behaviour (found by audit / live test) | Fix |
|---|---|---|
| 1 | **Size was never required.** Modal pre-selected UK 9; card Quick Add / Add to Cart added shoes with *no size at all*. | Modal starts with no size selected; Add is disabled ("Add to Cart — pick a size") until a size pill is tapped; tapping Add without a size shows a red warning + shakes the pills. Card Quick Add / Add to Bag now open the modal (size picker) instead of adding sizeless. `addToCart(id,size,qty)` refuses a missing size by opening the modal. |
| 2 | **Checkout was one click, no address/payment.** | New checkout modal: name, 10-digit phone (validated 6–9…), address, city, 6-digit PIN (validated), payment radio UPI / Card / COD, order summary (items, subtotal, delivery, MRP savings, total to pay), Place Order / Cancel. |
| 3 | **New orders could not be tracked (proven live).** Checkout returned e.g. ORD1468, then `GET /api/orders/ORD1468` → 404, while the page told the user to track it. | `server.js` checkout now persists the order (in-memory + `server/data/orders.json`) with item names incl. size/qty, address, payment, status `Placed`. Delivery fee: FREE ≥ ₹499, else ₹49 (same rule the UI shows). Response shape unchanged, plus `subtotal`/`deliveryFee`. Verified live: ORD1216 placed → `GET /api/orders/ORD1216` → 200 `Placed`. |
| 4 | **Search suggestions failed on "Nike".** `showSuggest()` compared lowercased query to mixed-case terms (`'Nike'.indexOf('nike') === -1`). | Case-insensitive comparison. |
| 5 | **Search fired a fetch + skeleton flash per keystroke; slow responses could paint stale results.** | 250 ms debounce + sequence guard (`loadSeq`) in `loadProducts()` — stale responses and stale errors are dropped. |
| 6 | **Chat panel covered modals/drawers.** Panel z-index 9999 vs modal 100 / drawer 95: opening a product from a chat card, or checkout while chat was open, opened the modal *invisibly behind* the panel. | `SoleKartAgent.close()` added; `openProduct`, `openAuth`, `openDrawer`, `openCheckout` all close the panel first. Agent-card click also closes the panel before opening the modal. |
| 7 | **Voice button gave a wrong answer.** It sent "How do I talk to support on a voice call?" to the agent, which has no voice intent — it answered with running-shoe recommendations (verified live). | Widget now answers voice itself (`SoleKartAgent.voice()`): a bot message explaining Twilio voice, how to call, and the `.env` setup. Agent logic untouched. |
| 8 | **Wishlist button was a dead end.** It dumped names into a toast and asked the agent about the first item — no wishlist to see. | Real wishlist modal: saved shoes with photo, price, View / Add to Bag (via size modal) / Remove. |
| 9 | **Signup's "verify with OTP to unlock full access" was a lie.** Signup closed the modal and never asked for an OTP; nothing gated on `emailVerified`. | Signup now switches to the OTP tab, pre-fills the new email and auto-sends the code. Checkout is blocked for unverified accounts with a "verify first" message that opens the OTP tab. Demo account is already verified, so demo checkout is unaffected. |
| 10 | **OTP resend looked dead.** Server 429s resends within 30 s, but the button gave no feedback. | Send button now shows a 30 s countdown ("Resend OTP in 27s…"), 429 shows its message, and the OTP field is focused after sending. OTP input also got `inputmode="numeric"` + `autocomplete="one-time-code"`. |
| 11 | **Mobile filters were not a drawer.** ≤900 px the sidebar was a static stack above the grid, pushing products far down; no Filters button. | "☰ Filters" button (mobile only) opens the sidebar as a slide-over drawer with overlay, ✕ close, and an "Apply filters" button that closes it and scrolls to the grid. |
| 12 | **Esc did nothing.** | Esc now closes the topmost open thing: product modal → auth → checkout → wishlist → cart drawer → filters drawer → chat panel. Product modal also got a top-right ✕ (it only had a bottom Close button). |
| 13 | **Agent cards were View-only.** No Add to Bag in chat answers. | Cards now have an "Add to Bag" button (routes through the size modal — size is mandatory) plus View. |
| 14 | **Language picker gave no feedback.** | Picked language is now highlighted (active state). |
| 15 | **"Clear all" left the sort order.** Clearing filters kept e.g. "Price: High to Low". | Clear all also resets sort to Recommended. |
| 16 | **Double-send stacked duplicate typing indicators/answers.** | Send is disabled while a reply is in flight. |
| 17 | **Product modal had no quantity.** | Qty − / + stepper in the modal (1…stock), passed through to the cart. |
| 18 | **Checkout 401 showed only an error line.** | Expired session during checkout now re-opens the login modal. |
| 19 | **Cart drawer showed subtotal only.** | Drawer now also shows "You save ₹X on MRP". |

### Re-tests run 10 Dec 2026 (local server, port 3103, throwaway JWT secret)

- Syntax: `node --check` on `widget.js`, `server.js`, `auth.js` + extracted inline script — all PASS. All `getElementById` / `querySelector('#…')` targets in the storefront resolve — NONE missing.
- API: health 60 products; filters (Running 12, Nike search 6, UK 9 ≤ ₹5000: 27); chat spot-checks — recommend / compare / size / order / return / refund / Hindi / human-escalate all correct intents (agent untouched).
- Auth: login 200 (verified); signup 201 (`emailVerified: false`); send-OTP 200 (demo code returned); resend <30 s → 429; wrong OTP → 401; correct OTP → 200, `/me` → `emailVerified: true`.
- Checkout round-trip (the old break): no-login checkout → 401; logged-in checkout ≥ ₹499 → 200, `deliveryFee 0`; `GET /api/orders/<new-id>` → 200 `Placed` with item names incl. size; sub-₹499 crafted basket → `deliveryFee 49`, total 149.
- Google: `GET /api/auth/google` → 302 `?google_error=not-configured` (no keys set, as designed).
- Voice webhook `POST /voice` → 200 TwiML `<Gather input="speech">`.
- `GET /` → 200 and contains `checkout-modal`, `wishlist-modal`, `filters-btn`, `co-place-btn`, `pm-size-warn`; `/widget.js` and `/widget.css` → 200. No errors in the server log.
- Test data cleaned up afterwards: test orders removed, test user removed, `orders.json`/`users.json` restored byte-identical from git. Final `git status`: only `server/server.js`, `widget/demo-store.html`, `widget/widget.css`, `widget/widget.js` modified (+ UI_REDESIGN.md untracked). NOT pushed to GitHub, no tokens/keys used.

### Honest limits (still open)
- No headless browser was available, so the *clicking* itself (modal open, size-pick gating, drawer slide, mobile filters drawer, chat-card Add) was verified by code audit + the ID/syntax checks + API tests — not by a browser click-through. Before showing it to a company, open `http://localhost:3000` and click through: pick a shoe → try Add without a size (must be blocked) → pick a size → add → open bag → qty/remove → Checkout → fill address/payment → Place order → Track the new order ID. That path is the "real work" the user asked for.
- Product photos are still the same 26 distinct Unsplash images reused across 60 products.
- The live demo artifact (`support-ai-agent-mvp-demo`) was NOT edited by this task — it still shows the pre-fix UI. The parent agent needs to apply these same fixes there for the public demo to match.

## 6. AJIO-inspired minimalist redesign — 16 Dec 2026

User request: "use ajio as inspiration and how they display every product and
make the changes in the ui and push the changes on the github / i want a
minimilist ui design" [sic]. Scope: `widget/demo-store.html`,
`widget/widget.css`, `widget/widget.js` ONLY (plus this section and a
TEST_LOG part). The uncommitted Gemini/Twilio scaffold in the working tree
was not touched. Nothing committed or pushed by this task — the parent
pushes via the stored GitHub credential after verifying.

### AJIO patterns applied
- **System:** white canvas, black primary text, grey secondary text, ONE
  accent (dark teal `#0f766e`) reserved for discount % / savings. Lime,
  orange discount and green rating-badge colours removed; no gradients,
  glow or emoji clutter in headings/buttons.
- **Header:** thin black uppercase announcement strip; slim white header,
  black uppercase SoleKart wordmark, plain black category text links with
  underline active state, light-grey pill search, minimal Login / Wishlist /
  Bag actions, thin bottom divider.
- **Hero:** generous whitespace, small uppercase eyebrow, one headline
  ("Shoes for every day."), one subline, black "Ask AI Assistant" button +
  outlined "Shop now", single clean product image (stats row and floating
  bestseller tag removed). Agent strip is now divider-led on white, not a
  dark block. Category tiles: image with label below (no gradient overlay).
  Trust row: plain text between thin dividers.
- **Product listing (AJIO PLP):** 4 columns desktop / 3 tablet (≤1100px) /
  2 mobile (≤640px); large portrait image (3:4) on light-grey ground;
  wishlist heart top-right; small teal discount tag top-left only when
  discounted (Bestseller/New badges removed); "Quick View" bar appears on
  hover without covering the card (hidden on mobile, tap opens product).
- **Card text (AJIO order):** brand small uppercase grey → product name
  black, max 2 lines → bold price + struck MRP grey + discount % in teal →
  ★ rating + review count in grey. Borderless cards on white, whitespace
  separates them; outlined uppercase "Add to Bag" button (still routes
  through the size picker).
- **Filters/sort:** white borderless left sidebar, small uppercase section
  headers with thin dividers, plain radio/checkbox rows with grey counts;
  result count left, sort dropdown right; active chips are small outlined
  pills. Mobile filter drawer behaviour unchanged.
- **Bag drawer, product/checkout/wishlist modals, login/OTP sheet, chat
  widget:** same minimalist system — white, black text, thin dividers,
  black primary buttons, outlined secondary buttons, 4px corners. Chat
  panel header is white with divider; floating button is a plain black
  "AI Help" pill; agent cards use the same price/discount/rating order.
  Chat still closes before any modal/drawer opens.
- **Footer:** very light grey, black/grey text links, uppercase column
  headings, thin top divider (dark block removed).

### Behaviour preserved exactly
60 shoes; filters/search (case-insensitive, 250ms debounce, sequence
guard)/sort/chips; size-required with warning + shake and no pre-selected
size; card Quick View / Add to Bag route through the size picker; real
checkout (10-digit phone, 6-digit PIN, UPI/Card/COD, trackable order);
bag drawer qty/remove/savings; wishlist modal View/Add/Remove; signup OTP
flow with 30s countdown; guest Add to Bag, login only at checkout; Esc
closes topmost; agent cards Add to Bag + View; language picker selected
state; Send disabled while reply in flight; mobile filter drawer.
Agent/auth/server logic untouched.

### Verification (16 Dec 2026, local server port 3107)
- `node --check widget/widget.js` + extracted inline storefront script: PASS.
- All 100 `getElementById` refs and all `querySelector('#…')` refs resolve;
  required IDs (grid, search, sort, chips, filters, drawers, modals,
  checkout, OTP, tracking, auth, agent entry points) present.
- `GET /api/health` → `{"ok":true,"products":60,"orders":5,"llm":"rule-based","geminiConfigured":false}`.
- `GET /api/products` → 60. `POST /api/chat` recommend-under-5000 → intent
  `recommend`, correct picks. `GET /` → 200 (83,837 bytes); `/widget.css`
  and `/widget.js` → 200. Server log clean (dev JWT warning only, as before).
- No `.env` created; key-pattern scan of widget files + this doc: clean.
- Honest limit: no browser click-through was available, so hover Quick
  View, drawer/modal motion and the mobile layout were verified by code
  audit + ID/syntax/API checks, not by clicking in a browser.

## 7. Distinctly SoleKart — not exactly AJIO (16 Dec 2026)

User direction: AJIO as inspiration for product display, minimalist UI,
but "dontt want exactly same" — inspired by AJIO, distinctly SoleKart.

Kept from the AJIO inspiration: white/black/grey minimalist system, clean
4/3/2-column product grid, large image, brand small uppercase grey → name
→ bold price + struck MRP + discount → rating, left filters, whitespace,
no clutter.

Made distinctly SoleKart:
- **Own accent system:** AJIO-like teal `#0f766e` removed everywhere.
  Black primary + lime `#C8F04A` used sparingly and accessibly — lime
  backgrounds with black text for AI elements and discount/savings tags,
  never lime text on white.
- **Header identity:** SoleKart wordmark with lime sole-dot mark,
  prominent black "AI Help" pill with lime dot, search placeholder
  "Search shoes or ask AI…", category links with grey style counts.
- **Agent-first hero:** "Not sure which shoe? Ask SoleKart AI." (lime
  highlight), Hindi/Marathi/English subline, working example query chips
  (running under ₹5,000, wide-feet size help, track order, Hindi query)
  that open chat with that query, black Ask AI + outlined Shop now,
  single image with rounded corners and lime offset shadow.
- **Product cards:** rounded 12px image corners (vs AJIO sharp),
  black-on-lime discount tag, size-range hint line, "Ask AI about this
  shoe →" link opening chat prefilled about that shoe, solid black pill
  Add to Bag (vs AJIO outlined), wishlist heart, hover Quick View kept.
- **Typography/spacing/footer:** larger hero type, tighter card text,
  footer carries the agent pitch line and all 7 languages by name.
- **Chat identity:** black header, lime AI avatar/status dot, "SoleKart
  AI" name, visible language picker, agent cards in the new card style
  (rounded, black-on-lime discount, solid black Add to Bag).

Behaviour preserved exactly (see §6 list). Agent/auth/server untouched.
Verification in TEST_LOG.md Part 6. Honest limit: no browser
click-through — hero chips, Ask-AI card links and hover states were
code-audited + API/syntax/ID-checked, not clicked in a browser.

## 8. Multi-page store + premium palette + options audit (17 Dec 2026)

User direction: "does it have only one page also dont like the colors you
use and the option are not functioning i think / make those changes and
push changes to github" (parent pushes; this task did not commit/push).

### Multi-page (hash routing, no server change)
The single long page with modal/drawer flows is now separate full page
views, with header, footer and the AI chat overlay persisting across all
of them. Navigating changes the hash, scrolls to top, updates the active
nav state and document title, and browser Back works:

- `#/home` — agent-first hero, example chips, agent strip, category
  tiles + "View all 60 shoes", trust row, voice section.
- `#/shop` — all shoes with left filters, sort, chips, grid.
- `#/shop/Running|Sneakers|Formal|Sports|Sandals|Boots` — category shop
  (header nav, tiles, sidebar and footer all land here).
- `#/product/<id>` (e.g. `#/product/S001`) — full product page: image,
  price/discount, fit note, size picker (required), quantity, specs,
  Add to Bag, Ask AI, Save to wishlist, Size guide, Back to shop.
  Card click, card Add to Bag, wishlist View/Add and agent-card
  View/Add all open this page. Hover Quick View remains as the only
  product modal (size-picker preview); adding from either goes to bag.
- `#/wishlist` — saved shoes with View / Add to Bag / Remove, empty
  state with Shop button, Continue shopping.
- `#/bag` — bag lines with qty +/−, Remove, MRP savings, free-delivery
  progress, Checkout, Clear cart, Continue shopping. (Bag drawer
  removed; bag is a page.)
- `#/checkout` — address + payment form, order summary, validation,
  confirmation with trackable order ID, Track / Continue shopping,
  Back to bag. Guards: logged-out → login page (returns to checkout
  after login), unverified email → OTP tab, empty bag → bag page with
  notice, expired session → login.
- `#/track` and `#/track/<orderId>` — order tracker with timeline;
  Enter key works; Ask AI to track it kept.
- `#/login`, `#/login/signup`, `#/login/otp` — email login, signup
  (auto-switches to OTP + sends code), OTP send/resend with 30s
  countdown, Google button, Back to home. Login returns to checkout
  when that is where the shopper was headed.

Search from any page lands on `#/shop?q=…`; typing on the shop page
updates the hash with replaceState so Back is not flooded. Unknown
routes fall back to home; unknown product IDs show a not-found page
with Shop / Ask AI actions.

### New colours (previous accent removed entirely)
Minimalist premium palette, applied consistently to header, hero,
cards, filters, every page, chat and footer; no neon, no gradients:

- Ivory `#FAF8F5` / white `#FFFFFF` backgrounds
- Charcoal `#1C1B1A` text and solid primary buttons (hover `#38332E`)
- Warm tan `#B08D57` accent, sparingly: discount/savings tags with
  charcoal bold text (contrast 5.56:1 — white on tan is only 3.09:1,
  so it is never used that way), active nav underline, AI pill outline
  and dot, focus outlines, hero underline, chat avatar/status
- Stone `#F1ECE6` soft surfaces (image ground, search, footer, success)
- Warm grey `#6F6A64` secondary text (5.05:1 on ivory), line `#E7E0D6`

The old accent colour and its name occur 0 times in `widget/`
(verified by grep); the chat widget (`widget.css`) uses the same
palette. Agent-first identity kept: AI Help pill, hero example chips,
per-card "Ask AI about this shoe", SoleKart AI chat.

### Options fixed in the audit (full list in TEST_LOG.md Part 7)
Logo no longer reloads `/`; Shop now / View all navigate to the shop
page; footer category links are real `#/shop/<Category>` hrefs and
Help/Why links navigate or open chat (no dead `href="#"` anywhere);
search gained a clear (✕) button and Enter-to-shop; brand/size filter
selections no longer reset when the sidebar rebuilds; mobile category
nav is visible and scrollable instead of hidden; track input accepts
Enter; product not-found, empty-bag checkout and logged-out checkout
all land somewhere useful instead of looking dead.

Behaviour preserved: 60 shoes, filters/search (case-insensitive,
debounce, sequence guard)/sort/chips, size-required warning + shake,
real checkout validation + trackable orders, OTP flow, guest Add to
Bag with login only at checkout, agent chat + Ask AI per shoe, voice
info, language picker, Send disabled in flight, Esc closes Quick
View/filters/chat. Server/agent/auth/package untouched.
Verification in TEST_LOG.md Part 7. Honest limit: no browser
click-through was available — routing and every option were
code-audited + syntax/ID/API-checked, not clicked in a browser.

## 9. Brutalism, minimum colors (17 Dec 2026)

User direction, overriding the ivory/charcoal/tan pick: "no go for a
brutalism design / with minimum colors", plus "when i click on the
shoe why does it not show complete view of the shoe".

Palette — black, white, grey ONLY, verified by grep over `widget/`:
`#000000`, `#FFFFFF`, `#F5F5F5`, `#E5E5E5`, `#737373`. Zero tan,
ivory, charcoal warm tones, lime, teal, navy, amber or cobalt; no
gradients; remaining rgba is black overlay only (modal/filters).
Discount/savings = black tag, white monospace text. Error/size
warnings are black-on-grey, not red.

Form: 2–3px solid black borders on header, cards, buttons, inputs,
filters, page cards, chat; `border-radius:0` everywhere (grep-verified,
including inline JS strings); hard offset shadows (`4px 4px 0`,
`6px 6px 0`, `8px 8px 0`, `10px 10px 0` black/grey), no soft shadows.
Bold uppercase headlines (hero clamp 44–76px, black highlight block),
monospace labels/prices/nav/tags, underlined links, hover/active =
black/white inversion with shadow shift, never a color change.

Surfaces: white header, thick bottom border, SOLEKART uppercase
wordmark, uppercase mono nav (active = black block), bordered mono
search, black AI HELP button. Hero bordered block, mono example chips
with hard shadows, black CTA + white outlined CTA, image in 3px black
frame with 10px hard shadow. Product grid: bordered card boxes
sharing grid lines (gap 0, -3px margin collapse), image with
border-bottom, mono brand, uppercase bold name, mono price + struck
MRP + black discount tag, mono rating, size hint, underlined mono
Ask AI link, full-width black ADD TO BAG bar flush at card bottom,
wishlist heart in bordered square, Quick View black bar on hover.
Filters/sort, all pages (home/shop/category/product/wishlist/bag/
checkout/track/login), chat widget and footer (black background,
white text) use the same system.

Click-to-complete-view fix: the invisible Quick View bar
(`opacity:0`) still intercepted clicks over the bottom of the shoe
image, opening Quick View instead of the complete product page.
It is now `pointer-events:none` until card hover/focus. Whole card
(image, name, brand, price, rating, body) opens `#/product/<id>`;
card is keyboard-focusable (`role=link`, Enter/Space); wishlist
heart / Ask AI / Add to Bag / Quick View all `stopPropagation`.
Product page now explicitly shows large image, brand/category/gender,
full name, rating/reviews, price/MRP/discount, Description heading +
full description, fit note, required size selector, qty, Add to Bag,
Ask AI, wishlist save, Specifications table (brand, category, for,
material, sole, best for, colour, sizes), Delivery & returns block
(stock, delivery days, free-delivery threshold, returns, exchange,
payment), Back to shop.

Behaviour/routes preserved exactly. Verification in TEST_LOG.md
Part 8. Honest limit: no browser click-through in this task.

## §10 Agent panel redesign + one accent color (17 Dec 2026)

User: "why is our ai agent pop up so stupid looking like a add on random
web site do some research about asthetic of a website and then design
it", then "Drop minimum colors — add one accent color".

Research basis: good chat windows feel part of the product, not an ad
stapled on — quiet launcher, theme-matched fonts/colors, 360–420px wide
desktop / full-screen phone, no auto-open or pop-up greeting bubble,
header with assistant name + one line on what it handles, suggested
opening questions, compact product-card rows in answers, composer pinned
at bottom, conversation survives minimize/page change. Refined
neo-brutalism: grid order, clear hierarchy, calm readable body copy,
generous 24–32px padding, 2–4px solid black borders, hard offset shadow
with zero blur, radius 0.

What was wrong: floating "AI Help" pill + 390×560 popup, language strip
and quick-action strip always visible eating space, footnote wall, grey
bubbles with no labels/timestamps, welcome as a wall-of-text bot message,
product cards with a text "View" span, no minimize.

Panel now: quiet rectangular ASK AI launcher (mono uppercase, orange
square mark, hard shadow, no pulse/badge/auto bubble; hides while panel
open; mobile sits above the bottom bar). Panel docked right, 400px wide,
tall rail (min(720px, 100vh-48px)), white, 3px black border, 8px hard
shadow, slide-in; phone = full-screen sheet. Black header: SOLEKART AI,
mono status "ONLINE — ANSWERS FROM THE CATALOG", square LANG / CALL /
minimize / close buttons; language picker hidden until LANG tapped.
Welcome state: mono kicker, large uppercase "HOW CAN I HELP?", one calm
sentence, suggested-question chips as bordered mono tags. Messages:
15px readable body, user = black block right, agent = white block with
2px border + hard grey shadow left, mono "YOU / SOLEKART AI" label +
timestamp, 18px rhythm. Typing = mono THINKING with blinking orange
squares. Product answers: compact bordered rows, bordered thumbnail,
mono brand, uppercase name, mono price/MRP + orange discount tag, VIEW
and ADD buttons (both open the complete product page, size required,
chat closes first). Composer pinned: thick-bordered input, placeholder
"Ask about a shoe, size, order…", bordered CALL square, black SEND,
mono hint line with languages + "Talk to a human" escalation. Minimize
and close keep the conversation; reopening restores it.

One accent: safety orange #FF4D00 across storefront + agent panel; base
stays brutalist black/white/grey. Orange only where it earns attention:
discount tags/badges and savings tags, AI launcher mark + header status
square + avatar shadow, primary CTA hover/active, active nav/tab marker,
focus outlines, selected size pill, suggested-chip hover, typing
squares, hero highlight underline, timeline/delivery progress. No other
new colors, no gradients, radius 0, thick borders, hard shadows
unchanged. Widget hex list is now the previous five plus #FF4D00 only.

## §11 Black ↔ white inversion (17 Dec 2026)

User: "change black to white and white to black". Full theme inversion,
brutalism + one safety-orange accent kept. Palette mapping:
`#FFFFFF` surfaces → `#000000`; `#000000` text/borders/buttons →
`#FFFFFF`; soft surface `#F5F5F5` → `#111111`; hairlines/shadows
`#E5E5E5` → `#333333`; muted text/shadows `#737373` → `#A3A3A3`;
safety orange `#FF4D00` unchanged, and text on orange stays black
(6.31:1 vs white-on-orange ~3:1).

Result: black page/header/cards/filters/pages with white text and 2–3px
white borders, hard white/grey offset shadows, white announcement strip
and white footer with black text (true swap), white primary buttons /
ADD TO BAG bars / ASK AI launcher with black text, black secondary
buttons with white borders, orange discount tags, focus outlines,
selected size and hover states unchanged. Agent panel: black panel,
white border/shadow, white header bar with black text, user message
white block, agent message black block with white border, black chips
with white borders (orange hover), black composer input, white SEND.
Native controls render dark (`color-scheme:dark`), placeholders
`#A3A3A3` on black, selection orange with black text. Product photos
unchanged. Contrast audit of every same-rule background/text pair:
lowest 5.01:1 (disabled), all others 6.31:1–21:1; no white-on-white or
black-on-black. Radius 0, no gradients, routes/behaviour untouched.

## §12 Minimalist, white primary (17 Dec 2026)

User: "go to minimilist design and use white a primary color".
Brutalism removed entirely (thick borders, hard offset shadows, sharp
corners, mono/uppercase system) and the black↔white inversion undone.

System: white `#FFFFFF` primary background everywhere; charcoal
`#111111` text and primary buttons; `#333333` secondary text; light
grey surfaces `#F7F7F7` / `#F1F1F1`; hairline borders `#E5E5E5` 1px;
muted `#737373`. Safety orange `#FF4D00` kept only as a tiny accent
(discount %, ASK AI dot, active nav underline, focus outlines,
selected-size warning) — the user chose one accent earlier and did
not revoke it. Soft subtle shadows, rounded corners 12–20px on
cards/panel/images, pill buttons/chips/search, generous whitespace,
calm clean sans hierarchy, uppercase only for small labels
(brand, filter headings, footer headings, agent kicker).

Store: white sticky header with hairline bottom border, simple
"SoleKart" wordmark with orange dot, plain nav, rounded grey search,
black pill AI Help. Hero white and spacious, calm large headline,
black pill primary CTA + outline secondary, example chips as outline
pills, image in 20px-radius frame with soft shadow. Category tiles
rounded images, plain labels. Product cards white/borderless,
rounded image on light grey, brand small grey uppercase, name, bold
price + struck MRP + orange discount %, rating, size hint, subtle
Ask AI link, black pill Add to Bag, white circle wishlist button,
hover image zoom + Quick View bar (pointer-events fix preserved).
Filters/pages (home/shop/category/product/wishlist/bag/checkout/
track/login): white, spacious, hairline dividers, rounded inputs,
black primary / outline secondary buttons, light-grey summary and
notice surfaces, orange focus outlines. Footer light grey `#F7F7F7`,
hairline top border, plain columns.

Agent panel: quiet black pill ASK AI launcher with orange dot (no
badge/auto bubble), white 400px rounded panel (20px radius, hairline
border, soft shadow), full-screen sheet on phones, white header with
name/status and round icon buttons, calm welcome + outline suggestion
pills, light-grey agent bubbles / black user bubbles (18px radius),
compact product rows with rounded thumbnail + View/Add pills,
rounded composer with black pill Send and outline voice button.
Minimize keeps the conversation. Routes/behaviour untouched:
multi-page, shoe click complete product view, filters/search/sort/
chips, size-required, bag/checkout/track/wishlist/login OTP, agent
Ask AI/language/voice/product rows/minimize/Esc, Back, mobile.

## §13 Voice-first Ask AI popup (20 Dec 2026)

User: "when i click on Ask ai it should show pop up and should be able
to talk in natural language not talk by typing okk implement this /
i'll share gemini key to you".

Ask AI now opens the popup in VOICE mode first, not typing: big mic
button centre, "Tap and talk" prompt, language selector (English,
हिन्दी, मराठी, தமிழ், বাংলা, తెలుగు, Español), live listening pulse
ring, interim transcript shown as the user speaks. Speech-to-text is
the browser Web Speech API (`SpeechRecognition` /
`webkitSpeechRecognition`, lang en-IN / hi-IN / mr-IN / ta-IN / bn-IN /
te-IN / es-ES from the selected language). The final transcript goes
to the existing `POST /api/chat` — Gemini text brain when
`GEMINI_API_KEY` is set in `.env`, grounded rule-based fallback
otherwise — and the reply is spoken aloud with `speechSynthesis`
(sentence-chunked, matching-language voice) and shown as text with
product rows. After the reply finishes, listening restarts
automatically for a conversation loop; Stop halts mic + speech, the
mic interrupts speaking, End conversation resets to the welcome
state. Typing remains only as a small "Type instead" fallback
composer. Header status honestly shows the brain source from
`/api/health` / chat `source` (Gemini vs catalog brain, key not in
yet) without exposing keys.

Entry points: header/hero/strip/footer Ask AI and the voice button
open the voice popup; Ask AI on a shoe (card + product page) and the
size guide open it with that shoe as context ("Talking about: …",
context prepended to the first spoken question on the wire only);
hero chips, footer question links and Track-with-AI ask immediately
and speak the reply. Minimize/close/Esc stop mic + speech and keep
the conversation.

Errors never dead-end: mic permission blocked, no microphone, no
speech heard, network drop, unsupported browser (Firefox/Safari
limits) and non-secure page (voice needs HTTPS or localhost) each
show a plain-language message and reveal the typing fallback.

Honest scope: this is browser voice + Gemini TEXT brain once the key
is in `.env`. It is NOT Gemini Live natural-voice streaming; that is
the next step after the key arrives. Minimalist white design and
tiny orange accent unchanged; all store behaviour preserved.

## 14. Employee login + orders dashboard (20 Dec 2026)

User asked whether buying exists and whether staff can see purchases
through an employee login. Buying already existed (bag, checkout, order
ID, tracking, orders persisted server-side); the employee side was added:

- Route `#/employee` (+ discreet footer "Employee login" link). Logged
  out or customer session shows an employee login form; employee session
  shows the dashboard. Same minimalist white design, tiny orange accent
  only on the "Placed" status pill, mobile-usable (stats grid 4→2 cols).
- Dashboard: stats cards (total orders, revenue, orders today, waiting
  to pack), search (order ID/customer/phone/shoe), status filter, order
  cards newest-first with customer name/phone/address/city/PIN, items
  with size/qty/price, payment, delivery, total; Mark Packed/Shipped/
  Delivered and Cancel actions; Refresh; employee logout. New orders
  appear on refresh/revisit.
- Checkout now sends structured name/phone/address/city/PIN and the
  server stores line items (id/name/size/qty/price), subtotal and
  delivery fee, so the dashboard shows full detail. Older seeded orders
  render with a derived fallback view.
- Roles: `role` on the user record, in the JWT and in the public user
  payload; employee APIs check the stored record (401 logged out, 403
  customer). Seeded demo employee `employee@solekart.in` /
  `Employee1234`, created on first boot if missing, bcrypt-hashed.


## §15 Production must-haves (21 Dec 2026)

Minimalist white preserved. Storefront: stock labels on cards
(In stock / Only X left in orange / Out of stock with Add disabled),
checkout gains saved-address picker, coupon apply with live summary
discount, save-address checkbox. New `#/orders` page: order history
cards (status pill, track, buy again, request return), address book
CRUD with default badge. Employee dashboard gains tabs — Orders &
returns (return approve/reject/mark-refunded buttons, coupon +
notification lines on each order, returns-to-review and low-stock
stats), Products & stock (search, inline price/stock edit, add
product, activate/deactivate), Coupons (create/list/activate).
Mobile: existing responsive grids/forms reused.
