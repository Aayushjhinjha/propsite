const { esc } = require('./util');

const page = (title, body, { bodyClass = '', style = '' } = {}) => `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${esc(title)}</title><link rel="stylesheet" href="/static/style.css"></head>
<body class="${esc(bodyClass)}"${style ? ` style="${esc(style)}"` : ''}>${body}</body></html>`;

const csrf = (user) => `<input type="hidden" name="_csrf" value="${esc(user.csrf)}">`;

function panel(req, title, links, body) {
  const msg = req.query.msg ? `<p class="notice">${esc(req.query.msg)}</p>` : '';
  return page(title, `
  <header class="top"><b>PropSite</b><nav>${links.map(([href, label]) => `<a href="${esc(href)}">${esc(label)}</a>`).join('')}</nav>
  <form method="post" action="/logout"><button class="btn ghost">Logout</button></form></header>
  <main class="wrap"><h1>${esc(title)}</h1>${msg}${body}</main>`);
}

const field = (label, name, value = '', attrs = '') => `<label>${esc(label)}<input name="${name}" value="${esc(value)}" ${attrs}></label>`;
const select = (label, name, options, value, attrs = '') => `<label>${esc(label)}<select name="${name}" ${attrs}>${Object.entries(options)
  .map(([k, v]) => `<option value="${esc(k)}"${String(k) === String(value) ? ' selected' : ''}>${esc(v)}</option>`).join('')}</select></label>`;

module.exports = { page, panel, csrf, field, select };
