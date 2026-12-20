# Live Wiring Plan — Gemini + Twilio for the SoleKart Support AI Agent

Prepared 11 Dec 2026. **Status: scaffolded, no keys yet.** There is no `.env` in
the repo, no key value anywhere in the code, and nothing is committed or pushed
from this work. With no keys present the server behaves exactly as before:
rule-based chat, hand-built TwiML voice, demo auth.

The one thing this scaffolding found and fixed first: **the server never
loaded `.env` at all** — there was no `dotenv` dependency and no
`require('dotenv')` call, so a `GEMINI_API_KEY` in `.env` would have been
silently ignored. `server.js` now loads it (guarded — see §4).

---

## 1. Gemini as the agent brain

### Design: Gemini rewrites, it never retrieves

The rule-based engine in `server/lib/agent.js` keeps doing all grounding:

1. `detectLanguage()` — en / hi / mr / ta / bn / te / es.
2. `detectIntent()` — product / recommend / compare / size / order / return /
   refund / delivery / payment / human / greeting.
3. `findProducts()` — keyword match against the 60-shoe catalog, top 3.
4. Order lookup in `orders.json`, policy text from `policies.json`.

Gemini only gets what the rule engine already matched, and rewrites it in
natural language. That is the whole anti-hallucination design:

- Gemini sees **at most 3 matched products** (id, name, brand, price, MRP,
  rating, sizes, stock, delivery days, return days, best-for, description) —
  never the full 60-shoe catalog, so it cannot wander off to shoes the
  customer did not ask about.
- It sees the **policy strings relevant to the query** (returns, refunds,
  shipping, payment, size guide, exchange) and, for order queries, the one
  matched order.
- The prompt (`buildPrompt()` in `server/lib/gemini.js`) instructs it to keep
  every fact exactly as given, to reply in the customer's detected language,
  to stay under ~120 words, and — if the context does not contain the answer
  — to say so and offer a human instead of guessing.
- The rule-based reply is passed in the prompt as the fact-checked baseline:
  Gemini rephrases it, it does not replace its facts.

### Where Gemini is NOT used (deliberate)

- **Unknown queries still escalate.** `answerQueryLive()` only calls Gemini
  when the rule engine did not escalate. With no matched product there is
  nothing grounded to rewrite, so asking Gemini would be asking it to guess.
  A later Phase 2 (semantic search over the full catalog) could let Gemini
  handle free-form unknowns — that needs embeddings + a vector store and is
  out of scope for this wiring.
- **Greeting and human-handoff intents are not rewritten** — fixed flows,
  no value in an LLM round-trip.
- **Voice escalation still dials a human** (`HUMAN_SUPPORT_NUMBER`) when set.

### Fallback — every failure returns the rule-based reply

`rewriteReply()` in `server/lib/gemini.js` returns `null` on **any** failure
and the caller uses the rule-based answer unchanged:

| Failure | Behaviour |
|---|---|
| `GEMINI_API_KEY` missing / empty | `isGeminiConfigured()` is false; no network call is made at all |
| `@google/genai` not installed | lazy `require` inside `try/catch` → `null` + console warning |
| Network error / API error (e.g. bad key → 401) | caught → `null`, warning logged |
| Call slower than 15 s | `AbortController` cancels the request (not just a race timeout — a bare race left the HTTP request dangling and kept one-shot test scripts alive for minutes) → `null` |
| Empty reply from the model | `null` |

The response carries a `source` field so you can verify which brain
answered: `"source": "gemini"` or `"source": "rule-based"`.
`GET /api/health` also reports `llm` and `geminiConfigured`.

### Package and env vars

- **Package:** `@google/genai` (current SDK — the old `@google/generative-ai`
  was deprecated 30 Nov 2025). Installed: **v3.9.0**. Also installed:
  `dotenv` **v18.0.10** (loads `.env`).
- **Env vars** (`.env.example` updated; all values empty, no keys in repo):
  - `GEMINI_API_KEY=` — from Google AI Studio. Reuse the WardWatch key if
    he already has one; do not make a second one.
  - `GEMINI_MODEL=gemini-3.5-flash` — optional, this is the default.
  - `OPENAI_API_KEY=` — optional backup brain, not wired yet (see TODOs).

### Exact install (already done in this scaffold)

```bash
cd ~/workspace/support-ai-agent
npm install @google/genai dotenv
```

No further install is needed for Gemini. Do **not** run `npm install` with
any key — packages never need keys.

---

## 2. Twilio live voice

### What the existing webhook already does

`server/routes/twilio-voice.js` builds TwiML by hand (plain XML strings, no
`twilio` npm package needed for inbound calls):

