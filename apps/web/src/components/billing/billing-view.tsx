import type { BillingOverview } from "@obd/application";
import {
  AI_CREDIT_PACKS,
  EXTRA_SEAT_MONTHLY_PRICE,
  PLAN_CURRENCY,
  PLANS,
  formatBytes,
  formatMoney,
  type Plan,
} from "@obd/domain";
import { Check, HardDrive, Sparkles, UsersRound } from "lucide-react";
import { PageHeader } from "@/components/page-header";
import { cn } from "@/lib/utils";

/** "LKR 2,990" — plan prices are whole rupees, so the cents are left off. */
const price = (amount: string) => formatMoney(amount, PLAN_CURRENCY).replace(/\.00$/, "");

/** Draws the billing page from already-fetched numbers (the page fetches; this only draws). */
export function BillingView({
  billing,
  embedded = false,
}: {
  billing: BillingOverview;
  /** Inside Settings: no page title of its own. */
  embedded?: boolean;
}) {
  const current = billing.plan;
  return (
    <div className="grid w-full max-w-5xl gap-4">
      {!embedded && (
        <PageHeader
          eyebrow="IT & Administration"
          title="Plan and billing"
          description="Your plan, what it includes, and how much of it this business is using."
        />
      )}

      <section className="grid gap-4 rounded-lg border bg-card p-4 sm:grid-cols-[1fr_2fr]">
        <div>
          <p className="text-xs font-bold tracking-[0.08em] text-muted-foreground uppercase">
            Current plan
          </p>
          <p className="mt-1 text-2xl font-extrabold">{current.name}</p>
          <p className="text-sm text-muted-foreground">{price(current.monthlyPrice)} / month</p>
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <Usage
            icon={UsersRound}
            label="Seats"
            used={billing.seatsUsed}
            limit={billing.seatLimit}
            text={`${billing.seatsUsed} of ${billing.seatLimit} used`}
            hint="Members plus pending invitations"
          />
          <Usage
            icon={HardDrive}
            label="File storage"
            used={billing.storageUsedBytes}
            limit={billing.storageLimitBytes}
            text={`${formatBytes(billing.storageUsedBytes)} of ${formatBytes(billing.storageLimitBytes)}`}
            hint="Receipts and project files"
          />
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-3" aria-label="Plans">
        {PLANS.map((plan) => (
          <PlanCard key={plan.key} plan={plan} current={plan.key === current.key} />
        ))}
      </section>

      <section className="grid gap-3 rounded-lg border bg-card p-4">
        <h2 className="font-bold">Add-ons</h2>
        <ul className="grid gap-2 text-sm sm:grid-cols-2">
          <li>
            <span className="font-semibold">Extra seat</span> — {price(EXTRA_SEAT_MONTHLY_PRICE)}{" "}
            per seat / month, on any plan
          </li>
          <li>
            <span className="font-semibold">AI credit top-up</span> — packs of{" "}
            {AI_CREDIT_PACKS.map((n) => n.toLocaleString("en-US")).join(" / ")} credits
          </li>
        </ul>
      </section>

      <p className="rounded-md bg-muted px-4 py-3 text-sm text-muted-foreground">
        Online payment isn&apos;t available yet. To change your plan or add seats, contact the
        onbusinessdesk team. Prices are proposed and may change before launch.
      </p>
    </div>
  );
}

function PlanCard({ plan, current }: { plan: Plan; current: boolean }) {
  const features = [
    `${plan.seats} people included`,
    `${plan.aiCredits.toLocaleString("en-US")} AI credits / month`,
    `${formatBytes(plan.storageBytes)} file storage`,
    "Projects, tasks, clients and finance",
  ];
  return (
    <article
      className={cn(
        "flex flex-col gap-4 rounded-lg border bg-card p-4",
        current && "border-2 border-[#1e3a5f] shadow-[0_8px_24px_rgb(30_58_95/0.15)]",
      )}
    >
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-extrabold">{plan.name}</h2>
        {current && (
          <span className="rounded-full bg-[#dde6f1] px-2.5 py-0.5 text-xs font-bold text-[#1e3a5f]">
            Current plan
          </span>
        )}
      </div>
      <p>
        <span className="text-3xl font-extrabold tracking-tight">{price(plan.monthlyPrice)}</span>
        <span className="text-sm text-muted-foreground"> / month</span>
      </p>
      <p className="text-sm text-muted-foreground">{plan.tagline}</p>
      <ul className="grid gap-2 text-sm">
        {features.map((f) => (
          <li key={f} className="flex items-start gap-2">
            <Check className="mt-0.5 size-4 shrink-0 text-[#13703f]" aria-hidden />
            {f}
          </li>
        ))}
      </ul>
      <div className="mt-auto pt-2">
        {current ? (
          <p className="rounded-md border px-3 py-2 text-center text-sm font-semibold text-muted-foreground">
            You&apos;re on this plan
          </p>
        ) : (
          <button
            type="button"
            disabled
            title="Online payment is coming soon"
            className="w-full cursor-not-allowed rounded-md bg-muted px-3 py-2 text-sm font-semibold text-muted-foreground"
          >
            <Sparkles className="mr-1.5 inline size-4" aria-hidden />
            Upgrade — coming soon
          </button>
        )}
      </div>
    </article>
  );
}

function Usage({
  icon: Icon,
  label,
  used,
  limit,
  text,
  hint,
}: {
  icon: typeof UsersRound;
  label: string;
  used: number;
  limit: number;
  text: string;
  hint: string;
}) {
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  return (
    <div className="grid gap-1.5">
      <p className="flex items-center gap-1.5 text-sm font-semibold">
        <Icon className="size-4 text-muted-foreground" aria-hidden />
        {label}
        <span className="ml-auto font-normal text-muted-foreground">{text}</span>
      </p>
      <div
        role="progressbar"
        aria-label={`${label} used`}
        aria-valuenow={Math.round(pct)}
        aria-valuemin={0}
        aria-valuemax={100}
        className="h-2.5 rounded-full bg-muted"
      >
        <div
          className={cn(
            "h-2.5 rounded-full",
            pct >= 100 ? "bg-destructive" : pct > 90 ? "bg-[#e8a33d]" : "bg-brand-gradient",
          )}
          style={{ width: `${Math.max(pct, used ? 2 : 0)}%` }}
        />
      </div>
      <p className="text-xs text-muted-foreground">{hint}</p>
    </div>
  );
}
