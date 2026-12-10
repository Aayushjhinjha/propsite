const { esc } = require('./util');

const page = (title, body, { bodyClass = '', style = '' } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin><link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Anek+Latin:wdth,wght@75..125,500..800&family=Hind:wght@400;500;600;700&display=swap">
<link rel="stylesheet" href="/static/style.css"></head>
<body class="${esc(bodyClass)}"${style ? ` style="${esc(style)}"` : ''}>${body}</body></html>`;

const csrf = (user) => `<input type="hidden" name="_csrf" value="${esc(user.csrf)}">`;

function isHere(req, href) {
  const here = req.originalUrl.split('?')[0].replace(/\/$/, '');
  return href === '/panel' || href === '/admin' ? here === href : here.startsWith(href);
}

function panel(req, title, links, body) {
  const msg = req.query.msg ? `<p class="notice">${esc(req.query.msg)}</p>` : '';
  return page(title, `
  <header class="top"><b>PropSite</b><nav>${links.map(([href, label]) => `<a href="${esc(href)}"${isHere(req, href) ? ' aria-current="page"' : ''}>${esc(label)}</a>`).join('')}</nav>
  <form method="post" action="/logout"><button class="btn ghost">Logout</button></form></header>
  <main class="wrap"><h1>${esc(title)}</h1>${msg}${body}</main>`);
}

const field = (label, name, value = '', attrs = '') => `<label>${esc(label)}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select = (label, name, options, value, attrs = '') => `<label>${esc(label)}<select name="${name}" ${attrs}>${Object.entries(options)
  .map(([k, v]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;

module.exports = { page, panel, csrf, field, select };