1. Customer dials the Twilio number → Twilio `POST /voice` → we answer with
   `<Gather input="speech">` (Twilio's own speech-to-text) + greeting.
2. Caller speaks → Twilio `POST /voice/respond` with `SpeechResult` → the
   **same agent as chat** answers → reply as `<Say>` + another `<Gather>`,
   so the conversation continues turn by turn.
3. If the agent escalates and `HUMAN_SUPPORT_NUMBER` is set, we `<Dial>` a
   human; otherwise the agent offers a human and keeps listening.

No credentials are needed to run this locally — it was already tested with
`curl` returning valid TwiML.

### What changed in this scaffold

- **`/voice/respond` is now async and uses the live brain**
  (`answerQueryLive`). With no key it answers rule-based, exactly as before;
  with `GEMINI_API_KEY` set, the spoken reply is the Gemini rewrite.
- **Language-aware voice.** The first turn is `en-IN` (understands Indian
  English + Hindi mix). From the second turn on, `<Say>` and `<Gather>` use
  the caller's detected language (`hi` → `hi-IN`, `mr` → `mr-IN`,
  `ta` → `ta-IN`, `bn` → `bn-IN`, `te` → `te-IN`, `es` → `es-ES`),
  falling back to `en-IN`. Voice `Polly.Aditi` is used for `en-IN`/`hi-IN`;
  other languages use Twilio's default voice for that language.
  **Needs a real-call check:** non-Hindi voices have not been heard yet —
  verify on the first live call that Marathi/Tamil sound right, and switch
  the voice if Twilio's default is poor.
- **Request-signature validation (env-gated).** When `TWILIO_AUTH_TOKEN` is
  set **and** the `twilio` package is installed, every webhook request is
  checked against Twilio's `X-Twilio-Signature` header and rejected with
  403 if it is not really from Twilio. With no token set (local / curl
  testing) it is a no-op, so existing tests keep passing. `server.js` now
  sets `app.set('trust proxy', true)` so the URL Twilio signed (the public
  ngrok/Render URL) matches what the server sees.
- **Spoken replies stay short** — first 4 lines of the chat reply only.
  Voice callers hate long lists; full product details stay in the chat
  widget.

### What a real phone call needs (key time, nothing to change in code)

1. **Twilio account + number** (he has Twilio credits): in Twilio Console,
   buy/use a phone number.
2. **Public URL** — Twilio cannot call `localhost`. While testing:
   ```bash
   ngrok http 3000
   # note the https URL, e.g. https://xxxx.ngrok-free.app
   ```
   For something permanent, deploy the backend (Render — see TODOs) and use
   that URL instead of ngrok.
3. **Webhook config** — in Twilio Console, on the phone number, set the
   Voice webhook (POST) to `https://<your-public-url>/voice`.
   A `GET` on that URL is not a call; Twilio always POSTs.
4. **`.env` values**: `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`,
   `TWILIO_PHONE_NUMBER` (the number customers dial), and optionally
   `HUMAN_SUPPORT_NUMBER` (where escalated calls are dialled).
5. **Call the number and talk.** Test in this order: English product
   question → Hindi question → "track my order ORD1002" → an unknown
   question (must offer a human, not guess) → "talk to a human" (must dial
   `HUMAN_SUPPORT_NUMBER` if set).
6. **Optional, for production:** `npm install twilio` — enables the
   signature validation above, and is the package for outbound calls / SMS
   later. Not required for inbound voice.

### What still needs a real Twilio number + SID/token

- Receiving a real call at all (webhook + number).
- Signature validation (needs `TWILIO_AUTH_TOKEN` + `twilio` package).
- Outbound calls / SMS OTP via Twilio Verify (not built yet — see TODOs).

---

## 3. Test checklist — run once keys are in `.env`

Setup:

```bash
cd ~/workspace/support-ai-agent
cp .env.example .env          # then fill in GEMINI_API_KEY + Twilio values (never commit .env)
npm install                    # already done in the scaffold; no-op if done
npm run dev                    # http://localhost:3000
```

### A. Gemini (chat) — no phone needed

