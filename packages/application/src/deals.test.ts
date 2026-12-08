import { createDb, type Db } from "@obd/db";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import {
  createDeal,
  dealsForContact,
  deleteDeal,
  getDeal,
  getPipeline,
  makeClientFromDeal,
  makeProjectFromDeal,
  makeQuoteFromDeal,
  moveDeal,
  updateDeal,
} from "./deals";
import { getQuote } from "./quotes";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("sales pipeline", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup() {
    const t = await makeTeam(db, "project_manager", "member", "viewer");
    const client = await createContact(db, t.owner, t.orgId, { name: "Island Foods" });
    return { ...t, client };
  }

  it("adds deals, moves them on the board and adds up the pipeline", async () => {
    const t = await setup();
    const a = await createDeal(db, t.owner, t.orgId, {
      title: "New website",
      contactId: t.client.id,
      value: "150,000",
      stage: "proposal",
    });
    const b = await createDeal(db, t.project_manager, t.orgId, {
      title: "Mobile app",
      leadName: "Green Mart",
      leadEmail: "info@greenmart.lk",
      value: "400000",
    });
    const c = await createDeal(db, t.owner, t.orgId, {
      title: "Logo",
      leadName: "Hotel Kandy",
      value: "20000",
    });

    let p = await getPipeline(db, t.owner, t.orgId);
    expect(p.deals.map((d) => d.title).sort()).toEqual(["Logo", "Mobile app", "New website"]);
    // 150,000 × 50% + 400,000 × 10% + 20,000 × 10%
    expect(p.summary).toMatchObject({
      openCount: 3,
      openValue: "570000.00",
      weightedValue: "117000.00",
    });
    expect(p.deals.find((d) => d.title === "Mobile app")).toMatchObject({
      who: "Green Mart",
      isLead: true,
    });

    // drag "Logo" above "Mobile app" in the New lead column
    await moveDeal(db, t.owner, t.orgId, c.id, { stage: "lead", beforeId: b.id });
    p = await getPipeline(db, t.owner, t.orgId);
    expect(p.deals.filter((d) => d.stage === "lead").map((d) => d.title)).toEqual([
      "Logo",
      "Mobile app",
    ]);

    // win one, lose one
    await moveDeal(db, t.owner, t.orgId, a.id, { stage: "won" });
    await moveDeal(db, t.owner, t.orgId, c.id, { stage: "lost", lostReason: "Too expensive" });
    p = await getPipeline(db, t.owner, t.orgId);
    expect(p.summary).toMatchObject({
      openCount: 1,
      wonThisMonth: "150000.00",
      wonThisMonthCount: 1,
      winRate: 50,
    });
    expect((await getDeal(db, t.owner, t.orgId, c.id)).lostReason).toBe("Too expensive");
    // reopening clears the close
    await moveDeal(db, t.owner, t.orgId, c.id, { stage: "contacted" });
    expect(await getDeal(db, t.owner, t.orgId, c.id)).toMatchObject({
      closedAt: null,
      lostReason: null,
    });

    expect(
      (await getPipeline(db, t.owner, t.orgId, { status: "won" })).deals.map((d) => d.title),
    ).toEqual(["New website"]);
    expect((await dealsForContact(db, t.owner, t.orgId, t.client.id)).map((d) => d.title)).toEqual([
      "New website",
    ]);
  });

  it("turns a deal into a client, a quote and a project", async () => {
    const t = await setup();
    const { id } = await createDeal(db, t.owner, t.orgId, {
      title: "Website redesign",
      leadName: "Ceylon Tea Exports",
      leadEmail: "hello@ceylontea.lk",
      value: "250000",
      nextStep: "Includes hosting for one year",
    });
    expect(await code(makeQuoteFromDeal(db, t.owner, t.orgId, id))).toBe("VALIDATION"); // no client yet
    let d = await getDeal(db, t.owner, t.orgId, id);
    expect(d).toMatchObject({ canMakeClient: true, canMakeQuote: false, canMakeProject: false });

    const { contactId } = await makeClientFromDeal(db, t.owner, t.orgId, id);
    const { quoteId } = await makeQuoteFromDeal(db, t.owner, t.orgId, id);
    d = await getDeal(db, t.owner, t.orgId, id);
    expect(d).toMatchObject({
      contactId,
      who: "Ceylon Tea Exports",
      stage: "proposal",
      hasQuote: true,
    });
    const quote = await getQuote(db, t.owner, t.orgId, quoteId, "2026-12-08");
    expect(quote.total).toBe("250000.00");
    expect(quote.lines[0]!.description).toBe("Website redesign");
    expect(await code(makeQuoteFromDeal(db, t.owner, t.orgId, id))).toBe("CONFLICT");

    expect(await code(makeProjectFromDeal(db, t.owner, t.orgId, id))).toBe("CONFLICT"); // not won
    await moveDeal(db, t.owner, t.orgId, id, { stage: "won" });
    const { projectId } = await makeProjectFromDeal(db, t.owner, t.orgId, id);
    d = await getDeal(db, t.owner, t.orgId, id);
    expect(d.project).toMatchObject({ id: projectId, name: "Website redesign" });
  });

  it("keeps deals to the people allowed to see and change them", async () => {
    const t = await setup();
    const mine = await createDeal(db, t.project_manager, t.orgId, {
      title: "PM deal",
      leadName: "A",
      value: "1",
    });
    const other = await createDeal(db, t.owner, t.orgId, {
      title: "Owner deal",
      leadName: "B",
      value: "1",
      ownerId: t.member.userId,
    });
    // members can't add deals, but see the ones they own
    expect(
      await code(createDeal(db, t.member, t.orgId, { title: "X", leadName: "Y", value: "1" })),
    ).toBe("FORBIDDEN");
    expect((await getPipeline(db, t.member, t.orgId)).deals.map((d) => d.title)).toEqual([
      "Owner deal",
    ]);
    expect(await code(getDeal(db, t.member, t.orgId, mine.id))).toBe("NOT_FOUND");
    // members can't move them either (no "edit a client")
    expect(await code(moveDeal(db, t.member, t.orgId, other.id, { stage: "won" }))).toBe(
      "FORBIDDEN",
    );
    // project managers see everything; can they hand a deal to someone else?
    const pm = await getPipeline(db, t.project_manager, t.orgId);
    expect(pm.deals).toHaveLength(2);
    expect(
      await code(
        updateDeal(db, t.owner, t.orgId, mine.id, { title: "PM deal", leadName: "A", value: "x" }),
      ),
    ).toBe("VALIDATION");
    expect(await code(createDeal(db, t.owner, t.orgId, { title: "Nobody", value: "1" }))).toBe(
      "VALIDATION",
    );
    await deleteDeal(db, t.owner, t.orgId, other.id);
    expect(await code(getDeal(db, t.owner, t.orgId, other.id))).toBe("NOT_FOUND");
  });
});
