const { CATEGORIES, money } = require('./util');

async function ask(prompt) {
  const res = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01' },
    body: JSON.stringify({ model: process.env.AI_MODEL || 'claude-haiku-5-5', max_tokens: 700, messages: [{ role: 'user', content: prompt }] }),
    signal: AbortSignal.timeout(30000),
  });
  if (!res.ok) throw new Error(`AI API error ${res.status}`);
  const data = await res.json();
  return data.content.filter((b) => b.type === 'text').map((b) => b.text).join('').trim();
}

const RULES = 'Use only the facts given. Do not invent amenities, distances, approvals, RERA numbers or price promises. Plain text, no markdown.';

function basicDescription(p) {
  const label = CATEGORIES[p.category]?.label || 'Property';
  const facts = [p.area && `Area: ${p.area}`, p.bedrooms && `${p.bedrooms} BHK / rooms`, p.furnishing && `Furnishing: ${p.furnishing}`,
    p.pg_for && `PG for: ${p.pg_for}`, p.price && `Price: ${money(p.price, p.category)}`].filter(Boolean);
  return `${p.title || label} - ${label}${p.location ? ` in ${p.location}` : ''}. ${facts.join('. ')}${facts.length ? '. ' : ''}Site visit aur poori jaankari ke liye sampark karein.`;
}

async function describeProperty(p) {
  if (!process.env.ANTHROPIC_API_KEY) return { text: basicDescription(p), ai: false };
  const facts = JSON.stringify({ type: CATEGORIES[p.category]?.label, title: p.title, location: p.location, area: p.area,
    rooms: p.bedrooms, furnishing: p.furnishing, pg_for: p.pg_for, price: money(p.price, p.category) });
  return { text: await ask(`Write a 70-110 word property listing description in simple English for Indian buyers. ${RULES}\nFacts: ${facts}`), ai: true };
}

async function siteContent(t) {
  const basic = {
    hero_title: `${t.city ? `${t.city} mein ` : ''}apni sahi property dhoondhein`,
    tagline: `${t.name} - plot, flat, building aur PG, ek hi jagah`,
    about: `${t.name}${t.city ? ` ${t.city} mein` : ''} property kharidne, bechne aur kiraye par lene mein madad karta hai. Apni zaroorat batayein, hum sahi option dikhayenge.`,
  };
  if (!process.env.ANTHROPIC_API_KEY) return { ...basic, ai: false };
  const out = await ask(`Write website copy for an Indian real estate business. ${RULES}\nBusiness: ${JSON.stringify({ name: t.name, city: t.city })}\nReply with JSON only: {"hero_title": "max 8 words", "tagline": "max 14 words", "about": "50-80 words"}`);
  const json = JSON.parse(out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1));
  return { hero_title: String(json.hero_title || basic.hero_title), tagline: String(json.tagline || basic.tagline), about: String(json.about || basic.about), ai: true };
}

module.exports = { describeProperty, siteContent };