```bash
curl -s http://localhost:3000/api/health
# expect: "llm":"gemini", "geminiConfigured":true

# 1. Free-form query, Hindi — reply must be natural Hindi, facts intact, source gemini
curl -s -X POST http://localhost:3000/api/chat -H 'Content-Type: application/json' \
  -d '{"message":"मुझे running के लिए अच्छे जूते चाहिए, बजट 5000"}'

# 2. Same, Marathi
curl -s -X POST http://localhost:3000/api/chat -H 'Content-Type: application/json' \
  -d '{"message":"मला gym साठी शूज सुचवा"}'

# 3. Compare two shoes — both prices/names must match the catalog exactly
curl -s -X POST http://localhost:3000/api/chat -H 'Content-Type: application/json' \
  -d '{"message":"compare Air Zoom Runner and Ignite Speed"}'

# 4. Size help, wide feet
curl -s -X POST http://localhost:3000/api/chat -H 'Content-Type: application/json' \
  -d '{"message":"I have wide feet, what size should I take in running shoes?"}'

# 5. Unknown query — MUST escalate, must NOT invent a product, source must be rule-based
curl -s -X POST http://localhost:3000/api/chat -H 'Content-Type: application/json' \
  -d '{"message":"purple unicorn shoes"}'
# expect: "escalate":true, "source":"rule-based"

# 6. Order tracking through Gemini path — order facts must be exact
curl -s -X POST http://localhost:3000/api/chat -H 'Content-Type: application/json' \
  -d '{"message":"track my order ORD1002"}'

# 7. Kill-switch test — stop the server, remove GEMINI_API_KEY from .env, restart:
#    /api/health must say "llm":"rule-based" and every query above must still
#    answer correctly from the rule engine (proves the fallback).
```

### B. Twilio (voice) — real phone call

```bash
# 1. Webhook still answers without a signature (local check):
curl -s -X POST http://localhost:3000/voice -d ''
# expect: 200, TwiML with <Gather input="speech" language="en-IN">

# 2. Expose + configure (see §2): ngrok http 3000, set the number's Voice
#    webhook to https://<public-url>/voice, fill in the Twilio .env values, restart.
# 3. Call the Twilio number from a phone and check, in order:
#    - English product question → short spoken answer, correct price
#    - Hindi question → reply spoken in Hindi (hi-IN)
#    - "Track my order ORD1002" → spoken status matches the order
#    - Unknown question → offers a human, does not invent a product
#    - "Talk to a human" → dials HUMAN_SUPPORT_NUMBER (if set)
# 4. In the Twilio Console call logs, confirm no errors and check the
#    request inspector for the webhook calls.
```

### C. Regression (no keys) — already run in this scaffold, re-run after any change

```bash
node --check server/lib/gemini.js server/lib/agent.js server/server.js server/routes/twilio-voice.js
PORT=3104 DEMO_MODE=true JWT_SECRET=test-secret node server/server.js
curl -s http://localhost:3104/api/health   # llm: rule-based, 60 products, 5 orders
# chat: recommend / Hindi / unknown-escalates / order ORD1002 — all source rule-based
# voice: POST /voice and POST /voice/respond (SpeechResult=...) — 200 TwiML
```

---

## 4. What was scaffolded vs. deliberately left for key time

### Scaffolded now (verified with no keys — see TEST_LOG.md Part 4)

| File | Change |
|---|---|
| `server/lib/gemini.js` (new, ~140 lines) | `isGeminiConfigured()`, `geminiModel()`, `buildPrompt()`, `rewriteReply()` — lazy SDK load, 15 s abort, `null` on any failure |
| `server/lib/agent.js` | `answerQueryLive()` — grounding first, Gemini rewrite only when safe; `source` field; TODO comment updated |
| `server/server.js` | guarded `dotenv` load (fixes `.env` being ignored), `trust proxy`, async `/api/chat`, health `llm`/`geminiConfigured`, startup brain log |
| `server/routes/twilio-voice.js` | async live brain, language-aware `<Say>`/`<Gather>`, env-gated signature-validation stub |
| `.env.example` | `GEMINI_MODEL`, `HUMAN_SUPPORT_NUMBER`, dotenv note — values empty |
| `package.json` / `package-lock.json` | `@google/genai@3.9.0`, `dotenv@18.0.10` installed |

### Deliberately left for key time (TODOs, not applied)

- **Real Gemini verification** — needs a real key; dummy-key test only
  proves the failure fallback (see TEST_LOG.md Part 4).
- **Real Twilio call** — needs a Twilio number + public URL (ngrok/Render);
  voice was tested with `curl` only, not a phone.
- **Non-Hindi voice check** — Marathi/Tamil/etc. `<Say>` voices unheard;
  verify on the first live call.
- **OpenAI backup brain** (`OPENAI_API_KEY`) — env var exists, not wired;
  add only if Gemini proves unreliable.
- **SendGrid real OTP email** — `auth.js` still has the SendGrid TODO;
  OTP is demo-mode only until `SENDGRID_API_KEY` is set.
- **Render deployment / permanent public URL** — ngrok is fine for the
  first live call; a deployed backend is the permanent fix.
- **MongoDB instead of JSON files** — out of scope for this wiring.
- **RAG Phase 2** (semantic search so Gemini can handle free-form unknowns
  instead of escalating) — needs embeddings + a store; not started.
- **`npm install twilio`** — optional; only needed for signature
  validation and outbound calls/SMS. Deliberately not installed yet so the
  diff stays minimal and the server has no new hard dependency.
