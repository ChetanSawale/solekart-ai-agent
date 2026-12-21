// notify.js — email (SendGrid) + SMS (Twilio) notifications, env-gated.
//
// Live when configured:
//   SENDGRID_API_KEY + EMAIL_FROM  (EMAIL_FROM must be a verified sender
//     in SendGrid, e.g. chetansawale29@gmail.com)
//   TWILIO_ACCOUNT_SID + TWILIO_AUTH_TOKEN + TWILIO_PHONE_NUMBER
// Unconfigured: every attempt is recorded as { status:'skipped',
// reason:'... not configured' } on the order — honest, never silent,
// and checkout/status changes NEVER fail because a notification did.
//
// SENDGRID_API_BASE / TWILIO_API_BASE exist only so tests can point at a
// local mock server; leave them unset in production.

const SENDGRID_BASE = () => process.env.SENDGRID_API_BASE || 'https://api.sendgrid.com';
const TWILIO_BASE = () => process.env.TWILIO_API_BASE || 'https://api.twilio.com';

const emailConfigured = () => Boolean(process.env.SENDGRID_API_KEY && process.env.EMAIL_FROM);
const smsConfigured = () => Boolean(
  process.env.TWILIO_ACCOUNT_SID && process.env.TWILIO_AUTH_TOKEN && process.env.TWILIO_PHONE_NUMBER);
const employeeEmail = () => process.env.EMPLOYEE_EMAIL || 'employee@solekart.in';

function buildSendGridPayload({ to, subject, text }) {
  return {
    personalizations: [{ to: [{ email: to }] }],
    from: { email: process.env.EMAIL_FROM, name: 'SoleKart' },
    subject,
    content: [{ type: 'text/plain', value: text }],
  };
}

async function fetchWithTimeout(url, opts, ms = 10000) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), ms);
  try { return await fetch(url, { ...opts, signal: ctrl.signal }); }
  finally { clearTimeout(t); }
}

async function sendEmail({ to, subject, text }) {
  if (!emailConfigured()) return { status: 'skipped', reason: 'SendGrid not configured (SENDGRID_API_KEY/EMAIL_FROM)' };
  if (!to) return { status: 'skipped', reason: 'no recipient email' };
  try {
    const r = await fetchWithTimeout(`${SENDGRID_BASE()}/v3/mail/send`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.SENDGRID_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(buildSendGridPayload({ to, subject, text })),
    });
    if (r.status >= 200 && r.status < 300) return { status: 'sent' };
    const body = await r.text().catch(() => '');
    return { status: 'failed', reason: `SendGrid HTTP ${r.status}: ${body.slice(0, 200)}` };
  } catch (e) {
    return { status: 'failed', reason: `SendGrid request failed: ${e.message}` };
  }
}

function normalizePhone(phone) {
  const digits = String(phone || '').replace(/\D/g, '');
  if (digits.length === 10) return '+91' + digits;
  if (digits.length === 12 && digits.startsWith('91')) return '+' + digits;
  if (String(phone || '').trim().startsWith('+') && digits.length >= 11) return '+' + digits;
  return null;
}

async function sendSms({ to, text }) {
  if (!smsConfigured()) return { status: 'skipped', reason: 'Twilio not configured (TWILIO_ACCOUNT_SID/AUTH_TOKEN/PHONE_NUMBER)' };
  const dest = normalizePhone(to);
  if (!dest) return { status: 'skipped', reason: 'no valid customer phone' };
  try {
    const sid = process.env.TWILIO_ACCOUNT_SID;
    const auth = Buffer.from(`${sid}:${process.env.TWILIO_AUTH_TOKEN}`).toString('base64');
    const r = await fetchWithTimeout(`${TWILIO_BASE()}/2010-04-01/Accounts/${sid}/Messages.json`, {
      method: 'POST',
      headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ To: dest, From: process.env.TWILIO_PHONE_NUMBER, Body: text }),
    });
    if (r.status >= 200 && r.status < 300) return { status: 'sent' };
    const body = await r.text().catch(() => '');
    return { status: 'failed', reason: `Twilio HTTP ${r.status}: ${body.slice(0, 200)}` };
  } catch (e) {
    return { status: 'failed', reason: `Twilio request failed: ${e.message}` };
  }
}

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN');
function orderLines(order) {
  return (order.itemNames || []).join(', ') || (order.items || []).join(', ');
}

