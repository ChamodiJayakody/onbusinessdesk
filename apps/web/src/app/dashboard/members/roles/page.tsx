import { listCustomRoles, type CustomRole } from "@obd/application";
import {
  CUSTOM_ROLE_CHOICES,
  customPermissionsFrom,
  isRoleKey,
  MAX_CUSTOM_ROLES,
  PERMISSIONS,
  ROLE_KEYS,
  type CustomRolePermissions,
  type EffectiveScope,
  type PermissionKey,
} from "@obd/domain";
import { Lock, Plus, ShieldCheck, Trash2, Users } from "lucide-react";
import Link from "next/link";
import { FormError } from "@/components/form-error";
import { PageHeader } from "@/components/page-header";
import { SectionTabs } from "@/components/section/section-tabs";
import { Notice } from "@/components/time/time-bits";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { fieldClass } from "@/lib/labels";
import { ROLE_LABELS } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { createRoleAction, deleteRoleAction, updateRoleAction } from "./actions";

const ROLES = "/dashboard/members/roles";

const SCOPE_LABEL: Record<EffectiveScope, string> = {
  ALL: "Whole business",
  PROJ: "Their projects",
  OWN: "Only their own",
  LINKED: "Where they can see the item",
};

/** Modules in the order the sidebar shows them; the permissions a custom role may have, per module. */
const GROUPS: { module: string; keys: PermissionKey[] }[] = (() => {
  const by = new Map<string, PermissionKey[]>();
  for (const key of Object.keys(CUSTOM_ROLE_CHOICES) as PermissionKey[]) {
    const m = PERMISSIONS[key].module;
    by.set(m, [...(by.get(m) ?? []), key]);
  }
  const order = [
    "Clients & suppliers",
    "Sales",
    "Logistics",
    "Projects & tasks",
    "People & HR",
    "Finance",
    "Files",
    "Members & access",
    "Organisation",
    "AI agents & credits",
    "Billing (onbusinessdesk subscription)",
  ];
  return [...by.entries()]
    .sort(([a], [b]) => ((order.indexOf(a) + 99) % 99) - ((order.indexOf(b) + 99) % 99))
    .map(([module, keys]) => ({ module, keys }));
})();

const MODULE_LABEL: Record<string, string> = {
  "Billing (onbusinessdesk subscription)": "Your onbusinessdesk plan",
};

