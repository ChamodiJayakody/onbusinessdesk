import {
  onboardingChecklists,
  onboardingSteps,
  onboardingTemplateSteps,
  organizations,
  type Tx,
} from "@obd/db";
import { DEFAULT_ONBOARDING_STEPS, type OnboardingOwner } from "@obd/domain";
import { asc, eq } from "drizzle-orm";
import { notify } from "./notifications";

/**
 * The onboarding template: the steps every new person's checklist starts with.
 * A business that never changed it uses the usual steps; its own rows replace them for good
 * (an empty list then means "no steps", not "the usual ones").
 */

export type TemplateStep = { id: string | null; label: string; owner: OnboardingOwner };

/** The business's template steps, or the usual ones when it has none of its own. */
export async function templateStepsOf(
  tx: Tx,
  orgId: string,
): Promise<{ steps: TemplateStep[]; custom: boolean }> {
  const [org] = await tx
    .select({ custom: organizations.onboardingCustom })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  if (!org?.custom)
    return {
      steps: DEFAULT_ONBOARDING_STEPS.map((s) => ({ id: null, ...s })),
      custom: false,
    };
  const rows = await tx
    .select({
      id: onboardingTemplateSteps.id,
      label: onboardingTemplateSteps.label,
      owner: onboardingTemplateSteps.owner,
    })
    .from(onboardingTemplateSteps)
    .where(eq(onboardingTemplateSteps.orgId, orgId))
    .orderBy(asc(onboardingTemplateSteps.position), asc(onboardingTemplateSteps.createdAt));
  return {
    steps: rows.map((r) => ({ ...r, owner: r.owner as OnboardingOwner })),
    custom: true,
  };
}

/**
 * Creates a checklist for someone from the template. Returns its id, or null when they already
 * have one.
 */
export async function createChecklistFromTemplate(
  tx: Tx,
  orgId: string,
  userId: string,
  createdBy: string | null,
): Promise<string | null> {
  const [list] = await tx
    .insert(onboardingChecklists)
    .values({ orgId, userId, createdBy })
    .onConflictDoNothing()
    .returning({ id: onboardingChecklists.id });
  if (!list) return null;
  const { steps } = await templateStepsOf(tx, orgId);
  if (steps.length)
    await tx.insert(onboardingSteps).values(
      steps.map((s, i) => ({
        orgId,
        checklistId: list.id,
        label: s.label,
        owner: s.owner,
        position: i,
      })),
    );
  await notify(tx, orgId, createdBy, [userId], {
    kind: "onboarding",
    title: "Welcome! Your getting-started checklist is ready",
    body: "Tick off your steps as you go; HR looks after the rest.",
    href: "/dashboard",
  });
  return list.id;
}

/** When someone joins through an invitation: starts their checklist if the business wants that. */
export async function autoStartOnboarding(tx: Tx, orgId: string, userId: string): Promise<void> {
  const [org] = await tx
    .select({ auto: organizations.onboardingAuto })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  if (org?.auto) await createChecklistFromTemplate(tx, orgId, userId, null);
}
