import { createDb, type Db } from "@obd/db";
import { addDays, dateIn } from "@obd/domain";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createEvent,
  eventsOnDay,
  deleteEvent,
  eventFormOptions,
  getCalendar,
  getEvent,
  getEventIcs,
  updateEvent,
  upcomingEvents,
} from "./calendar";
import { createContact } from "./contacts";
import { createInvoice, issueInvoice } from "./invoices";
import { addProjectMember, createProject } from "./projects";
import { createTask } from "./tasks";
import { code, makeTeam } from "./test-helpers";

const url = process.env.DATABASE_URL_APP;
const today = () => dateIn(new Date(), "Asia/Colombo");

describe.skipIf(!url)("calendar", () => {
  let db: Db;
  let close: () => Promise<void>;
  beforeAll(() => {
    ({ db, close } = createDb(url!, { max: 4 }));
  });
  afterAll(async () => {
    await close();
  });

  async function setup() {
    const t = await makeTeam(db, "admin", "member", "viewer", "finance_manager");
    const client = await createContact(db, t.owner, t.orgId, { name: "Acme Ltd" });
    const day = today();
    const project = await createProject(db, t.owner, t.orgId, {
      name: "Website",
      clientId: client.id,
      startDate: day,
      dueDate: addDays(day, 10),
    });
    const hidden = await createProject(db, t.owner, t.orgId, { name: "Secret", dueDate: day });
    await addProjectMember(db, t.owner, t.orgId, project.id, t.member.userId);
    await addProjectMember(db, t.owner, t.orgId, project.id, t.viewer.userId);
    await createTask(db, t.owner, t.orgId, project.id, {
      title: "Home page",
      dueDate: addDays(day, 2),
      assigneeIds: [t.member.userId],
    });
    await createTask(db, t.owner, t.orgId, hidden.id, { title: "Hidden task", dueDate: day });
    const inv = await createInvoice(db, t.owner, t.orgId, {
      contactId: client.id,
      projectId: project.id,
      dueDate: addDays(day, 5),
      lines: [{ description: "Work", quantity: "1", unitPrice: "1000", taxRate: "" }],
    });
    await issueInvoice(db, t.owner, t.orgId, inv.id, { issueDate: day });
    return { ...t, client, project, day };
  }

  const range = (day: string) => ({ from: addDays(day, -3), to: addDays(day, 20) });

  it("makes, shows, changes and deletes events", async () => {
    const t = await setup();
    const { id } = await createEvent(db, t.member, t.orgId, {
      title: "Client call",
      location: "Zoom",
      startDate: addDays(t.day, 1),
      startTime: "10:00",
      endTime: "11:30",
      projectId: t.project.id,
      attendeeIds: [t.owner.userId],
    });
    const e = await getEvent(db, t.member, t.orgId, id);
    expect(e).toMatchObject({
      title: "Client call",
      startTime: "10:00",
      endTime: "11:30",
      project: { name: "Website" },
      canEdit: true,
    });
    expect(e.attendees.map((a) => a.userId)).toEqual([t.owner.userId]);

    // the viewer sees it but can't change it; the admin can
    expect((await getEvent(db, t.viewer, t.orgId, id)).canEdit).toBe(false);
    expect(
      await code(
        updateEvent(db, t.viewer, t.orgId, id, {
          title: "Hacked",
          startDate: t.day,
          startTime: "09:00",
        }),
      ),
    ).toBe("FORBIDDEN");
    await updateEvent(db, t.admin, t.orgId, id, {
      title: "Client call (moved)",
      startDate: addDays(t.day, 2),
      startTime: "14:00",
      visibility: "invited",
      attendeeIds: [t.member.userId],
    });
    const moved = await getEvent(db, t.member, t.orgId, id);
    expect(moved).toMatchObject({ startTime: "14:00", endTime: "15:00", visibility: "invited" });

    // "invited": the viewer no longer sees it
    expect(await code(getEvent(db, t.viewer, t.orgId, id))).toBe("NOT_FOUND");
    // …until they are invited
    await updateEvent(db, t.member, t.orgId, id, {
      title: "Client call (moved)",
      startDate: addDays(t.day, 2),
      startTime: "14:00",
      visibility: "invited",
      attendeeIds: [t.member.userId, t.viewer.userId],
    });
    expect((await getEvent(db, t.viewer, t.orgId, id)).canEdit).toBe(false);
    expect((await upcomingEvents(db, t.viewer, t.orgId)).map((e) => e.title)).toEqual([
      "Client call (moved)",
    ]);
    const ics = await getEventIcs(db, t.member, t.orgId, id);
    expect(ics.filename).toBe("Client-call-moved.ics");
    expect(ics.ics).toContain("SUMMARY:Client call (moved)");

    // viewers can't add events; bad input is refused
    expect(
      await code(
        createEvent(db, t.viewer, t.orgId, { title: "Mine", startDate: t.day, startTime: "09:00" }),
      ),
    ).toBe("FORBIDDEN");
    expect(
      await code(createEvent(db, t.member, t.orgId, { title: "No time", startDate: t.day })),
    ).toBe("VALIDATION");
    expect(
      await code(
        createEvent(db, t.member, t.orgId, {
          title: "Backwards",
          startDate: t.day,
          startTime: "10:00",
          endTime: "09:00",
        }),
      ),
    ).toBe("VALIDATION");
    expect(
      await code(
        createEvent(db, t.member, t.orgId, {
          title: "Stranger",
          startDate: t.day,
          startTime: "10:00",
          attendeeIds: ["11111111-2222-4333-8444-555555555555"],
        }),
      ),
    ).toBe("VALIDATION");

    expect(await code(deleteEvent(db, t.viewer, t.orgId, id))).toBe("FORBIDDEN");
    await deleteEvent(db, t.member, t.orgId, id);
    expect(await code(getEvent(db, t.member, t.orgId, id))).toBe("NOT_FOUND");
  });

  it("puts tasks, projects, invoices and events on one calendar, each by its own rules", async () => {
    const t = await setup();
    await createEvent(db, t.owner, t.orgId, {
      title: "Poya holiday",
      allDay: "on",
      startDate: addDays(t.day, 3),
      endDate: addDays(t.day, 4),
    });
    const owner = await getCalendar(db, t.owner, t.orgId, range(t.day));
    const titles = owner.items.map((i) => i.title);
    expect(titles).toEqual(
      expect.arrayContaining([
        "T-1 Home page",
        "T-2 Hidden task",
        "Website starts",
        "Website due",
        "Secret due",
        "INV-0001 due",
        "Poya holiday",
      ]),
    );
    expect(owner.items.find((i) => i.title === "Poya holiday")?.days).toEqual([
      addDays(t.day, 3),
      addDays(t.day, 4),
    ]);
    expect(owner.kinds).toEqual(["event", "task", "project", "invoice", "leave", "holiday"]);

    // members see only their projects, and no invoices
    const member = await getCalendar(db, t.member, t.orgId, range(t.day));
    expect(member.kinds).toEqual(["event", "task", "project", "leave", "holiday"]);
    expect(member.items.map((i) => i.title).sort()).toEqual(
      ["Poya holiday", "T-1 Home page", "Website due", "Website starts"].sort(),
    );
    // "mine": tasks I'm on and events I'm in
    const mine = await getCalendar(db, t.member, t.orgId, { ...range(t.day), mine: true });
    expect(mine.items.map((i) => i.title).sort()).toEqual(
      ["T-1 Home page", "Website due", "Website starts"].sort(),
    );
    // filter by kind
    const onlyInvoices = await getCalendar(db, t.finance_manager, t.orgId, {
      ...range(t.day),
      kinds: ["invoice"],
    });
    expect(onlyInvoices.items.map((i) => i.title)).toEqual(["INV-0001 due"]);
    expect(
      await code(getCalendar(db, t.owner, t.orgId, { from: t.day, to: addDays(t.day, 400) })),
    ).toBe("VALIDATION");

    expect((await upcomingEvents(db, t.member, t.orgId)).map((e) => e.title)).toEqual([
      "Poya holiday",
    ]);
    const options = await eventFormOptions(db, t.member, t.orgId);
    expect(options.projects.map((p) => p.name)).toEqual(["Website"]);
    expect(options.people).toHaveLength(5);
    expect(options.canCreate).toBe(true);
  });
  it("lists every event on one day for the home timeline, finished ones too", async () => {
    const t = await setup();
    await createEvent(db, t.member, t.orgId, {
      title: "Early stand-up",
      startDate: t.day,
      startTime: "00:15",
      endTime: "00:30",
    });
    await createEvent(db, t.member, t.orgId, {
      title: "Office closed",
      allDay: "on",
      startDate: t.day,
    });
    await createEvent(db, t.member, t.orgId, {
      title: "Overnight run",
      startDate: addDays(t.day, -1),
      startTime: "22:00",
      endDate: t.day,
      endTime: "02:00",
    });
    await createEvent(db, t.member, t.orgId, {
      title: "Tomorrow",
      startDate: addDays(t.day, 1),
      startTime: "09:00",
    });
    const day = await eventsOnDay(db, t.member, t.orgId);
    expect(day.day).toBe(t.day);
    expect(day.now).toMatch(/^\d\d:\d\d$/);
    const byTitle = Object.fromEntries(day.events.map((e) => [e.title, e]));
    expect(Object.keys(byTitle).sort()).toEqual([
      "Early stand-up",
      "Office closed",
      "Overnight run",
    ]);
    expect(byTitle["Overnight run"]).toMatchObject({ start: "00:00", end: "02:00" });
    expect(byTitle["Office closed"]).toMatchObject({ allDay: true, start: null });
    // viewers can read the calendar but see only what they are invited to or open to all
    expect(await code(eventsOnDay(db, t.viewer, t.orgId))).not.toBe("FORBIDDEN");
  });
});
