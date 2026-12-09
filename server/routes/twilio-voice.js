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
//      Use ngrok / Render to expose localhost while testing.
//   3. Set env vars: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_PHONE_NUMBER.
//      (Optional: HUMAN_SUPPORT_NUMBER — the number <Dial> calls on escalation.)
//   4. Call the Twilio number and talk. No LLM key is needed for the MVP;
//      the rule-based agent answers from the shoe catalog.
//
// This file builds TwiML by hand (plain XML strings) so no `twilio` npm
// package is needed. It never makes an outbound Twilio API call.

const express = require('express');
const router = express.Router();
const { answerQuery, loadJson } = require('../lib/agent');

// Escape text so it is safe inside TwiML XML.
function esc(s) {
  return String(s || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}
function say(text) {
  return `<Say voice="Polly.Aditi" language="en-IN">${esc(text)}</Say>`;
}
function gather(prompt) {
  // input="speech" = Twilio STT. language en-IN understands Indian English + Hindi mix.
  return `<Gather input="speech" action="/voice/respond" method="POST" language="en-IN" speechTimeout="auto">${say(prompt)}</Gather>`;
}

// POST /voice — first thing the caller hears.
router.post('/voice', (req, res) => {
  const twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>` +
    gather('Hello, welcome to ShoeStore support. Tell me which shoe you need help with, or say track my order, return, or refund.') +
    `</Response>`;
  res.type('text/xml').send(twiml);
});

// POST /voice/respond — Twilio sends SpeechResult here after the caller speaks.
router.post('/voice/respond', (req, res) => {
  const heard = (req.body && req.body.SpeechResult) || '';
  let twiml;
  if (!heard.trim()) {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>` +
      gather('Sorry, I did not hear you. Please say it again — for example, recommend shoes for running.') +
      `</Response>`;
    return res.type('text/xml').send(twiml);
  }
  const answer = answerQuery(heard, {
    products: loadJson('products.json'),
    orders: loadJson('orders.json'),
    policies: loadJson('policies.json'),
  });
  // Keep the spoken reply short: first 2 lines of the chat reply (voice callers hate long lists).
  const spoken = answer.reply.split('\n').filter(Boolean).slice(0, 4).join(' ');
  if (answer.escalate && process.env.HUMAN_SUPPORT_NUMBER) {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>${say('Connecting you to a human support agent now.')}<Dial>${esc(process.env.HUMAN_SUPPORT_NUMBER)}</Dial></Response>`;
  } else if (answer.escalate) {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>${say(answer.reply)}${gather('Is there anything else I can help with?')}</Response>`;
  } else {
    twiml = `<?xml version="1.0" encoding="UTF-8"?><Response>${say(spoken)}${gather('Is there anything else I can help with? Say yes to continue, or no to end the call.')}</Response>`;
  }
  res.type('text/xml').send(twiml);
});

module.exports = router;