const EVENTS = {
  placed: (o) => ({
    subject: `SoleKart order ${o.id} confirmed`,
    customer: `Hi ${o.customer || 'there'}, your SoleKart order ${o.id} is confirmed.\nItems: ${orderLines(o)}\nTotal: ${inr(o.total)} (${o.payment || 'COD'})\nTrack it anytime with order ID ${o.id}.`,
    employee: `New SoleKart order ${o.id}: ${orderLines(o)} — ${inr(o.total)} (${o.payment || 'COD'}), customer ${o.customer || ''} ${o.phone || ''}, ${o.city || ''} ${o.pin || ''}.`,
    sms: `SoleKart: order ${o.id} confirmed, total ${inr(o.total)}. Track with ID ${o.id}.`,
  }),
  status: (o) => ({
    subject: `SoleKart order ${o.id} is now ${o.status}`,
    customer: `Hi ${o.customer || 'there'}, your SoleKart order ${o.id} is now: ${o.status}.\n${o.tracking || ''}`,
    employee: `SoleKart order ${o.id} moved to ${o.status}.`,
    sms: `SoleKart: order ${o.id} is now ${o.status}.`,
  }),
  returnRequested: (o) => ({
    subject: `Return requested for SoleKart order ${o.id}`,
    customer: `Hi ${o.customer || 'there'}, we received your return request for order ${o.id}. Our team will review it and update you.`,
    employee: `Return requested for order ${o.id} (${orderLines(o)}). Reason: ${(o.returnRequest || {}).reason || '—'}. Review it in the employee dashboard.`,
    sms: `SoleKart: return request received for order ${o.id}. We will update you soon.`,
  }),
  returnDecided: (o) => ({
    subject: `Return update for SoleKart order ${o.id}`,
    customer: `Hi ${o.customer || 'there'}, your return for order ${o.id} is ${(o.returnRequest || {}).status || 'updated'}. Refund status: ${o.refundStatus || '—'}.`,
    employee: `Return for order ${o.id} is now ${(o.returnRequest || {}).status}; refund status ${o.refundStatus || '—'}.`,
    sms: `SoleKart: return for order ${o.id} is ${(o.returnRequest || {}).status || 'updated'}; refund ${o.refundStatus || 'pending'}.`,
  }),
};

// Fire all channels for an order event, append results to
// order.notifications, and return them. Never throws.
async function notifyOrderEvent(order, event) {
  const tpl = EVENTS[event];
  if (!tpl) return [];
  const msg = tpl(order);
  const attempts = [
    { channel: 'email', to: order.customerEmail || '', run: () => sendEmail({ to: order.customerEmail, subject: msg.subject, text: msg.customer }) },
    { channel: 'email-employee', to: employeeEmail(), run: () => sendEmail({ to: employeeEmail(), subject: msg.subject, text: msg.employee }) },
    { channel: 'sms', to: order.phone || '', run: () => sendSms({ to: order.phone, text: msg.sms }) },
  ];
  const results = [];
  for (const a of attempts) {
    let r;
    try { r = await a.run(); } catch (e) { r = { status: 'failed', reason: e.message }; }
    results.push({ event, channel: a.channel, to: a.to, status: r.status, ...(r.reason ? { reason: r.reason } : {}), at: new Date().toISOString() });
  }
  order.notifications = [...(order.notifications || []), ...results];
  return results;
}

module.exports = {
  sendEmail, sendSms, notifyOrderEvent, buildSendGridPayload, normalizePhone,
  emailConfigured, smsConfigured, employeeEmail,
};