export default async function RolesPage({
  searchParams,
}: {
  searchParams: Promise<{ role?: string; from?: string; error?: string; message?: string }>;
}) {
  const { actor, org, access } = await requireActiveOrg();
  const sp = await searchParams;
  const roles = await listCustomRoles(getDb(), actor, org.id);
  const isOwner = access.roleKey === "owner" && !access.customRole;

  const creating = isOwner && sp.role === "new";
  const picked = creating ? null : (roles.find((r) => r.id === sp.role) ?? null);
  const from = isRoleKey(sp.from ?? "") ? sp.from! : "member";
  const startPerms: CustomRolePermissions = creating
    ? customPermissionsFrom(from as (typeof ROLE_KEYS)[number])
    : (picked?.permissions ?? {});

  return (
    <div className="grid w-full max-w-[1200px] gap-4">
      <PageHeader eyebrow="Settings" title="Team & access" />
      <SectionTabs
        active="roles"
        tabs={[
          { key: "members", label: "Members", href: "/dashboard/members" },
          { key: "roles", label: "Roles", href: ROLES, count: roles.length },
          ...(isOwner && roles.length < MAX_CUSTOM_ROLES
            ? [{ key: "new", label: "New role", href: `${ROLES}?role=new`, create: true }]
            : []),
        ]}
      />
      <FormError message={sp.error} />
      <Notice message={sp.message === "saved" ? "Role saved" : undefined} />

      <div className="grid gap-4 lg:grid-cols-[300px_minmax(0,1fr)]">
        <aside className="grid content-start gap-3">
          <section className="rounded-2xl border bg-card p-3 shadow-sm">
            <h2 className="px-2 pt-1 pb-2 text-xs font-semibold text-muted-foreground">
              Your roles
            </h2>
            {roles.length === 0 ? (
              <p className="px-2 pb-2 text-sm text-muted-foreground">
                None yet.{" "}
                {isOwner
                  ? "Make one for a job the built-in roles don't fit, like Cashier."
                  : "The Owner can make them."}
              </p>
            ) : (
              <ul className="grid gap-1">
                {roles.map((r) => (
                  <li key={r.id}>
                    <Link
                      href={`${ROLES}?role=${r.id}`}
                      scroll={false}
                      aria-current={picked?.id === r.id ? "page" : undefined}
                      className={cn(
                        "flex items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm",
                        picked?.id === r.id ? "bg-muted font-semibold" : "hover:bg-muted/60",
                      )}
                    >
                      <span className="truncate">{r.name}</span>
                      <span className="flex shrink-0 items-center gap-1 text-xs text-muted-foreground">
                        <Users className="size-3" aria-hidden /> {r.people}
                      </span>
                    </Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="rounded-2xl border bg-card p-4 text-sm shadow-sm">
            <h2 className="mb-1 flex items-center gap-1.5 font-semibold">
              <ShieldCheck className="size-4 text-muted-foreground" aria-hidden /> Built-in roles
            </h2>
            <p className="mb-2 text-xs text-muted-foreground">
              These can&apos;t be changed.{isOwner ? " Start a new role from one of them:" : ""}
            </p>
            <ul className="grid gap-1">
              {ROLE_KEYS.filter((r) => r !== "owner").map((r) => (
                <li key={r} className="flex items-center justify-between gap-2">
                  <span>{ROLE_LABELS[r]}</span>
                  {isOwner && roles.length < MAX_CUSTOM_ROLES && (
                    <Link
                      href={`${ROLES}?role=new&from=${r}`}
                      scroll={false}
                      className="text-xs font-semibold text-primary hover:underline"
                    >
                      Copy
                    </Link>
                  )}
                </li>
              ))}
            </ul>
          </section>
        </aside>

        <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm">
          {creating || picked ? (
            <RoleForm
              role={picked}
              perms={startPerms}
              from={creating ? from : null}
              canEdit={isOwner}
            />
          ) : (
            <div className="grid justify-items-center gap-2 py-12 text-center text-sm text-muted-foreground">
              <ShieldCheck className="size-6" aria-hidden />
              <p className="max-w-sm">
                A role is a set of things a person can do. Pick a role on the left to see it
                {isOwner ? ", or make a new one." : "."}
              </p>
              {isOwner && roles.length < MAX_CUSTOM_ROLES && (
                <Button asChild size="sm">
                  <Link href={`${ROLES}?role=new`} scroll={false}>
                    <Plus className="size-3.5" aria-hidden /> New role
                  </Link>
                </Button>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

function RoleForm({
  role,
  perms,
  from,
  canEdit,
}: {
  role: CustomRole | null;
  perms: CustomRolePermissions;
  from: string | null;
  canEdit: boolean;
}) {
  const on = Object.keys(perms).length;
  return (
    <div className="grid gap-4">
      <form action={role ? updateRoleAction : createRoleAction} className="grid gap-5">
        {role && <input type="hidden" name="roleId" value={role.id} />}
        {from && <input type="hidden" name="from" value={from} />}
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold">
              {role
                ? role.name
                : `New role${from ? `, copied from ${ROLE_LABELS[from as "member"]}` : ""}`}
            </h2>
            <p className="text-xs text-muted-foreground">
              {on} {on === 1 ? "thing" : "things"} switched on
              {role
                ? ` · ${role.people} ${role.people === 1 ? "person has" : "people have"} it`
                : ""}
            </p>
          </div>
          {!canEdit && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2.5 py-1 text-xs font-semibold text-muted-foreground">
              <Lock className="size-3" aria-hidden /> Only the Owner can change roles
            </span>
          )}
        </div>

        <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
          <div className="grid gap-1.5">
            <Label htmlFor="role-name">Name</Label>
            <Input
              id="role-name"
              name="name"
              required
              maxLength={40}
              defaultValue={role?.name ?? ""}
              placeholder="e.g. Cashier"
              disabled={!canEdit}
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="role-description">What it&apos;s for (optional)</Label>
            <Input
              id="role-description"
              name="description"
              maxLength={200}
              defaultValue={role?.description ?? ""}
              placeholder="e.g. Sells at the counter and checks stock"
              disabled={!canEdit}
            />
          </div>
        </div>

        <div className="grid gap-3">
          {GROUPS.map((g) => {
            const count = g.keys.filter((k) => perms[k]).length;
            return (
              <details
                key={g.module}
                open={count > 0}
                className="group overflow-hidden rounded-xl border"
              >
                <summary className="flex cursor-pointer list-none items-center justify-between gap-3 bg-muted/40 px-4 py-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
                  <span>{MODULE_LABEL[g.module] ?? g.module}</span>
                  <span
                    className={cn(
                      "rounded-full px-2 py-0.5 text-xs",
                      count ? "bg-primary text-white" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {count} of {g.keys.length}
                  </span>
                </summary>
                <ul className="divide-y">
                  {g.keys.map((key) => {
                    const choices = CUSTOM_ROLE_CHOICES[key]!;
                    return (
                      <li
                        key={key}
                        className="grid items-center gap-2 px-4 py-2 sm:grid-cols-[minmax(0,1fr)_200px]"
                      >
                        <label htmlFor={`perm-${key}`} className="text-sm">
                          {PERMISSIONS[key].description}
                        </label>
                        <select
                          id={`perm-${key}`}
                          name={`perm:${key}`}
                          defaultValue={perms[key] ?? ""}
                          disabled={!canEdit}
                          className={cn(fieldClass, "h-9")}
                        >
                          <option value="">No</option>
                          {choices.map((c) => (
                            <option key={c} value={c}>
                              {choices.length === 1
                                ? "Yes"
                                : `Yes: ${SCOPE_LABEL[c].toLowerCase()}`}
                            </option>
                          ))}
                        </select>
                      </li>
                    );
                  })}
                </ul>
              </details>
            );
          })}
        </div>

        {canEdit && (
          <div className="flex flex-wrap gap-2">
            <Button type="submit">{role ? "Save role" : "Create role"}</Button>
            <Button asChild variant="outline">
              <Link href={ROLES} scroll={false}>
                Cancel
              </Link>
            </Button>
          </div>
        )}
      </form>

      {canEdit && role && (
        <form action={deleteRoleAction} className="border-t pt-4">
          <input type="hidden" name="roleId" value={role.id} />
          <p className="mb-2 text-xs text-muted-foreground">
            {role.people > 0
              ? "To delete this role, first give the people who have it another role."
              : "Nobody has this role, so it can be deleted."}
          </p>
          <Button type="submit" size="sm" variant="outline" disabled={role.people > 0}>
            <Trash2 className="size-3.5" aria-hidden /> Delete role
          </Button>
        </form>
      )}
    </div>
  );
}
