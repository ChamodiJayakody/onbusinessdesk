import { whenLabel, type Celebration } from "@obd/domain";
import { Cake, PartyPopper } from "lucide-react";
import Link from "next/link";

/** "Happy Birthday, Daham!": the first celebration, like the card on the VOM page. */
export function CelebrationCard({
  celebration: c,
  more,
  orgName,
  meId,
}: {
  celebration: Celebration;
  more: number;
  orgName: string;
  meId?: string;
}) {
  const first = c.name.split(/\s+/)[0];
  const mine = c.userId === meId;
  const Icon = c.kind === "birthday" ? Cake : PartyPopper;
  const headline =
    c.kind === "birthday"
      ? mine
        ? "Happy birthday to you!"
        : `Happy Birthday, ${first}!`
      : mine
        ? `${c.years} year${c.years === 1 ? "" : "s"} with ${orgName || "the team"}!`
        : `${c.years} year${c.years === 1 ? "" : "s"} for ${first}!`;
  const date = new Date(`${c.date}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    timeZone: "UTC",
  });
  return (
    <div className="w-full rounded-2xl border border-white/70 bg-[#fffaf0]/85 p-4 shadow-[0_10px_30px_rgb(60_50_30/0.14)] backdrop-blur-md">
      <p className="flex items-center gap-1.5 text-[10.5px] font-bold tracking-[0.18em] text-muted-foreground uppercase">
        <Icon className="size-3.5 text-[#c48a00]" aria-hidden />
        {c.kind === "birthday" ? "Celebration" : "Work anniversary"}
      </p>
      <p className="mt-1.5 text-lg leading-snug font-bold">{headline}</p>
      <p className="mt-1 text-sm font-semibold">{c.name}</p>
      <p className="mt-2 text-[11px] font-bold tracking-[0.14em] text-[#b07800] uppercase">
        {date} · {whenLabel(c.daysAway)}
      </p>
      {more > 0 && (
        <Link
          href="#team"
          className="mt-2 block text-xs font-semibold text-muted-foreground hover:underline"
        >
          +{more} more this week
        </Link>
      )}
    </div>
  );
}
