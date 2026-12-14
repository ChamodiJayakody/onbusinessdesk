import { listStaff, type StaffRow } from "@obd/application";
import { Avatar } from "@/components/profile/avatar";
import { EMPLOYMENT_TYPE_LABELS } from "@obd/domain";
import { Contact, Phone, UserRound } from "lucide-react";
import Link from "next/link";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

function StaffCard({ s, me }: { s: StaffRow; me: boolean }) {
  return (
    <Link
      href={`/dashboard/people/${s.person.userId}`}
      className="group grid gap-3 rounded-2xl border bg-card p-4 shadow-sm transition hover:-translate-y-0.5 hover:shadow-md"
    >
      <div className="flex items-center gap-3">
        <Avatar
          name={s.person.name}
          userId={s.person.userId}
          className="flex size-11 shrink-0 items-center justify-center rounded-full bg-secondary text-sm font-bold text-secondary-foreground"
        />
        <div className="min-w-0">
          <p className="truncate font-semibold group-hover:underline">
            {s.person.name}
            {me && <span className="font-normal text-muted-foreground"> (you)</span>}
          </p>
          <p className="truncate text-sm text-muted-foreground">
            {s.jobTitle ?? roleLabel(s.roleKey, s.roleName)}
          </p>
        </div>
      </div>
      <dl className="grid gap-1 text-xs text-muted-foreground">
        {s.manager && (
          <div className="flex gap-1.5">
            <dt>Reports to</dt>
            <dd className="font-semibold text-foreground">{s.manager.name}</dd>
          </div>
        )}
        {(s.employmentType || s.service) && (
          <div className="flex gap-1.5">
            <dt className="sr-only">Job</dt>
            <dd>
              {[s.employmentType ? EMPLOYMENT_TYPE_LABELS[s.employmentType] : null, s.service]
                .filter(Boolean)
                .join(" · ")}
            </dd>
          </div>
        )}
        {s.workPhone && (
          <div className="flex items-center gap-1.5">
            <dt>
              <Phone className="size-3" aria-label="Work phone" />
            </dt>
            <dd>{s.workPhone}</dd>
          </div>
        )}
      </dl>
    </Link>
  );
}

/** Staff directory: everyone in the business, grouped by department. */
export default async function PeoplePage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const d = await listStaff(getDb(), actor, org.id);

  const groups = [
    ...d.departments.map((dep) => ({
      key: dep.id,
      name: dep.name,
      staff: d.staff.filter((s) => s.department?.id === dep.id),
    })),
    {
      key: "none",
      name: d.departments.length ? "No department yet" : "Everyone",
      staff: d.staff.filter(
        (s) => !s.department || !d.departments.some((dep) => dep.id === s.department?.id),
      ),
    },
  ].filter((g) => g.staff.length > 0);

  return (
    <div className="grid w-full max-w-[1200px] gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <PageHeader eyebrow="People & HR" title="Staff directory" />
        <Link
          href={`/dashboard/people/${actor.userId}`}
          className="inline-flex h-9 items-center gap-1.5 rounded-full border bg-card px-4 text-sm font-semibold shadow-sm hover:bg-muted"
        >
          <UserRound className="size-4" aria-hidden /> Your details
        </Link>
      </div>
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      <p className="text-sm text-muted-foreground">
        {d.staff.length} {d.staff.length === 1 ? "person" : "people"}. Everyone can see job titles,
        departments, managers and work phones.{" "}
        {d.canManage
          ? "You also see private details on each person's page."
          : "Private details are seen only by the person and by HR."}{" "}
        Roles and access are in{" "}
        <Link href="/dashboard/members" className="font-semibold hover:underline">
          Team &amp; access
        </Link>
        .
      </p>

      {groups.length === 0 ? (
        <div className="grid justify-items-center gap-2 rounded-xl border bg-card py-12 text-center text-sm text-muted-foreground">
          <Contact className="size-6" aria-hidden />
          Nobody here yet.
        </div>
      ) : (
        groups.map((g) => (
          <section key={g.key} className="grid gap-3">
            <h2 className="flex items-baseline gap-2 text-sm font-bold tracking-wide">
              {g.name}
              <span className="text-xs font-medium text-muted-foreground">{g.staff.length}</span>
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {g.staff.map((s) => (
                <StaffCard key={s.person.userId} s={s} me={s.person.userId === actor.userId} />
              ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
