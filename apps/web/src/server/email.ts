import "server-only";

/**
 * Sends email through Resend (resend.com), with plain fetch. Switched on by two settings:
 *   RESEND_API_KEY   the key from Resend → API Keys
 *   EMAIL_FROM       who it's from, e.g. "onbusinessdesk <hello@onbusinessdesk.com>"
 *                    (the domain must be verified in Resend → Domains)
 * Without them nothing is sent and the app works as before: invitations show the link and code
 * to send by hand, and there is no morning email. Demo addresses (….local) are never emailed.
 */
export function emailConfigured(): boolean {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export type Email = { to: string; subject: string; html: string; text: string };

/** Sends one email. Returns false (and logs why) when it isn't sent; never throws. */
export async function sendEmail(mail: Email): Promise<boolean> {
  if (!emailConfigured()) return false;
  if (/\.local$/i.test(mail.to.trim())) return false;
  try {
    const res = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        from: process.env.EMAIL_FROM,
        to: [mail.to],
        subject: mail.subject,
        html: mail.html,
        text: mail.text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      console.error("email not sent", res.status, (await res.text()).slice(0, 300));
      return false;
    }
    return true;
  } catch (e) {
    console.error("email not sent", e);
    return false;
  }
}

const esc = (s: string) =>
  s.replace(/[&<>"']/g, (c) =>
    c === "&" ? "&amp;" : c === "<" ? "&lt;" : c === ">" ? "&gt;" : c === '"' ? "&quot;" : "&#39;",
  );

/**
 * The look every email shares: a white card on a light background, the business's name on top,
 * the message, and a small footer. Works in Gmail, Outlook and phone mail apps (tables, inline
 * styles, no images).
 */
export function emailLayout(opts: {
  preheader: string;
  heading: string;
  /** Already-escaped HTML for the body. */
  body: string;
  footer: string;
}): string {
  return `<!doctype html><html><body style="margin:0;background:#f3f5f7;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif;color:#17202a">
<span style="display:none;max-height:0;overflow:hidden">${esc(opts.preheader)}</span>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f3f5f7;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;background:#ffffff;border-radius:16px;padding:28px">
<tr><td style="font-size:13px;color:#5c6a73;padding-bottom:6px">onbusinessdesk</td></tr>
<tr><td style="font-size:22px;font-weight:700;line-height:1.3;padding-bottom:14px">${esc(opts.heading)}</td></tr>
<tr><td style="font-size:15px;line-height:1.6">${opts.body}</td></tr>
</table>
<p style="max-width:560px;font-size:12px;color:#7a8791;line-height:1.5;margin:16px auto 0">${esc(opts.footer)}</p>
</td></tr></table></body></html>`;
}

export const button = (href: string, label: string) =>
  `<a href="${esc(href)}" style="display:inline-block;background:#1e3a5f;color:#ffffff;text-decoration:none;font-weight:600;padding:12px 22px;border-radius:999px">${esc(label)}</a>`;

export { esc as escapeHtml };
