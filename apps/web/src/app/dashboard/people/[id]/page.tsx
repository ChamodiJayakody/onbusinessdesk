import { AppError, getStaff } from "@obd/application";
import { EMPLOYMENT_TYPE_LABELS, EMPLOYMENT_TYPES } from "@obd/domain";
import {
  ArrowLeft,
  BriefcaseBusiness,
  ClipboardCheck,
  Lock,
  Pencil,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { updateStaffPrivateAction, updateStaffWorkAction } from "@/app/dashboard/people/actions";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initials } from "@/lib/initials";
import { fieldClass, selectClass } from "@/lib/labels";
import { roleLabel } from "@/lib/roles";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";

const dateText = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  });

function Field({
  name,
  label,
  value,
  type = "text",
  max,
  placeholder,
}: {
  name: string;
  label: string;
  value: string | null;
  type?: string;
  max?: number;
  placeholder?: string;
}) {
  return (
    <div className="grid gap-1.5">
      <Label htmlFor={name}>{label}</Label>
      <Input
        id={name}
        name={name}
        type={type}
        defaultValue={value ?? ""}
        maxLength={max}
        placeholder={placeholder}
      />
    </div>
  );
}

function EditLink({ href }: { href: string }) {
  return (
    <Button asChild variant="outline" size="sm">
      <Link href={href}>
        <Pencil className="size-3.5" aria-hidden /> Edit
      </Link>
    </Button>
  );
}

function Row({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b py-2 text-sm last:border-0">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right font-medium">
        {value ?? <span className="text-muted-foreground">—</span>}
      </dd>
    </div>
  );
}

