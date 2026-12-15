import { createDb, type Db } from "@obd/db";
import { addDays, dateIn } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createEvent } from "./calendar";
import {
  calendarFeedFor,
  getMyCalendarLink,
  makeMyCalendarLink,
  removeMyCalendarLink,
} from "./calendar-feed";
import { setMemberStatus } from "./members";
import { createProject } from "./projects";
import { createTask } from "./tasks";
import { makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const BASE = "https://app.example.com";

describe.skipIf(!url)("calendar link", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  it("serves my own events and due tasks to my private link", async () => {
    const t = await makeTeam(db, "member");
    const today = dateIn(new Date(), "Asia/Colombo");
    const project = await createProject(db, t.owner, t.orgId, { name: "Shop fit-out" });
    await createTask(db, t.owner, t.orgId, project.id, {
      title: "Order shelves",
      dueDate: addDays(today, 3),
      assigneeIds: [t.member.userId],
    });
    await createTask(db, t.owner, t.orgId, project.id, {
      title: "Someone else's task",
      dueDate: addDays(today, 3),
    });
    await createEvent(db, t.owner, t.orgId, {
      title: "Supplier visit; bring samples",
      startDate: addDays(today, 1),
      startTime: "10:00",
      endTime: "11:00",
      attendeeIds: [t.member.userId],
    });

    expect((await getMyCalendarLink(db, t.member, t.orgId)).exists).toBe(false);
    const token = await makeMyCalendarLink(db, t.member, t.orgId);
    expect(token.startsWith(`${t.orgId}.`)).toBe(true);

    const feed = await calendarFeedFor(db, token, BASE);
    expect(feed).not.toBeNull();
    const ics = feed!.ics;
    expect(ics).toContain("BEGIN:VCALENDAR");
    expect(ics).toMatch(/X-WR-CALNAME:.+/);
    expect(ics).toMatch(/SUMMARY:Due: T-\d+ Order shelves/);
    expect(ics).not.toContain("Someone else");
    expect(ics).toContain("SUMMARY:Supplier visit\\; bring samples");
    // 10:00 in Colombo is 04:30 UTC
    expect(ics).toContain(`DTSTART:${addDays(today, 1).replace(/-/g, "")}T043000Z`);
    expect(ics).toContain(`URL:${BASE}/dashboard/`);
    expect((await getMyCalendarLink(db, t.member, t.orgId)).lastUsedAt).not.toBeNull();

    // wrong or old links give nothing
    expect(await calendarFeedFor(db, `${t.orgId}.not-the-right-secret-at-all`, BASE)).toBeNull();
    expect(await calendarFeedFor(db, "garbage", BASE)).toBeNull();
    const newer = await makeMyCalendarLink(db, t.member, t.orgId);
    expect(await calendarFeedFor(db, token, BASE)).toBeNull();
    expect(await calendarFeedFor(db, newer, BASE)).not.toBeNull();

    // someone disabled in the business: the link stops
    await setMemberStatus(db, t.owner, t.orgId, t.member.userId, "disabled");
    expect(await calendarFeedFor(db, newer, BASE)).toBeNull();
    await setMemberStatus(db, t.owner, t.orgId, t.member.userId, "active");

    await removeMyCalendarLink(db, t.member, t.orgId);
    expect(await calendarFeedFor(db, newer, BASE)).toBeNull();
  });
});
