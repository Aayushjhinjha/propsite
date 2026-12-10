const { CATEGORIES } = require('./util');

let doFetch = (...a) => fetch(...a);
const configured = () => !!(process.env.WA_TOKEN && process.env.WA_PHONE_ID);

// Indian number: 10 digit ho to 91 laga do
const toWaNumber = (v) => {
  const d = String(v ?? '').replace(/\D/g, '').replace(/^0+/, '');
  return d.length === 10 ? `91${d}` : d;
};
// Template parameter mein newline/tab nahi chalta
const param = (v) => ({ type: 'text', text: String(v ?? '').replace(/\s+/g, ' ').trim().slice(0, 120) || '-' });

// WhatsApp Cloud API (Meta). Template: body mein {{1}} naam, {{2}} mobile, {{3}} property
async function notifyWhatsApp(tenant, lead, property) {
  const to = toWaNumber(tenant.alert_whatsapp);
  if (!configured() || to.length < 11) return false;
  const what = property ? `${property.title} ${property.location || ''}`.trim() : 'General enquiry';
  const res = await doFetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(process.env.WA_PHONE_ID)}/messages`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${process.env.WA_TOKEN}` },
    body: JSON.stringify({ messaging_product: 'whatsapp', to, type: 'template', template: {
      name: process.env.WA_TEMPLATE || 'new_lead', language: { code: process.env.WA_LANG || 'en' },
      components: [{ type: 'body', parameters: [param(lead.name), param(lead.phone), param(what)] }] } }),
    signal: AbortSignal.timeout(15000),
  });
  if (!res.ok) throw new Error(`WhatsApp API ${res.status}`);
  return true;
}

// Client ko wapas WhatsApp karne ka link (free, kisi API ki zaroorat nahi)
function replyLink(tenant, lead, propertyTitle) {
  const about = propertyTitle ? ` "${propertyTitle}" ke baare mein` : '';
  const text = `Namaste ${lead.name}, main ${tenant.name} se bol raha hoon. Aapne${about} enquiry ki thi. Main aapki kaise madad kar sakta hoon?`;
  return `https://wa.me/${toWaNumber(lead.phone)}?text=${encodeURIComponent(text)}`;
}

module.exports = { notifyWhatsApp, replyLink, toWaNumber, configured, _setFetch: (f) => { doFetch = f || ((...a) => fetch(...a)); } };
