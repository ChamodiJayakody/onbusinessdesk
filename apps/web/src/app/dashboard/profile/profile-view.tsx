import type { MyProfile } from "@obd/application";
import { displayName } from "@obd/domain";
import { Building2, Cake, Camera, LogOut, Mail, Plus, Sunrise, UserRound } from "lucide-react";
import Link from "next/link";
import { BusinessTile } from "@/components/account-menu";
import { FormError } from "@/components/form-error";
import { Avatar } from "@/components/profile/avatar";
import { AvatarForm } from "@/components/profile/avatar-form";
import { PageHeader } from "@/components/page-header";
import { TintCard } from "@/components/home/tint-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { selectClass } from "@/lib/labels";
import { roleLabel } from "@/lib/roles";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];
import { switchOrganization } from "../actions";
import { signOut } from "../../login/actions";
import {
  changeEmailAction,
  setDailyEmailAction,
  updateBirthdayAction,
  updateProfileAction,
} from "./actions";

const longDate = (d: Date) =>
  d.toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
    year: "numeric",
    timeZone: "Asia/Colombo",
  });

/** The profile page drawn from data; page.tsx fetches it. */
export function ProfileView({
  me,
  avatar,
  currentOrgId,
  error,
  saved,
  emailState,
  emailTo,
  emailError,
}: {
  me: MyProfile;
  avatar: string | null;
  currentOrgId: string;
  error?: string;
  saved?: boolean;
  /** Where an email change stands: link sent, one of two links opened, or done. */
  emailState?: "sent" | "half" | "changed";
  emailTo?: string;
  emailError?: string;
}) {
  return (
    <div className="grid w-full max-w-4xl gap-4">
      <PageHeader eyebrow="Your account" title="Profile" />

      {/* identity banner */}
      <section className="bg-brand-gradient flex flex-wrap items-center gap-4 rounded-lg px-4 py-4 text-white">
        <Avatar
          name={displayName(me.fullName, me.email)}
          src={avatar}
          className="size-[72px] shrink-0 bg-white/20 text-2xl font-extrabold ring-4 ring-white/25"
        />
        <div className="min-w-0">
          <p className="truncate text-2xl font-extrabold tracking-tight">
            {me.fullName ?? "Add your name"}
          </p>
          <p className="truncate text-sm text-white/85">{me.email}</p>
          {me.memberSince && (
            <p className="mt-1 text-xs font-semibold tracking-[0.06em] text-white/75 uppercase">
              Member since {longDate(me.memberSince)}
            </p>
          )}
        </div>
      </section>

      <TintCard tint="blue" icon={Camera} title="Profile photo">
        <AvatarForm name={displayName(me.fullName, me.email)} current={avatar} />
      </TintCard>

      <TintCard tint="blue" icon={UserRound} title="Your details">
        <form action={updateProfileAction} className="grid gap-4">
          <FormError message={error} />
          {saved && (
            <p
              role="status"
              className="rounded-md bg-[#e2f5ea] px-3 py-2 text-sm font-semibold text-[#13703f]"
            >
              Saved.
            </p>
          )}
          <div className="grid gap-1.5">
            <Label htmlFor="fullName">Full name</Label>
            <Input
              id="fullName"
              name="fullName"
              defaultValue={me.fullName ?? ""}
              maxLength={80}
              autoComplete="name"
              placeholder="e.g. Chamodi Jayakody"
            />
            <p className="text-xs text-muted-foreground">
              Shown to your team on tasks and the team page, and in your greeting on Home.
            </p>
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="current-email">Email</Label>
            <div className="flex h-10 items-center gap-2 rounded-xl border border-input bg-muted px-3 text-sm text-muted-foreground">
              <Mail className="size-4" aria-hidden />
              <span id="current-email">{me.email}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              You sign in with this email. Change it under Sign-in email below.
            </p>
          </div>
          <Button type="submit" className="w-fit">
            Save changes
          </Button>
        </form>
      </TintCard>

      <section id="email" className="scroll-mt-6">
        <TintCard tint="blue" icon={Mail} title="Sign-in email">
          <form action={changeEmailAction} className="grid gap-4">
            <FormError message={emailError} />
            {emailState === "sent" && (
              <p role="status" className="rounded-md bg-[#e2f5ea] px-3 py-2 text-sm text-[#13703f]">
                <strong>Check your inbox.</strong> We sent a confirmation link to{" "}
                {emailTo ?? "your new email"}. Your email changes when you open it. If a link also
                arrives at {me.email}, open that one too.
              </p>
            )}
            {emailState === "half" && (
              <p role="status" className="rounded-md bg-[#fff1d6] px-3 py-2 text-sm text-[#8a5300]">
                One link confirmed. Open the link sent to your other email address to finish the
                change.
              </p>
            )}
            {emailState === "changed" && (
              <p
                role="status"
                className="rounded-md bg-[#e2f5ea] px-3 py-2 text-sm font-semibold text-[#13703f]"
              >
                Done. You now sign in with {me.email}.
              </p>
            )}
            <div className="grid gap-1.5">
              <Label htmlFor="new-email">New email</Label>
              <Input
                id="new-email"
                name="email"
                type="email"
                required
                autoComplete="email"
                placeholder="name@company.lk"
              />
              <p className="text-xs text-muted-foreground">
                You keep signing in with {me.email} until you confirm the new address from the link
                we email you. Your password stays the same.
              </p>
            </div>
            <Button type="submit" variant="outline" className="w-fit">
              Send confirmation link
            </Button>
          </form>
        </TintCard>
      </section>

      <section id="morning-email" className="scroll-mt-6">
        <TintCard tint="green" icon={Sunrise} title="Morning email">
          <form action={setDailyEmailAction} className="grid gap-3">
            <input type="hidden" name="on" value={me.dailyEmail ? "0" : "1"} />
            <p className="text-sm text-muted-foreground">
              {me.dailyEmail
                ? "On. Each morning, when something is waiting for you (a task, leave to approve, an overdue invoice…), you get a short email listing it. No email on days with nothing new."
                : "Off. You won't get the morning email. Everything still shows under the bell."}
            </p>
            <Button type="submit" variant="outline" className="w-fit">
              {me.dailyEmail ? "Turn off" : "Turn on"}
            </Button>
          </form>
        </TintCard>
      </section>

      <TintCard tint="amber" icon={Cake} title="Birthday">
        <form action={updateBirthdayAction} className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            Optional. Only the day and month are kept (no year). If you share it, your teammates see
            a small celebration card on their home page on the day.
          </p>
          <div className="flex flex-wrap items-end gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="birthMonth">Month</Label>
              <select
                id="birthMonth"
                name="birthMonth"
                defaultValue={me.birthday?.slice(0, 2) ?? ""}
                className={selectClass}
              >
                <option value="">—</option>
                {MONTHS.map((m, i) => (
                  <option key={m} value={String(i + 1).padStart(2, "0")}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="birthDay">Day</Label>
              <select
                id="birthDay"
                name="birthDay"
                defaultValue={me.birthday?.slice(3, 5) ?? ""}
                className={selectClass}
              >
                <option value="">—</option>
                {Array.from({ length: 31 }, (_, i) => String(i + 1).padStart(2, "0")).map((d) => (
                  <option key={d} value={d}>
                    {Number(d)}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              name="showBirthday"
              defaultChecked={me.showBirthday}
              className="size-4 accent-primary"
            />
            Let my teammates see it
          </label>
          <Button type="submit" className="w-fit" variant="outline">
            Save birthday
          </Button>
        </form>
      </TintCard>

      <TintCard tint="purple" icon={Building2} title="Your businesses">
        <ul className="grid gap-2">
          {me.businesses.map((b) => {
            const isCurrent = b.id === currentOrgId;
            return (
              <li
                key={b.id}
                className="flex flex-wrap items-center gap-3 rounded-lg border bg-[#f7f8fc] p-3 dark:bg-white/5"
              >
                <BusinessTile name={b.name} />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-bold">{b.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {roleLabel(b.roleKey, b.roleName)} · joined {longDate(b.joinedAt)}
                  </span>
                </span>
                {isCurrent ? (
                  <span className="rounded-full bg-secondary px-2.5 py-1 text-xs font-bold text-secondary-foreground">
                    Current
                  </span>
                ) : (
                  <form action={switchOrganization}>
                    <input type="hidden" name="orgId" value={b.id} />
                    <Button size="sm" variant="outline">
                      Switch
                    </Button>
                  </form>
                )}
              </li>
            );
          })}
        </ul>
        <Link
          href="/onboarding"
          className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-primary hover:underline"
        >
          <Plus className="size-4" strokeWidth={2.4} aria-hidden />
          Add a business
        </Link>
      </TintCard>

      <TintCard tint="amber" icon={LogOut} title="Sign out">
        <p className="mb-3 text-sm text-muted-foreground">
          Signed in as {me.email}. Sign out on shared or public computers.
        </p>
        <form action={signOut}>
          <Button variant="outline" className="text-destructive">
            Log out
          </Button>
        </form>
      </TintCard>
    </div>
  );
}
