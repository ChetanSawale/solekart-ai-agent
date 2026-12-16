// routes/twilio-voice.js — Twilio Voice webhook skeleton (no credentials in code).
//
// How a real call works:
//   1. Customer dials your Twilio number.
//   2. Twilio POSTs to /voice. We answer with TwiML: a greeting + <Gather>
//      that records the caller's speech and sends it to /voice/respond.
//   3. Twilio converts speech to text (its own STT) and POSTs SpeechResult.
//   4. We run the SAME agent as the chat widget (lib/agent.js) on that text
//      and reply with <Say> + another <Gather>, so the conversation continues.
//   5. If the agent escalates (intent = human), we <Dial> a human number.
//
// Setup (needs your Twilio credits — nothing to do in code):
//   1. In Twilio Console, buy / use a phone number.
//   2. Set its Voice webhook to:  https://<your-public-url>/voice   (POST)
//      Use ngrok / Render to expose localhost while testing (see
//      LIVE_WIRING_PLAN.md for the exact steps).
//   3. Set env vars: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER.
//      (Optional: HUMAN_SUPPORT_NUMBER — the number <Dial> calls on escalation.)
//   4. Call the Twilio number and talk. No LLM key is needed for the MVP;
//      the rule-based agent answers from the shoe catalog. With
//      GEMINI_API_KEY set, the same live brain (answerQueryLive) answers
//      the call, in the caller's language.
//
// This file builds TwiML by hand (plain XML strings) so no `twilio` npm
// package is needed for inbound calls. It never makes an outbound Twilio
// API call. The `twilio` package is only needed for request-signature
// validation below (optional — see verifyTwilio).

const express = require('express');
const router = express.Router();
const { answerQueryLive, loadJson } = require('../lib/agent');

// --- Twilio request-signature validation (optional, off without keys) ---
// When TWILIO_AUTH_TOKEN is set AND the `twilio` package is installed
// (`npm install twilio`), every webhook request is checked against
// Twilio's X-Twilio-Signature header and rejected with 403 if it is not
// really from Twilio. With no token set (local / curl testing) this is a
// no-op, so existing tests keep passing. server.js sets `trust proxy` so
// the URL Twilio signed (the public ngrok/Render URL) matches what we see.
let validateRequest = null;
try { validateRequest = require('twilio').validateRequest; } catch { /* twilio package not installed — validation stays off */ }
let warnedNoTwilioPkg = false;
function verifyTwilio(req, res, next) {
  const token = process.env.TWILIO_AUTH_TOKEN;
  if (!token) return next();
  if (!validateRequest) {
    if (!warnedNoTwilioPkg) {
      warnedNoTwilioPkg = true;
      console.warn('[voice] TWILIO_AUTH_TOKEN is set but the twilio package is not installed — signature validation is OFF. Run: npm install twilio');
    }
    return next();
  }
  const signature = req.headers['x-twilio-signature'] || '';
  const url = `${req.protocol}://${req.get('host')}${req.originalUrl}`;
  if (!validateRequest(token, signature, url, req.body || {})) {
    return res.status(403).send('Twilio signature validation failed.');
  }
  next();
}
router.use(verifyTwilio);

// Escape text so it is safe inside TwiML XML.
function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
// Twilio language codes for the agent's detected language. Polly.Aditi
// speaks en-IN and hi-IN; for other languages the voice attribute is
// dropped and Twilio uses its default voice for that language.
const VOICE_LANG = { hi: 'hi-IN', mr: 'mr-IN', ta: 'ta-IN', bn: 'bn-IN', te: 'te-IN', es: 'es-ES' };
function say(text, lang) {
  const l = VOICE_LANG[lang] || 'en-IN';
  const voice = (l === 'en-IN' || l === 'hi-IN') ? ' voice="Polly.Aditi"' : '';
  return `<Say${voice} language="${l}">${esc(text)}</Say>`;
}
function gather(prompt, lang) {
  // input="speech" = Twilio STT. First turn is en-IN (understands Indian
  // English + Hindi mix); later turns use the caller's detected language.
  const l = VOICE_LANG[lang] || 'en-IN';
  return `<Gather input="speech" action="/voice/respond" method="POST" language="${l}" speechTimeout="auto">${say(prompt, lang)}</Gather>`;
}

// POST /voice — first thing the caller hears.
router.post('/voice', (req, res) => {
  const twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    gather('Hello, welcome to ShoeStore support. Tell me which shoe you need help with, or say track my order, return, or refund.') +
    `</Response>`;
  res.type('text/xml').send(twiml);
});

// POST /voice/respond — Twilio sends SpeechResult here after the caller speaks.
// Async: uses the same live brain as chat (answerQueryLive) — rule-based
// with no keys, Gemini rewrite when GEMINI_API_KEY is set. The spoken reply
// then continues in the caller's detected language (answer.language).
router.post('/voice/respond', async (req, res) => {
  const heard = (req.body && req.body.SpeechResult) || '';
  let twiml;
  if (!heard.trim()) {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>` +
      gather('Sorry, I did not hear you. Please say it again — for example, recommend shoes for running.') +
      `</Response>`;
    return res.type('text/xml').send(twiml);
  }
  const answer = await answerQueryLive(heard, {
    products: loadJson('products.json'),
    orders: loadJson('orders.json'),
    policies: loadJson('policies.json'),
  });
  const lang = answer.language || 'en';
  // Keep the spoken reply short: first 2 lines of the chat reply (voice callers hate long lists).
  const spoken = answer.reply.split('\n').filter(Boolean).slice(0, 4).join(' ');
  if (answer.escalate && process.env.HUMAN_SUPPORT_NUMBER) {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>${say('Connecting you to a human support agent now.', lang)}<Dial>${esc(process.env.HUMAN_SUPPORT_NUMBER)}</Dial></Response>`;
  } else if (answer.escalate) {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>${say(answer.reply, lang)}${gather('Is there anything else I can help with?', lang)}</Response>`;
  } else {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>${say(spoken, lang)}${gather('Is there anything else I can help with? Say yes to continue, or no to end the call.', lang)}</Response>`;
  }
  res.type('text/xml').send(twiml);
});

module.exports = router;
