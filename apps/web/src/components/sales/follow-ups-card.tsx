import { followUpsFor } from "@obd/application";
import { PhoneCall } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getDb } from "@/server/db";
import { FollowUpForm, FollowUpRow } from "./follow-ups";

/**
 * The follow-ups of one deal or one client, on its page: what is still to do, the last few done,
 * and a small form to add one (linked to this deal or client).
 */
export async function FollowUpsCard({
  actor,
  orgId,
  dealId,
  contactId,
  back,
}: {
  actor: { userId: string; email: string };
  orgId: string;
  dealId?: string;
  contactId?: string;
  back: string;
}) {
  const f = await followUpsFor(getDb(), actor, orgId, { dealId, contactId });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <PhoneCall className="size-4 text-muted-foreground" aria-hidden /> Follow-ups
        </CardTitle>
      </CardHeader>
      <CardContent className="grid gap-4">
        {f.open.length === 0 && f.done.length === 0 ? (
          <p className="text-sm text-muted-foreground">No follow-ups yet.</p>
        ) : (
          <ul className="-my-3 divide-y">
            {[...f.open, ...f.done].map((item) => (
              <FollowUpRow key={item.id} f={item} today={f.today} back={back} showLinks={!dealId} />
            ))}
          </ul>
        )}
        {f.canCreate && (
          <details className="rounded-lg border p-3 [&[open]>summary]:mb-3">
            <summary className="cursor-pointer text-sm font-semibold">Add a follow-up</summary>
            <FollowUpForm
              today={f.today}
              back={back}
              people={f.people}
              dealId={dealId}
              contactId={dealId ? undefined : contactId}
              meId={actor.userId}
            />
          </details>
        )}
      </CardContent>
    </Card>
  );
}
