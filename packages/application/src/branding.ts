import { auditEvents, organizations, withTenant, type Db } from "@obd/db";
import {
  checkLogoDataUrl,
  isHexColor,
  normalizeDepartments,
  type DepartmentKey,
} from "@obd/domain";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { activeDepartmentKeys, saveDepartmentChoice } from "./departments";
import { AppError } from "./errors";
import type { Actor } from "./organizations";

/** What a business looks like: its logo, colours and the departments it switched on. */
export type OrgBranding = {
  logoPng: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  departments: DepartmentKey[];
};

export function brandingFromRow(row: {
  logoPng: string | null;
  primaryColor: string | null;
  secondaryColor: string | null;
  departments: string[] | null;
}): OrgBranding {
  return {
    logoPng: row.logoPng,
    primaryColor: row.primaryColor,
    secondaryColor: row.secondaryColor,
    departments: normalizeDepartments(row.departments),
  };
}

/** Empty strings from a form mean "not chosen". */
const optional = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" || v === undefined ? null : v), schema.nullable());

const colour = optional(z.string().refine(isHexColor, "Pick a colour like #1e3a5f"));
const logo = optional(
  z.string().superRefine((v, ctx) => {
    const r = checkLogoDataUrl(v);
    if (!r.ok) ctx.addIssue({ code: "custom", message: r.reason });
  }),
);

export const brandingInput = z.object({
  logoPng: logo.default(null),
  primaryColor: colour.default(null),
  secondaryColor: colour.default(null),
  // left out = every department; an empty list still keeps the required one
  departments: z
    .array(z.string())
    .optional()
    .transform((d) => normalizeDepartments(d)),
});

export function parseBranding(input: unknown): z.output<typeof brandingInput> {
  const parsed = brandingInput.safeParse(input ?? {});
  if (!parsed.success) {
    throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid branding");
  }
  return parsed.data;
}

/** For changes after setup: only the fields that are sent are changed. */
const brandingPatch = z.object({
  logoPng: logo.optional(),
  primaryColor: colour.optional(),
  secondaryColor: colour.optional(),
  departments: z
    .array(z.string())
    .optional()
    .transform((d) => (d === undefined ? undefined : normalizeDepartments(d))),
});

/**
 * Changes a business's logo, colours and/or departments (Settings). Fields left out stay as they
 * are, so turning on a department never touches the logo, and the other way round. Same shape as every use case:
 * tenant transaction → authorize → validate → change → audit. The logo itself is not written to the
 * audit log (it is large); only whether it changed.
 */
export async function updateBranding(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<OrgBranding> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await authorize(tx, actor, orgId, "org.settings.update");
    const parsed = brandingPatch.safeParse(input ?? {});
    if (!parsed.success) {
      throw new AppError("VALIDATION", parsed.error.issues[0]?.message ?? "Invalid branding");
    }
    const patch = Object.fromEntries(
      Object.entries(parsed.data).filter(([, v]) => v !== undefined),
    ) as Partial<OrgBranding>;

    const [before] = await tx
      .select({
        logoPng: organizations.logoPng,
        primaryColor: organizations.primaryColor,
        secondaryColor: organizations.secondaryColor,
        departments: activeDepartmentKeys(),
      })
      .from(organizations)
      .where(eq(organizations.id, orgId));

    const next = brandingFromRow({ ...before!, ...patch });
    const { departments: chosen, ...look } = patch;
    await tx
      .update(organizations)
      .set({ ...look, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    if (chosen) await saveDepartmentChoice(tx, orgId, chosen);

    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "org.branding_updated",
      entityType: "organization",
      entityId: orgId,
      data: {
        logoChanged: (before?.logoPng ?? null) !== next.logoPng,
        primaryColor: next.primaryColor,
        secondaryColor: next.secondaryColor,
        departments: next.departments,
      },
    });
    return next;
  });
}
