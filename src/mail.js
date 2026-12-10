const nodemailer = require('nodemailer');
const { CATEGORIES } = require('./util');

let transport;
const configured = () => !!(process.env.SMTP_HOST && process.env.SMTP_USER && process.env.SMTP_PASS);
function getTransport() {
  if (transport) return transport;
  if (!configured()) return null;
  const port = Number(process.env.SMTP_PORT) || 587;
  transport = nodemailer.createTransport({ host: process.env.SMTP_HOST, port, secure: port === 465,
    auth: { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }, connectionTimeout: 10000, socketTimeout: 15000 });
  return transport;
}
const oneLine = (v) => String(v ?? '').replace(/[\r\n]+/g, ' ').trim();

// Lead aate hi builder ko email. Fail ho to enquiry par koi asar nahi.
async function notifyLead(tenant, lead, property) {
  const to = oneLine(tenant.alert_email);
  const t = getTransport();
  if (!to || !t) return false;
  const what = property ? `${property.title} (${CATEGORIES[property.category]?.label || ''}, ${property.location || ''})` : 'General enquiry';
  const text = [`New enquiry on the ${tenant.name} website.`, '', `Name: ${lead.name}`, `Mobile: ${lead.phone}`,
    `Property: ${what}`, `Message: ${lead.message || '-'}`, '', 'Call soon: the first to respond usually wins the deal.'].join('\n');
  await t.sendMail({ from: process.env.MAIL_FROM || process.env.SMTP_USER, to, subject: oneLine(`New enquiry: ${lead.name} (${lead.phone})`), text });
  return true;
}

module.exports = { notifyLead, configured, _setTransport: (x) => { transport = x; } };
