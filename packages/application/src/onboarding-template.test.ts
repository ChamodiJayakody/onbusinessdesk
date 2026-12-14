import { createDb, type Db } from "@obd/db";
import { DEFAULT_ONBOARDING_STEPS } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { acceptInvitation, inviteMember } from "./invitations";
import { createOrganization } from "./organizations";
import {
  addTemplateStep,
  deleteTemplateStep,
  getOnboarding,
  getOnboardingTemplate,
  moveTemplateStep,
  resetOnboardingTemplate,
  setOnboardingAuto,
  startOnboarding,
  updateTemplateStep,
} from "./people";
import { code, makeTeam, person } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const labels = (t: { steps: { label: string }[] }) => t.steps.map((s) => s.label);

describe.skipIf(!url)("onboarding template", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("starts with the usual steps and becomes the business's own when changed", async () => {
    const t = await makeTeam(db, "member");
    let tpl = await getOnboardingTemplate(db, t.owner, t.orgId);
    expect(tpl.custom).toBe(false);
    expect(tpl.auto).toBe(false); // test teams turn it off; a new business has it on
    expect(labels(tpl)).toEqual(DEFAULT_ONBOARDING_STEPS.map((s) => s.label));
    expect(tpl.steps[0]!.key).toBe("d0");

    // only people who run HR can see or change it
    expect(await code(getOnboardingTemplate(db, t.member, t.orgId))).toBe("FORBIDDEN");
    expect(await code(addTemplateStep(db, t.member, t.orgId, { label: "x" }))).toBe("FORBIDDEN");

    // changing a usual step by its "d" key makes the whole list the business's own
    await updateTemplateStep(db, t.owner, t.orgId, "d0", {
      label: "Signed contract received",
      owner: "hr",
    });
    await deleteTemplateStep(db, t.owner, t.orgId, "d2"); // EPF and ETF
    await addTemplateStep(db, t.owner, t.orgId, {
      label: "Shop safety walk-round",
      owner: "person",
    });
    tpl = await getOnboardingTemplate(db, t.owner, t.orgId);
    expect(tpl.custom).toBe(true);
    expect(tpl.steps).toHaveLength(DEFAULT_ONBOARDING_STEPS.length);
    expect(tpl.steps[0]!.label).toBe("Signed contract received");
    expect(labels(tpl)).not.toContain("Registered for EPF and ETF");
    expect(tpl.steps.at(-1)).toMatchObject({ label: "Shop safety walk-round", owner: "person" });

    // move the new step to the top
    const last = tpl.steps.at(-1)!.key;
    for (let i = 0; i < tpl.steps.length; i++)
      await moveTemplateStep(db, t.owner, t.orgId, last, "up");
    tpl = await getOnboardingTemplate(db, t.owner, t.orgId);
    expect(tpl.steps[0]!.label).toBe("Shop safety walk-round");
    expect(tpl.steps[1]!.label).toBe("Signed contract received");
    expect(await code(updateTemplateStep(db, t.owner, t.orgId, "d99", { label: "x" }))).toBe(
      "NOT_FOUND",
    );

    // a checklist started now copies the template; later changes don't touch it
    await startOnboarding(db, t.owner, t.orgId, t.member.userId);
    await addTemplateStep(db, t.owner, t.orgId, { label: "Later step" });
    const list = (await getOnboarding(db, t.owner, t.orgId)).checklists[0]!;
    expect(list.steps.map((s) => s.label)).toEqual(labels(tpl));

    // back to the usual steps
    await resetOnboardingTemplate(db, t.owner, t.orgId);
    tpl = await getOnboardingTemplate(db, t.owner, t.orgId);
    expect(tpl.custom).toBe(false);
    expect(labels(tpl)).toEqual(DEFAULT_ONBOARDING_STEPS.map((s) => s.label));
  });

  it("starts a checklist when someone joins, unless the business turned that off", async () => {
    const owner = person("owner");
    const org = await createOrganization(db, owner, { name: "Template Co" });
    await addTemplateStep(db, owner, org.id, { label: "Bring your NIC", owner: "person" });

    const ann = person("ann");
    const a = await inviteMember(db, owner, org.id, { email: ann.email, roleKey: "member" });
    await acceptInvitation(db, ann, a.token);
    const mine = (await getOnboarding(db, ann, org.id)).checklists;
    expect(mine).toHaveLength(1);
    expect(mine[0]!.steps.at(-1)).toMatchObject({ label: "Bring your NIC", canTick: true });

    await setOnboardingAuto(db, owner, org.id, false);
    expect((await getOnboardingTemplate(db, owner, org.id)).auto).toBe(false);
    const ben = person("ben");
    const b = await inviteMember(db, owner, org.id, { email: ben.email, roleKey: "member" });
    await acceptInvitation(db, ben, b.token);
    expect((await getOnboarding(db, ben, org.id)).checklists).toEqual([]);
  });
});
