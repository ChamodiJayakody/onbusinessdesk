import { dailyJobOrgIds, dailySummaries, runDailyChecks } from "@obd/application";
import { NextResponse, type NextRequest } from "next/server";
import { siteUrl } from "@/lib/env";
import { todayIn } from "@/lib/labels";
import { getDb } from "@/server/db";
import { button, emailConfigured, emailLayout, escapeHtml as esc, sendEmail } from "@/server/email";

/**
 * Once a day (Vercel Cron, see vercel.json; 7:00 Sri Lanka time): runs every business's daily
 * checks, then sends each person a short email with what is new for them. Only Vercel may call
 * it: the request must carry CRON_SECRET. Without email set up it still runs the checks.
 */
export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get("authorization") !== `Bearer ${secret}`)
    return NextResponse.json({ error: "Not allowed" }, { status: 401 });

  const db = getDb();
  const today = todayIn();
  const site = siteUrl();
  let checked = 0;
  let sent = 0;
  for (const orgId of await dailyJobOrgIds(db)) {
    try {
      await runDailyChecks(db, orgId, today);
      checked++;
      if (!emailConfigured()) continue;
      for (const s of await dailySummaries(db, orgId)) {
        const more = s.unread - s.items.length;
        const first = (s.name ?? "").trim().split(/\s+/)[0];
        const list = s.items
          .map(
            (i) =>
              `<tr><td style="padding:10px 0;border-top:1px solid #e8ecef"><a href="${esc(site + i.href)}" style="color:#17202a;text-decoration:none;font-weight:600">${esc(i.title)}</a>${i.body ? `<br><span style="font-size:13px;color:#5c6a73">${esc(i.body)}</span>` : ""}</td></tr>`,
          )
          .join("");
        const ok = await sendEmail({
          to: s.email,
          subject: `${s.businessName}: ${s.unread} thing${s.unread === 1 ? "" : "s"} for you today`,
          html: emailLayout({
            preheader: s.items[0]?.title ?? "",
            heading: `Good morning${first ? `, ${first}` : ""}`,
            body: `<p style="margin:0 0 8px">Here's what's new for you in <strong>${esc(s.businessName)}</strong>:</p>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${list}</table>
${more > 0 ? `<p style="margin:10px 0 0;font-size:13px;color:#5c6a73">And ${more} more in the app.</p>` : ""}
<p style="margin:20px 0 0">${button(`${site}/dashboard`, "Open onbusinessdesk")}</p>`,
            footer:
              "You get this each morning when something is waiting for you. To stop it, open your profile in onbusinessdesk and turn off the morning email.",
          }),
          text: `Good morning${first ? `, ${first}` : ""}. New for you in ${s.businessName}:\n\n${s.items
            .map((i) => `- ${i.title}${i.body ? `\n  ${i.body}` : ""}\n  ${site}${i.href}`)
            .join(
              "\n",
            )}${more > 0 ? `\n\nAnd ${more} more in the app.` : ""}\n\nOpen onbusinessdesk: ${site}/dashboard`,
        });
        if (ok) sent++;
      }
    } catch (e) {
      console.error("daily job failed for a business", orgId, e);
    }
  }
  return NextResponse.json({ checked, sent });
}
