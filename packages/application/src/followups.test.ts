import { createDb, type Db } from "@obd/db";
import { addDays, dateIn } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createContact } from "./contacts";
import { createDeal } from "./deals";
import {
  createFollowUp,
  deleteFollowUp,
  followUpsFor,
  listFollowUps,
  myFollowUpsDue,
  setFollowUpDone,
} from "./followups";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;

describe.skipIf(!url)("follow-ups", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("adds follow-ups to deals and clients, sorts them by day and ticks them off", async () => {
    const t = await makeTeam(db, "project_manager", "member", "viewer");
    const today = dateIn(new Date(), "Asia/Colombo");
    const client = await createContact(db, t.owner, t.orgId, { name: "Island Foods" });
    const deal = await createDeal(db, t.owner, t.orgId, {
      title: "New website",
      contactId: client.id,
      value: "150,000",
      stage: "proposal",
    });

    // a deal's client is linked by itself
    const late = await createFollowUp(db, t.owner, t.orgId, {
      title: "Call about the proposal",
      kind: "call",
      dueDate: addDays(today, -2),
      dealId: deal.id,
    });
    const now = await createFollowUp(db, t.owner, t.orgId, {
      title: "Send the revised quote",
      kind: "email",
      dueDate: today,
      dueTime: "15:30",
      contactId: client.id,
    });
    const later = await createFollowUp(db, t.owner, t.orgId, {
      title: "Visit the office",
      kind: "visit",
      dueDate: addDays(today, 5),
      assigneeId: t.project_manager.userId,
    });

    const due = await listFollowUps(db, t.owner, t.orgId, { view: "due" });
    expect(due.items.map((f) => f.id)).toEqual([late.id, now.id]);
    expect(due.items[0]).toMatchObject({ state: "overdue", contact: { name: "Island Foods" } });
    expect(due.items[1]).toMatchObject({ state: "today", dueTime: "15:30" });
    expect(due.counts).toEqual({ due: 2, overdue: 1, upcoming: 1 });

    expect(
      (await followUpsFor(db, t.owner, t.orgId, { dealId: deal.id })).open.map((f) => f.id),
    ).toEqual([late.id]);
    expect(
      (await followUpsFor(db, t.owner, t.orgId, { contactId: client.id })).open
        .map((f) => f.id)
        .sort(),
    ).toEqual([late.id, now.id].sort());

    expect(await myFollowUpsDue(db, t.owner, t.orgId)).toEqual({ due: 2, overdue: 1 });
    expect(await myFollowUpsDue(db, t.project_manager, t.orgId)).toEqual({ due: 0, overdue: 0 });

    await setFollowUpDone(db, t.owner, t.orgId, late.id, true);
    expect((await listFollowUps(db, t.owner, t.orgId, { view: "done" })).items[0]?.id).toBe(
      late.id,
    );
    expect((await myFollowUpsDue(db, t.owner, t.orgId))?.due).toBe(1);
    await setFollowUpDone(db, t.owner, t.orgId, late.id, false);
    expect((await myFollowUpsDue(db, t.owner, t.orgId))?.overdue).toBe(1);

    // the project manager sees everyone's (they see every client) and can tick theirs off
    const pm = await listFollowUps(db, t.project_manager, t.orgId, { view: "upcoming", mine: "1" });
    expect(pm.items.map((f) => f.id)).toEqual([later.id]);
    await deleteFollowUp(db, t.project_manager, t.orgId, later.id);
  });

  it("keeps follow-ups to the people allowed to see them", async () => {
    const t = await makeTeam(db, "member", "viewer");
    const other = await makeTeam(db, "member");
    const today = dateIn(new Date(), "Asia/Colombo");
    const mine = await createFollowUp(db, t.owner, t.orgId, {
      title: "Ask Dilini to call",
      dueDate: today,
      assigneeId: t.member.userId,
    });
    await createFollowUp(db, t.owner, t.orgId, { title: "Owner only", dueDate: today });

    // members see only the ones assigned to them, and can't add or tick off
    const m = await listFollowUps(db, t.member, t.orgId, { view: "due" });
    expect(m.items.map((f) => f.id)).toEqual([mine.id]);
    expect(m.canCreate).toBe(false);
    expect(m.items[0]?.canEdit).toBe(false);
    expect(await code(createFollowUp(db, t.member, t.orgId, { title: "x", dueDate: today }))).toBe(
      "FORBIDDEN",
    );
    expect(await code(setFollowUpDone(db, t.member, t.orgId, mine.id, true))).toBe("FORBIDDEN");
    expect(await code(listFollowUps(db, t.viewer, t.orgId))).toBe("FORBIDDEN");
    expect(await myFollowUpsDue(db, t.viewer, t.orgId)).toBeNull();

    // nothing crosses businesses; bad links are refused
    expect(await code(setFollowUpDone(db, other.owner, other.orgId, mine.id, true))).toBe(
      "NOT_FOUND",
    );
    expect(
      await code(
        createFollowUp(db, t.owner, t.orgId, {
          title: "Wrong person",
          dueDate: today,
          assigneeId: other.member.userId,
        }),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        createFollowUp(db, t.owner, t.orgId, {
          title: "Bad time",
          dueDate: today,
          dueTime: "25:00",
        }),
      ),
    ).toBe("VALIDATION");
  });
});
