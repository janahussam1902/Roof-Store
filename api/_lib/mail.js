/* Transactional email through Resend. Returns false (never throws) when email is not configured. */
export const mailReady = () => Boolean(process.env.RESEND_API_KEY && process.env.ORDER_FROM);

export async function mail({ to, subject, html, text, replyTo }) {
  if (!mailReady()) return false;
  const r = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${process.env.RESEND_API_KEY}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ from: process.env.ORDER_FROM, to: [to], subject, html, text, reply_to: replyTo || process.env.STORE_EMAIL || undefined }),
  });
  return r.ok;
}

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/* A short branded letter: a heading, a paragraph, one button, and the reason it was sent. */
export function letter({ lang, title, body, cta, href, why }) {
  const dir = lang === 'ar' ? 'rtl' : 'ltr';
  const align = lang === 'ar' ? 'right' : 'left';
  const html = `<!doctype html><html lang="${lang}" dir="${dir}"><body style="margin:0;background:#f2eadf;font-family:Arial,Helvetica,sans-serif;color:#1d1416">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="padding:28px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#f8f3ec;border-radius:16px" dir="${dir}">
<tr><td style="background:#4b1218;padding:20px 26px;color:#f2eadf;font-size:20px;letter-spacing:.2em;text-align:${align}">ROOF</td></tr>
<tr><td style="padding:28px 26px;text-align:${align}"><h1 style="margin:0 0 12px;font:400 28px/1.15 Georgia,serif">${esc(title)}</h1>
<p style="margin:0 0 22px;font-size:15px;line-height:1.6;color:#3c3434">${esc(body).replace(/\n/g, '<br>')}</p>
<a href="${esc(href)}" style="display:inline-block;background:#4b1218;color:#f2eadf;padding:13px 22px;border-radius:999px;text-decoration:none;font-weight:700">${esc(cta)}</a>
<p style="margin:26px 0 0;font-size:12px;color:#7a6d69">${esc(why)}</p></td></tr></table></td></tr></table></body></html>`;
  return { html, text: `${title}\n\n${body}\n\n${cta}: ${href}\n\n${why}` };
}