/** One person: work details for everyone, private details for them and HR. */
export default async function StaffPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ edit?: string; error?: string; message?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const { id } = await params;
  const sp = await searchParams;
  const s = await getStaff(getDb(), actor, org.id, id).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const back = `/dashboard/people/${s.person.userId}`;
  const editing =
    sp.edit === "work" && s.canEditWork
      ? "work"
      : sp.edit === "private" && s.canEditPrivate
        ? "private"
        : null;
  const first = s.isMe ? "you" : s.person.name.split(" ")[0];

  return (
    <div className="grid w-full max-w-[1100px] gap-5">
      <Link
        href="/dashboard/people"
        className="inline-flex w-fit items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-4" aria-hidden /> Staff directory
      </Link>
      <div className="flex flex-wrap items-center gap-4">
        <span className="flex size-14 items-center justify-center rounded-full bg-secondary text-lg font-bold text-secondary-foreground">
          {initials(s.person.name)}
        </span>
        <PageHeader
          eyebrow="People & HR"
          title={s.isMe ? `${s.person.name} (you)` : s.person.name}
        />
      </div>
      <FormError message={sp.error} />
      <Notice message={sp.message} />

      <div className="grid items-start gap-4 lg:grid-cols-2">
        {/* work details: everyone sees, HR edits */}
        <section className="rounded-2xl border bg-card p-5 shadow-sm">
          <div className="mb-3 flex items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-bold">
              <BriefcaseBusiness className="size-4 text-muted-foreground" aria-hidden /> Work
            </h2>
            {s.canEditWork && editing !== "work" && <EditLink href={`${back}?edit=work`} />}
          </div>
          {editing === "work" ? (
            <form action={updateStaffWorkAction} className="grid gap-3">
              <input type="hidden" name="userId" value={s.person.userId} />
              <input type="hidden" name="back" value={`${back}?edit=work`} />
              <input type="hidden" name="done" value={back} />
              <Field name="jobTitle" label="Job title" value={s.jobTitle} max={80} />
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5">
                  <Label htmlFor="departmentId">Department</Label>
                  <select
                    id="departmentId"
                    name="departmentId"
                    defaultValue={s.department?.id ?? ""}
                    className={selectClass}
                  >
                    <option value="">None</option>
                    {s.departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="managerUserId">Reports to</Label>
                  <select
                    id="managerUserId"
                    name="managerUserId"
                    defaultValue={s.manager?.userId ?? ""}
                    className={selectClass}
                  >
                    <option value="">No one</option>
                    {s.people
                      .filter((p) => p.userId !== s.person.userId)
                      .map((p) => (
                        <option key={p.userId} value={p.userId}>
                          {p.name}
                        </option>
                      ))}
                  </select>
                </div>
                <div className="grid gap-1.5">
                  <Label htmlFor="employmentType">Kind of job</Label>
                  <select
                    id="employmentType"
                    name="employmentType"
                    defaultValue={s.employmentType ?? ""}
                    className={selectClass}
                  >
                    <option value="">Not set</option>
                    {EMPLOYMENT_TYPES.map((t) => (
                      <option key={t} value={t}>
                        {EMPLOYMENT_TYPE_LABELS[t]}
                      </option>
                    ))}
                  </select>
                </div>
                <Field name="startDate" label="Started on" type="date" value={s.startDate} />
              </div>
              <Field name="workPhone" label="Work phone" value={s.workPhone} max={40} />
              <p className="text-xs text-muted-foreground">
                Their manager approves their leave. With no manager, their department&apos;s manager
                does, else HR.
              </p>
              <div className="flex gap-2">
                <Button type="submit">Save work details</Button>
                <Button asChild variant="ghost">
                  <Link href={back}>Cancel</Link>
                </Button>
              </div>
            </form>
          ) : (
            <dl>
              <Row label="Job title" value={s.jobTitle} />
              <Row label="Role" value={roleLabel(s.roleKey)} />
              <Row label="Department" value={s.department?.name} />
              <Row label="Reports to" value={s.manager?.name} />
              <Row
                label="Kind of job"
                value={s.employmentType ? EMPLOYMENT_TYPE_LABELS[s.employmentType] : null}
              />
              <Row
                label="Started"
                value={s.startDate ? `${dateText(s.startDate)} · ${s.service}` : null}
              />
              <Row label="Work phone" value={s.workPhone} />
              <Row label="Email" value={s.email} />
            </dl>
          )}
        </section>

        <div className="grid gap-4">
          {/* private details: the person and HR only */}
          {s.private && (
            <section className="rounded-2xl border bg-card p-5 shadow-sm">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 font-bold">
                  <Lock className="size-4 text-muted-foreground" aria-hidden /> Private details
                </h2>
                {s.canEditPrivate && editing !== "private" && (
                  <EditLink href={`${back}?edit=private`} />
                )}
              </div>
              <p className="mb-3 text-xs text-muted-foreground">
                Only {first} and HR see these. Team &amp; access admins don&apos;t.
              </p>
              {editing === "private" ? (
                <form action={updateStaffPrivateAction} className="grid gap-3">
                  <input type="hidden" name="userId" value={s.person.userId} />
                  <input type="hidden" name="back" value={`${back}?edit=private`} />
                  <input type="hidden" name="done" value={back} />
                  <div className="grid gap-3 sm:grid-cols-2">
                    <Field
                      name="personalPhone"
                      label="Personal phone"
                      value={s.private.personalPhone}
                      max={40}
                    />
                    <Field
                      name="personalEmail"
                      label="Personal email"
                      type="email"
                      value={s.private.personalEmail}
                      max={120}
                    />
                  </div>
                  <div className="grid gap-1.5">
                    <Label htmlFor="homeAddress">Home address</Label>
                    <textarea
                      id="homeAddress"
                      name="homeAddress"
                      rows={2}
                      maxLength={300}
                      defaultValue={s.private.homeAddress ?? ""}
                      className={fieldClass}
                    />
                  </div>
                  <p className="pt-1 text-xs font-semibold tracking-[0.12em] text-muted-foreground uppercase">
                    In an emergency, call
                  </p>
                  <div className="grid gap-3 sm:grid-cols-3">
                    <Field
                      name="emergencyName"
                      label="Name"
                      value={s.private.emergencyName}
                      max={120}
                    />
                    <Field
                      name="emergencyRelation"
                      label="Relation"
                      value={s.private.emergencyRelation}
                      max={40}
                      placeholder="Mother"
                    />
                    <Field
                      name="emergencyPhone"
                      label="Phone"
                      value={s.private.emergencyPhone}
                      max={40}
                    />
                  </div>
                  {s.canEditWork && (
                    <div className="grid gap-1.5">
                      <Label htmlFor="hrNotes">HR notes</Label>
                      <textarea
                        id="hrNotes"
                        name="hrNotes"
                        rows={3}
                        maxLength={2000}
                        defaultValue={s.hrNotes ?? ""}
                        className={fieldClass}
                      />
                      <p className="text-xs text-muted-foreground">
                        Only HR sees these, not {s.isMe ? "you" : s.person.name.split(" ")[0]}.
                      </p>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <Button type="submit">Save private details</Button>
                    <Button asChild variant="ghost">
                      <Link href={back}>Cancel</Link>
                    </Button>
                  </div>
                </form>
              ) : (
                <dl>
                  <Row label="Personal phone" value={s.private.personalPhone} />
                  <Row label="Personal email" value={s.private.personalEmail} />
                  <Row label="Home address" value={s.private.homeAddress} />
                  <Row
                    label="In an emergency"
                    value={
                      s.private.emergencyName
                        ? [
                            s.private.emergencyName,
                            s.private.emergencyRelation ? `(${s.private.emergencyRelation})` : null,
                            s.private.emergencyPhone,
                          ]
                            .filter(Boolean)
                            .join(" ")
                        : null
                    }
                  />
                  {s.canEditWork && <Row label="HR notes" value={s.hrNotes} />}
                </dl>
              )}
            </section>
          )}

          {s.reports.length > 0 && (
            <section className="rounded-2xl border bg-card p-5 shadow-sm">
              <h2 className="mb-2 flex items-center gap-2 font-bold">
                <UsersRound className="size-4 text-muted-foreground" aria-hidden /> Reports to{" "}
                {s.isMe ? "you" : s.person.name.split(" ")[0]}
              </h2>
              <ul className="flex flex-wrap gap-2">
                {s.reports.map((p) => (
                  <li key={p.userId}>
                    <Link
                      href={`/dashboard/people/${p.userId}`}
                      className="inline-flex items-center gap-2 rounded-full border px-3 py-1 text-sm hover:bg-muted"
                    >
                      <span className="flex size-6 items-center justify-center rounded-full bg-secondary text-[10px] font-bold">
                        {initials(p.name)}
                      </span>
                      {p.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {s.canEditWork && (
            <Link
              href="/dashboard/onboarding"
              className="inline-flex w-fit items-center gap-1.5 text-sm font-semibold text-muted-foreground hover:text-foreground"
            >
              <ClipboardCheck className="size-4" aria-hidden /> Onboarding checklists
            </Link>
          )}
        </div>
      </div>
    </div>
  );
}
