import { mountShell, applyI18n, $, orders, esc } from '../app.js';
import { buildEmail } from '../shared/email.js';

function render() {
  const o = orders.get(new URLSearchParams(location.search).get('id')) || orders.all()[0];
  if (!o) { $('#emTo').textContent = '—'; return; }
  const mail = buildEmail(o, new URL('.', location.href).href.replace(/\/$/, ''));
  $('#emTo').innerHTML = `${esc(mail.subject)} → ${esc(o.customer.email)}`;
  const frame = $('#emFrame');
  frame.onload = () => { frame.style.height = frame.contentDocument.documentElement.scrollHeight + 'px'; };
  frame.srcdoc = mail.html;
}
mountShell('track', { onLang: () => { applyI18n(); render(); } });
render();
