import "server-only";
import { generateInvitationCode, invitationForEmail, renewInvitationLink } from "@obd/application";
import { inviteLink } from "@/lib/invite-link";
import { roleLabel } from "@/lib/roles";
import { siteUrl } from "@/lib/env";
import { getDb } from "./db";
import { button, emailConfigured, emailLayout, escapeHtml as esc, sendEmail } from "./email";
import type { Actor } from "@obd/application";

/**
 * Emails an invitation: a fresh access code (replacing any earlier one) and the link, together in
 * one message to the invited address. Returns false when email isn't set up or didn't go; the
 * invitation still stands and the link and code can be sent by hand.
 */
export async function emailInvitation(
  actor: Actor,
  orgId: string,
  invitationId: string,
  opts: { newLink?: boolean } = {},
): Promise<boolean> {
  if (!emailConfigured()) return false;
  const db = getDb();
  if (opts.newLink) await renewInvitationLink(db, actor, orgId, invitationId);
  const info = await invitationForEmail(db, actor, orgId, invitationId);
  if (!info.token) return false;
  const { code } = await generateInvitationCode(db, actor, orgId, invitationId);
  const link = inviteLink(info.token);
  const role = roleLabel(info.roleKey, info.roleName);
  const until = info.expiresAt.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "Asia/Colombo",
  });
  const subject = `${info.inviterName} invited you to ${info.businessName} on onbusinessdesk`;
  const html = emailLayout({
    preheader: `Join ${info.businessName} as ${role}. Your access code is inside.`,
    heading: `Join ${info.businessName}`,
    body: `<p style="margin:0 0 14px">${esc(info.inviterName)} invited you to join <strong>${esc(info.businessName)}</strong> on onbusinessdesk as <strong>${esc(role)}</strong>.</p>
<p style="margin:0 0 6px">Your access code:</p>
<p style="margin:0 0 18px;font-family:ui-monospace,Menlo,Consolas,monospace;font-size:26px;font-weight:700;letter-spacing:3px">${esc(code)}</p>
<p style="margin:0 0 20px">${button(link, "Accept the invitation")}</p>
<p style="margin:0 0 6px;font-size:13px;color:#5c6a73">Open the link, type the code, then choose your name and password. The invitation works until ${esc(until)}.</p>
<p style="margin:0;font-size:13px;color:#5c6a73">Button not working? Copy this link into your browser:<br><a href="${esc(link)}" style="color:#1e3a5f;word-break:break-all">${esc(link)}</a></p>`,
    footer: `You got this because ${info.inviterName} entered your email address at ${siteUrl()}. If you weren't expecting it, you can ignore this email.`,
  });
  const text = `${info.inviterName} invited you to join ${info.businessName} on onbusinessdesk as ${role}.

Your access code: ${code}

Accept the invitation: ${link}

Open the link, type the code, then choose your name and password. The invitation works until ${until}.`;
  return sendEmail({ to: info.email, subject, html, text });
}
