import type { MyProfile } from "@obd/application";
import { Building2, LogOut, Mail, Plus, UserRound } from "lucide-react";
import Link from "next/link";
import { BusinessTile } from "@/components/account-menu";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { TintCard } from "@/components/home/tint-card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { initials } from "@/lib/initials";
import { roleLabel } from "@/lib/roles";
import { switchOrganization } from "../actions";
import { signOut } from "../../login/actions";
import { updateProfileAction } from "./actions";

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
  currentOrgId,
  error,
  saved,
}: {
  me: MyProfile;
  currentOrgId: string;
  error?: string;
  saved?: boolean;
}) {
  return (
    <div className="mx-auto grid w-full max-w-3xl gap-6">
      <PageHeader eyebrow="Your account" title="Profile" />

      {/* identity banner */}
      <section className="bg-brand-gradient flex flex-wrap items-center gap-5 rounded-3xl px-6 py-6 text-white shadow-[0_14px_34px_rgb(76_80_240/0.32)]">
        <span className="flex size-[72px] shrink-0 items-center justify-center rounded-full bg-white/20 text-2xl font-extrabold ring-4 ring-white/25">
          {initials(me.fullName ?? me.email)}
        </span>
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

      <TintCard tint="blue" icon={UserRound} title="Your details">
        <form action={updateProfileAction} className="grid gap-4">
          <FormError message={error} />
          {saved && (
            <p
              role="status"
              className="rounded-xl bg-[#e2f5ea] px-3 py-2 text-sm font-semibold text-[#13703f]"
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
            <Label htmlFor="email">Email</Label>
            <div className="flex h-10 items-center gap-2 rounded-xl border border-input bg-muted px-3 text-sm text-muted-foreground">
              <Mail className="size-4" aria-hidden />
              <span id="email">{me.email}</span>
            </div>
            <p className="text-xs text-muted-foreground">
              You sign in with this email. Changing it comes later.
            </p>
          </div>
          <Button type="submit" className="w-fit">
            Save changes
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
                className="flex flex-wrap items-center gap-3 rounded-2xl border bg-[#f7f8fc] p-3"
              >
                <BusinessTile name={b.name} />
                <span className="grid min-w-0 flex-1">
                  <span className="truncate font-bold">{b.name}</span>
                  <span className="text-xs text-muted-foreground">
                    {roleLabel(b.roleKey)} · joined {longDate(b.joinedAt)}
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
