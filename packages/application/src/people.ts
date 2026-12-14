import {
  auditEvents,
  customRoles,
  departments,
  memberships,
  onboardingChecklists,
  onboardingSteps,
  onboardingTemplateSteps,
  organizations,
  publicHolidays,
  staffProfiles,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  closedOn,
  dateIn,
  departmentInfo,
  displayName,
  EMPLOYMENT_TYPES,
  HOLIDAY_KINDS,
  HOLIDAY_SETS,
  isDepartmentKey,
  MAX_ONBOARDING_STEPS,
  ONBOARDING_OWNERS,
  serviceLength,
  SRI_LANKA_HOLIDAYS,
  type ClosedDays,
  type EmploymentType,
  type HolidayKind,
  type OnboardingOwner,
} from "@obd/domain";
import { and, asc, eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { optionalDate, optionalEmail, optionalText, optionalUuid, parseInput } from "./input";
import { scopeOf } from "./invoices";
import { createChecklistFromTemplate, templateStepsOf } from "./onboarding-template-core";
import type { Actor } from "./organizations";
import type { Person } from "./tasks";

/**
 * People & HR: the staff directory, private staff details, public holidays and onboarding.
 *  - everyone sees the directory (job title, department, manager, work phone, start date)
 *  - private details (personal contact, address, emergency contact) are seen by the person and by
 *    people with `hr.staff.manage`; HR notes only by the latter. This is deliberately separate from
 *    Team & access: changing someone's role doesn't show their private details, and the other way round
 *  - holidays are seen by everyone and set by people with `hr.leave.manage`
 *  - onboarding checklists are run by `hr.staff.manage`; the new person sees theirs and ticks
 *    the steps meant for them
 */

const NOT_FOUND = (what = "Person") => new AppError("NOT_FOUND", `${what} not found.`);
const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");

async function hrRights(tx: Tx, actor: Actor, orgId: string) {
  await authorize(tx, actor, orgId, "hr.staff.read");
  const [staff, leave] = await Promise.all([
    scopeOf(tx, actor, orgId, "hr.staff.manage"),
    scopeOf(tx, actor, orgId, "hr.leave.manage"),
  ]);
  return { canManageStaff: staff === "ALL", canManageHolidays: leave === "ALL" };
}

async function todayOf(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ tz: organizations.timezone })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return dateIn(new Date(), org?.tz ?? "Asia/Colombo");
}

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  entityType: string,
  id: string,
  data: object,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType,
    entityId: id,
    data,
  });
}

/** Active members of the business, by name. */
export async function activePeople(tx: Tx, orgId: string): Promise<Person[]> {
  const rows = await tx
    .select({ userId: users.id, fullName: users.fullName, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")));
  return rows
    .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

async function isActiveMember(tx: Tx, orgId: string, userId: string) {
  const [m] = await tx
    .select({ id: memberships.id })
    .from(memberships)
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
      ),
    );
  return Boolean(m);
}

/** The departments a person can be put in (switched on), with the names the business uses. */
async function departmentChoices(tx: Tx, orgId: string) {
  const rows = await tx
    .select({ id: departments.id, key: departments.key, name: departments.name })
    .from(departments)
    .where(and(eq(departments.orgId, orgId), eq(departments.active, true)));
  return rows
    .filter((r) => isDepartmentKey(r.key) && departmentInfo(r.key).available)
    .map((r) => ({ id: r.id, name: r.name }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- staff directory ----------

export type StaffRow = {
  person: Person;
  email: string;
  roleKey: string;
  /** Their custom role's name, if they have one. */
  roleName: string | null;
  jobTitle: string | null;
  department: { id: string; name: string } | null;
  manager: Person | null;
  employmentType: EmploymentType | null;
  startDate: string | null;
  service: string | null;
  workPhone: string | null;
};

export type StaffPrivate = {
  personalPhone: string | null;
  personalEmail: string | null;
  homeAddress: string | null;
  emergencyName: string | null;
  emergencyRelation: string | null;
  emergencyPhone: string | null;
};

export type StaffDetail = StaffRow & {
  /** Null when you may not see them. */
  private: StaffPrivate | null;
  /** HR only. */
  hrNotes: string | null;
  isMe: boolean;
  canEditWork: boolean;
  canEditPrivate: boolean;
  /** The people who report to this person. */
  reports: Person[];
};

const mgr = alias(users, "mgr");

function directoryQuery(tx: Tx, orgId: string) {
  return tx
    .select({
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      roleKey: memberships.roleKey,
      roleName: customRoles.name,
      jobTitle: staffProfiles.jobTitle,
      departmentId: departments.id,
      departmentName: departments.name,
      managerId: mgr.id,
      managerName: mgr.fullName,
      managerEmail: mgr.email,
      employmentType: staffProfiles.employmentType,
      startDate: staffProfiles.startDate,
      workPhone: staffProfiles.workPhone,
    })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .leftJoin(customRoles, eq(customRoles.id, memberships.customRoleId))
    .leftJoin(
      staffProfiles,
      and(eq(staffProfiles.orgId, memberships.orgId), eq(staffProfiles.userId, users.id)),
    )
    .leftJoin(departments, eq(departments.id, staffProfiles.departmentId))
    .leftJoin(mgr, eq(mgr.id, staffProfiles.managerUserId))
    .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")))
    .$dynamic();
}
type DirRow = Awaited<ReturnType<ReturnType<typeof directoryQuery>["execute"]>>[number];

function toStaffRow(r: DirRow, today: string): StaffRow {
  return {
    person: { userId: r.userId, name: displayName(r.fullName, r.email) },
    email: r.email,
    roleKey: r.roleKey,
    roleName: r.roleName,
    jobTitle: r.jobTitle,
    department:
      r.departmentId && r.departmentName ? { id: r.departmentId, name: r.departmentName } : null,
    manager:
      r.managerId && r.managerEmail
        ? { userId: r.managerId, name: displayName(r.managerName, r.managerEmail) }
        : null,
    employmentType: (r.employmentType as EmploymentType | null) ?? null,
    startDate: r.startDate,
    service: r.startDate ? serviceLength(r.startDate, today) : null,
    workPhone: r.workPhone,
  };
}

export type StaffDirectory = {
  today: string;
  staff: StaffRow[];
  departments: { id: string; name: string }[];
  canManage: boolean;
};

/** Everyone in the business, with the details anyone may see. */
export async function listStaff(db: Db, actor: Actor, orgId: string): Promise<StaffDirectory> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManageStaff } = await hrRights(tx, actor, orgId);
    const today = await todayOf(tx, orgId);
    const rows = await directoryQuery(tx, orgId);
    return {
      today,
      staff: rows
        .map((r) => toStaffRow(r, today))
        .sort((a, b) => a.person.name.localeCompare(b.person.name)),
      departments: await departmentChoices(tx, orgId),
      canManage: canManageStaff,
    };
  });
}

/** One person's page: the directory details, plus private ones if it's you or you run HR. */
export async function getStaff(
  db: Db,
  actor: Actor,
  orgId: string,
  userId: string,
): Promise<StaffDetail & { people: Person[]; departments: { id: string; name: string }[] }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManageStaff } = await hrRights(tx, actor, orgId);
    if (!z.uuid().safeParse(userId).success) throw NOT_FOUND();
    const today = await todayOf(tx, orgId);
    const [row] = await directoryQuery(tx, orgId).where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.status, "active"),
        eq(memberships.userId, userId),
      ),
    );
    if (!row) throw NOT_FOUND();
    const isMe = userId === actor.userId;
    const seePrivate = isMe || canManageStaff;
    const [priv] = seePrivate
      ? await tx
          .select({
            personalPhone: staffProfiles.personalPhone,
            personalEmail: staffProfiles.personalEmail,
            homeAddress: staffProfiles.homeAddress,
            emergencyName: staffProfiles.emergencyName,
            emergencyRelation: staffProfiles.emergencyRelation,
            emergencyPhone: staffProfiles.emergencyPhone,
            hrNotes: staffProfiles.hrNotes,
          })
          .from(staffProfiles)
          .where(and(eq(staffProfiles.orgId, orgId), eq(staffProfiles.userId, userId)))
      : [];
    const reports = await tx
      .select({ userId: users.id, fullName: users.fullName, email: users.email })
      .from(staffProfiles)
      .innerJoin(users, eq(users.id, staffProfiles.userId))
      .innerJoin(
        memberships,
        and(eq(memberships.orgId, staffProfiles.orgId), eq(memberships.userId, users.id)),
      )
      .where(
        and(
          eq(staffProfiles.orgId, orgId),
          eq(staffProfiles.managerUserId, userId),
          eq(memberships.status, "active"),
        ),
      );
    const empty: StaffPrivate = {
      personalPhone: null,
      personalEmail: null,
      homeAddress: null,
      emergencyName: null,
      emergencyRelation: null,
      emergencyPhone: null,
    };
    return {
      ...toStaffRow(row, today),
      private: seePrivate
        ? {
            ...empty,
            ...(priv
              ? {
                  personalPhone: priv.personalPhone,
                  personalEmail: priv.personalEmail,
                  homeAddress: priv.homeAddress,
                  emergencyName: priv.emergencyName,
                  emergencyRelation: priv.emergencyRelation,
                  emergencyPhone: priv.emergencyPhone,
                }
              : {}),
          }
        : null,
      hrNotes: canManageStaff ? (priv?.hrNotes ?? null) : null,
      isMe,
      canEditWork: canManageStaff,
      canEditPrivate: seePrivate,
      reports: reports
        .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      people: canManageStaff ? await activePeople(tx, orgId) : [],
      departments: canManageStaff ? await departmentChoices(tx, orgId) : [],
    };
  });
}

async function upsertProfile(
  tx: Tx,
  actor: Actor,
  orgId: string,
  userId: string,
  values: Partial<typeof staffProfiles.$inferInsert>,
) {
  await tx
    .insert(staffProfiles)
    .values({ orgId, userId, ...values, updatedBy: actor.userId })
    .onConflictDoUpdate({
      target: [staffProfiles.orgId, staffProfiles.userId],
      set: { ...values, updatedBy: actor.userId, updatedAt: new Date() },
    });
}

const phone = optionalText(40);

/** Only the fields the form sent, so a partial save never clears the others. */
function sent<T extends object>(q: T, input: unknown): Partial<T> {
  const keys = new Set(input && typeof input === "object" ? Object.keys(input) : []);
  return Object.fromEntries(Object.entries(q).filter(([k]) => keys.has(k))) as Partial<T>;
}

const workInput = z.object({
  jobTitle: optionalText(80),
  departmentId: optionalUuid,
  managerUserId: optionalUuid,
  employmentType: z.preprocess(
    (v) => (v === "" || v == null ? null : v),
    z.enum(EMPLOYMENT_TYPES, "Choose the kind of job").nullable(),
  ),
  startDate: optionalDate,
  workPhone: phone,
});

/** Job title, department, manager, kind of job, start date and work phone (HR only). */
export async function updateStaffWork(
  db: Db,
  actor: Actor,
  orgId: string,
  userId: string,
  input: unknown,
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManageStaff } = await hrRights(tx, actor, orgId);
    if (!canManageStaff) throw FORBIDDEN();
    if (!z.uuid().safeParse(userId).success || !(await isActiveMember(tx, orgId, userId)))
      throw NOT_FOUND();
    const q = sent(parseInput(workInput, input), input);
    if (q.managerUserId) {
      if (q.managerUserId === userId)
        throw new AppError("VALIDATION", "Someone can't be their own manager.");
      if (!(await isActiveMember(tx, orgId, q.managerUserId)))
        throw new AppError("VALIDATION", "Choose a manager from the team.");
    }
    if (
      q.departmentId &&
      !(await departmentChoices(tx, orgId)).some((d) => d.id === q.departmentId)
    )
      throw new AppError("VALIDATION", "Choose a department that is switched on.");
    await upsertProfile(tx, actor, orgId, userId, q);
    await audit(tx, actor, orgId, "hr.staff.work", "user", userId, q);
  });
}

const privateInput = z.object({
  personalPhone: phone,
  personalEmail: optionalEmail,
  homeAddress: optionalText(300),
  emergencyName: optionalText(120),
  emergencyRelation: optionalText(40),
  emergencyPhone: phone,
  hrNotes: optionalText(2000),
});

/** Personal contact, address and emergency contact (the person or HR); HR notes (HR only). */
export async function updateStaffPrivate(
  db: Db,
  actor: Actor,
  orgId: string,
  userId: string,
  input: unknown,
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManageStaff } = await hrRights(tx, actor, orgId);
    if (!z.uuid().safeParse(userId).success || !(await isActiveMember(tx, orgId, userId)))
      throw NOT_FOUND();
    if (userId !== actor.userId && !canManageStaff) throw FORBIDDEN();
    const { hrNotes, ...rest } = sent(parseInput(privateInput, input), input);
    const q = canManageStaff && hrNotes !== undefined ? { ...rest, hrNotes } : rest;
    if (!Object.keys(q).length) return;
    await upsertProfile(tx, actor, orgId, userId, q);
    // which fields changed, not their values: private details stay out of the audit log
    await audit(tx, actor, orgId, "hr.staff.private", "user", userId, { fields: Object.keys(q) });
  });
}

// ---------- public holidays ----------

export type HolidayRow = {
  id: string;
  date: string;
  name: string;
  kind: HolidayKind;
  dayOff: boolean;
};

/** Days the business is closed between two dates (inclusive), for counting leave. */
export async function closedDaysBetween(
  tx: Tx,
  orgId: string,
  from: string,
  to: string,
): Promise<ClosedDays> {
  const rows = await tx
    .select({ date: publicHolidays.date })
    .from(publicHolidays)
    .where(
      and(
        eq(publicHolidays.orgId, orgId),
        eq(publicHolidays.dayOff, true),
        gte(publicHolidays.date, from),
        lte(publicHolidays.date, to),
      ),
    );
  return new Set(rows.map((r) => r.date));
}

/** Holidays between two days, for the calendar and Home. */
export async function holidaysBetween(
  tx: Tx,
  orgId: string,
  from: string,
  to: string,
): Promise<HolidayRow[]> {
  const rows = await tx
    .select({
      id: publicHolidays.id,
      date: publicHolidays.date,
      name: publicHolidays.name,
      kind: publicHolidays.kind,
      dayOff: publicHolidays.dayOff,
    })
    .from(publicHolidays)
    .where(
      and(
        eq(publicHolidays.orgId, orgId),
        gte(publicHolidays.date, from),
        lte(publicHolidays.date, to),
      ),
    )
    .orderBy(asc(publicHolidays.date), asc(publicHolidays.name))
    .limit(400);
  return rows.map((r) => ({ ...r, kind: r.kind as HolidayKind }));
}

export type HolidaysPage = {
  today: string;
  year: number;
  holidays: HolidayRow[];
  /** Years with a gazetted list we can add in one go. */
  presetYears: number[];
  canManage: boolean;
};

/** A year's holidays. */
export async function listHolidays(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown = {},
): Promise<HolidaysPage> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManageHolidays } = await hrRights(tx, actor, orgId);
    const today = await todayOf(tx, orgId);
    const q = parseInput(
      z.object({ year: z.coerce.number().int().min(2000).max(2100).optional() }),
      input ?? {},
    );
    const year = q.year ?? Number(today.slice(0, 4));
    return {
      today,
      year,
      holidays: await holidaysBetween(tx, orgId, `${year}-01-01`, `${year}-12-31`),
      presetYears: Object.keys(SRI_LANKA_HOLIDAYS).map(Number),
      canManage: canManageHolidays,
    };
  });
}

async function holidayRights(tx: Tx, actor: Actor, orgId: string) {
  const { canManageHolidays } = await hrRights(tx, actor, orgId);
  if (!canManageHolidays) throw FORBIDDEN();
}

const importInput = z.object({
  year: z.coerce.number().int(),
  set: z.enum(HOLIDAY_SETS, "Choose which holidays you close on"),
});

/** Adds Sri Lanka's gazetted holidays for a year; days already there are left as they are. */
export async function importSriLankaHolidays(db: Db, actor: Actor, orgId: string, input: unknown) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await holidayRights(tx, actor, orgId);
    const q = parseInput(importInput, input);
    const preset = SRI_LANKA_HOLIDAYS[q.year];
    if (!preset)
      throw new AppError("VALIDATION", `We don't have the gazetted list for ${q.year} yet.`);
    const added = await tx
      .insert(publicHolidays)
      .values(preset.map((h) => ({ orgId, ...h, dayOff: closedOn(h.kind, q.set) })))
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    await audit(tx, actor, orgId, "hr.holiday.import", "organization", orgId, {
      year: q.year,
      set: q.set,
      added: added.length,
    });
    return { added: added.length };
  });
}

const holidayInput = z.object({
  date: z.iso.date("Enter the date"),
  name: z
    .string()
    .trim()
    .min(1, "Give the holiday a name")
    .max(80, "Keep the name under 80 characters"),
  kind: z.preprocess((v) => (v === "" || v == null ? "company" : v), z.enum(HOLIDAY_KINDS)),
  dayOff: z.preprocess((v) => v === true || v === "on" || v === "true", z.boolean()),
});

/** Adds one holiday, such as a day the business closes for its anniversary. */
export async function addHoliday(db: Db, actor: Actor, orgId: string, input: unknown) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await holidayRights(tx, actor, orgId);
    const q = parseInput(holidayInput, input);
    const [row] = await tx
      .insert(publicHolidays)
      .values({ orgId, ...q })
      .onConflictDoNothing()
      .returning({ id: publicHolidays.id });
    if (!row) throw new AppError("VALIDATION", "That holiday is already on the list.");
    await audit(tx, actor, orgId, "hr.holiday.add", "public_holiday", row.id, q);
    return { id: row.id };
  });
}

async function loadHoliday(tx: Tx, orgId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw NOT_FOUND("Holiday");
  const [row] = await tx
    .select()
    .from(publicHolidays)
    .where(and(eq(publicHolidays.orgId, orgId), eq(publicHolidays.id, id)));
  if (!row) throw NOT_FOUND("Holiday");
  return row;
}

/** Whether the business closes on this day (leave then doesn't count it). */
export async function setHolidayDayOff(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  dayOff: boolean,
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await holidayRights(tx, actor, orgId);
    const row = await loadHoliday(tx, orgId, id);
    await tx.update(publicHolidays).set({ dayOff }).where(eq(publicHolidays.id, row.id));
    await audit(tx, actor, orgId, "hr.holiday.day_off", "public_holiday", row.id, { dayOff });
  });
}

export async function deleteHoliday(db: Db, actor: Actor, orgId: string, id: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await holidayRights(tx, actor, orgId);
    const row = await loadHoliday(tx, orgId, id);
    await tx.delete(publicHolidays).where(eq(publicHolidays.id, row.id));
    await audit(tx, actor, orgId, "hr.holiday.delete", "public_holiday", row.id, {
      date: row.date,
      name: row.name,
    });
  });
}

// ---------- onboarding ----------

export type OnboardingStep = {
  id: string;
  label: string;
  owner: OnboardingOwner;
  done: boolean;
  doneBy: string | null;
  canTick: boolean;
};

export type OnboardingChecklist = {
  id: string;
  person: Person;
  createdAt: Date;
  steps: OnboardingStep[];
  done: number;
  total: number;
};

export type OnboardingPage = {
  /** Everyone's checklists (HR) or just yours. */
  checklists: OnboardingChecklist[];
  /** People without a checklist yet (HR only). */
  without: Person[];
  canManage: boolean;
};

const doer = alias(users, "doer");

async function checklistsFor(
  tx: Tx,
  actor: Actor,
  orgId: string,
  canManage: boolean,
  only?: string,
): Promise<OnboardingChecklist[]> {
  const lists = await tx
    .select({
      id: onboardingChecklists.id,
      userId: users.id,
      fullName: users.fullName,
      email: users.email,
      createdAt: onboardingChecklists.createdAt,
    })
    .from(onboardingChecklists)
    .innerJoin(users, eq(users.id, onboardingChecklists.userId))
    .where(
      and(
        eq(onboardingChecklists.orgId, orgId),
        only ? eq(onboardingChecklists.id, only) : undefined,
        canManage ? undefined : eq(onboardingChecklists.userId, actor.userId),
      ),
    )
    .orderBy(asc(onboardingChecklists.createdAt));
  if (!lists.length) return [];
  const steps = await tx
    .select({
      id: onboardingSteps.id,
      checklistId: onboardingSteps.checklistId,
      label: onboardingSteps.label,
      owner: onboardingSteps.owner,
      doneAt: onboardingSteps.doneAt,
      doerName: doer.fullName,
      doerEmail: doer.email,
    })
    .from(onboardingSteps)
    .leftJoin(doer, eq(doer.id, onboardingSteps.doneBy))
    .where(
      and(
        eq(onboardingSteps.orgId, orgId),
        inArray(
          onboardingSteps.checklistId,
          lists.map((l) => l.id),
        ),
      ),
    )
    .orderBy(asc(onboardingSteps.position), asc(onboardingSteps.createdAt));
  return lists.map((l) => {
    const mine = l.userId === actor.userId;
    const own = steps
      .filter((s) => s.checklistId === l.id)
      .map((s) => ({
        id: s.id,
        label: s.label,
        owner: s.owner as OnboardingOwner,
        done: s.doneAt !== null,
        doneBy: s.doneAt && s.doerEmail ? displayName(s.doerName, s.doerEmail) : null,
        canTick: canManage || (mine && s.owner === "person"),
      }));
    return {
      id: l.id,
      person: { userId: l.userId, name: displayName(l.fullName, l.email) },
      createdAt: l.createdAt,
      steps: own,
      done: own.filter((s) => s.done).length,
      total: own.length,
    };
  });
}

export async function getOnboarding(db: Db, actor: Actor, orgId: string): Promise<OnboardingPage> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManageStaff } = await hrRights(tx, actor, orgId);
    const checklists = await checklistsFor(tx, actor, orgId, canManageStaff);
    const has = new Set(checklists.map((c) => c.person.userId));
    return {
      checklists,
      without: canManageStaff
        ? (await activePeople(tx, orgId)).filter((p) => !has.has(p.userId))
        : [],
      canManage: canManageStaff,
    };
  });
}

/** Your onboarding steps still to do, for Home (null when you have no checklist). */
export async function myOnboardingLeft(db: Db, actor: Actor, orgId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const [row] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(onboardingSteps)
      .innerJoin(onboardingChecklists, eq(onboardingChecklists.id, onboardingSteps.checklistId))
      .where(
        and(
          eq(onboardingSteps.orgId, orgId),
          eq(onboardingChecklists.userId, actor.userId),
          eq(onboardingSteps.owner, "person"),
          isNull(onboardingSteps.doneAt),
        ),
      );
    return row?.n ?? 0;
  });
}

async function staffRights(tx: Tx, actor: Actor, orgId: string) {
  const { canManageStaff } = await hrRights(tx, actor, orgId);
  if (!canManageStaff) throw FORBIDDEN();
}

/** Starts a checklist for someone with the business's template steps. */
export async function startOnboarding(db: Db, actor: Actor, orgId: string, userId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    if (!z.uuid().safeParse(userId).success || !(await isActiveMember(tx, orgId, userId)))
      throw NOT_FOUND();
    const id = await createChecklistFromTemplate(tx, orgId, userId, actor.userId);
    if (!id) throw new AppError("VALIDATION", "This person already has a checklist.");
    await audit(tx, actor, orgId, "hr.onboarding.start", "user", userId, {});
    return { id };
  });
}

// ---------- the onboarding template ----------

const stepInput = z.object({
  label: z.string().trim().min(1, "Write the step").max(160, "Keep the step under 160 characters"),
  owner: z.preprocess((v) => (v === "" || v == null ? "hr" : v), z.enum(ONBOARDING_OWNERS)),
});

export type OnboardingTemplate = {
  /** `key` is the step's id, or "d<n>" for the n-th usual step while the template is unchanged. */
  steps: { key: string; label: string; owner: OnboardingOwner }[];
  /** false while the business still uses the usual steps. */
  custom: boolean;
  /** Start a checklist when someone joins through an invitation. */
  auto: boolean;
};

export async function getOnboardingTemplate(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<OnboardingTemplate> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const [{ steps, custom }, [org]] = await Promise.all([
      templateStepsOf(tx, orgId),
      tx
        .select({ auto: organizations.onboardingAuto })
        .from(organizations)
        .where(eq(organizations.id, orgId)),
    ]);
    return {
      steps: steps.map((s, i) => ({ key: s.id ?? `d${i}`, label: s.label, owner: s.owner })),
      custom,
      auto: org?.auto ?? true,
    };
  });
}

/** Turns the usual steps into the business's own, so they can be changed. Returns the step ids. */
async function ownTemplate(tx: Tx, orgId: string): Promise<string[]> {
  const { steps, custom } = await templateStepsOf(tx, orgId);
  if (custom) return steps.map((s) => s.id!);
  const rows = steps.length
    ? await tx
        .insert(onboardingTemplateSteps)
        .values(steps.map((s, i) => ({ orgId, label: s.label, owner: s.owner, position: i })))
        .returning({ id: onboardingTemplateSteps.id })
    : [];
  await tx
    .update(organizations)
    .set({ onboardingCustom: true, updatedAt: new Date() })
    .where(eq(organizations.id, orgId));
  return rows.map((r) => r.id);
}

/** Finds a template step by key ("d<n>" or its id), making the template the business's own. */
async function templateStepId(tx: Tx, orgId: string, key: string): Promise<string[]> {
  const ids = await ownTemplate(tx, orgId);
  const n = /^d(\d{1,2})$/.exec(key);
  const id = n ? ids[Number(n[1])] : ids.find((x) => x === key);
  if (!id) throw NOT_FOUND("Step");
  return [id, ...ids];
}

export async function addTemplateStep(db: Db, actor: Actor, orgId: string, input: unknown) {
  const q = parseInput(stepInput, input);
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const ids = await ownTemplate(tx, orgId);
    if (ids.length >= MAX_ONBOARDING_STEPS)
      throw new AppError(
        "VALIDATION",
        `The template can have at most ${MAX_ONBOARDING_STEPS} steps.`,
      );
    await tx.insert(onboardingTemplateSteps).values({ orgId, ...q, position: ids.length });
    await audit(tx, actor, orgId, "hr.onboarding.template", "organization", orgId, {
      add: q.label,
    });
  });
}

export async function updateTemplateStep(
  db: Db,
  actor: Actor,
  orgId: string,
  key: string,
  input: unknown,
) {
  const q = parseInput(stepInput, input);
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const [id] = await templateStepId(tx, orgId, key);
    await tx.update(onboardingTemplateSteps).set(q).where(eq(onboardingTemplateSteps.id, id!));
    await audit(tx, actor, orgId, "hr.onboarding.template", "organization", orgId, {
      edit: q.label,
    });
  });
}

export async function deleteTemplateStep(db: Db, actor: Actor, orgId: string, key: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const [id] = await templateStepId(tx, orgId, key);
    await tx.delete(onboardingTemplateSteps).where(eq(onboardingTemplateSteps.id, id!));
    await audit(tx, actor, orgId, "hr.onboarding.template", "organization", orgId, { remove: id });
  });
}

/** Moves a template step one place up or down. */
export async function moveTemplateStep(
  db: Db,
  actor: Actor,
  orgId: string,
  key: string,
  direction: "up" | "down",
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const [id, ...ids] = await templateStepId(tx, orgId, key);
    const from = ids.indexOf(id!);
    const to = direction === "up" ? from - 1 : from + 1;
    if (to < 0 || to >= ids.length) return;
    [ids[from], ids[to]] = [ids[to]!, ids[from]!];
    for (const [i, stepId] of ids.entries())
      await tx
        .update(onboardingTemplateSteps)
        .set({ position: i })
        .where(eq(onboardingTemplateSteps.id, stepId));
  });
}

/** Goes back to the usual steps. Checklists already started keep their own steps. */
export async function resetOnboardingTemplate(db: Db, actor: Actor, orgId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    await tx.delete(onboardingTemplateSteps).where(eq(onboardingTemplateSteps.orgId, orgId));
    await tx
      .update(organizations)
      .set({ onboardingCustom: false, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    await audit(tx, actor, orgId, "hr.onboarding.template", "organization", orgId, { reset: true });
  });
}

export async function setOnboardingAuto(db: Db, actor: Actor, orgId: string, auto: boolean) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    await tx
      .update(organizations)
      .set({ onboardingAuto: auto, updatedAt: new Date() })
      .where(eq(organizations.id, orgId));
    await audit(tx, actor, orgId, "hr.onboarding.template", "organization", orgId, { auto });
  });
}

async function loadChecklist(tx: Tx, orgId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw NOT_FOUND("Checklist");
  const [row] = await tx
    .select()
    .from(onboardingChecklists)
    .where(and(eq(onboardingChecklists.orgId, orgId), eq(onboardingChecklists.id, id)));
  if (!row) throw NOT_FOUND("Checklist");
  return row;
}

export async function addOnboardingStep(
  db: Db,
  actor: Actor,
  orgId: string,
  checklistId: string,
  input: unknown,
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const list = await loadChecklist(tx, orgId, checklistId);
    const q = parseInput(stepInput, input);
    const [n] = await tx
      .select({
        n: sql<number>`count(*)::int`,
        max: sql<number>`coalesce(max(${onboardingSteps.position}), -1)::int`,
      })
      .from(onboardingSteps)
      .where(eq(onboardingSteps.checklistId, list.id));
    if ((n?.n ?? 0) >= MAX_ONBOARDING_STEPS)
      throw new AppError(
        "VALIDATION",
        `A checklist can have at most ${MAX_ONBOARDING_STEPS} steps.`,
      );
    await tx
      .insert(onboardingSteps)
      .values({ orgId, checklistId: list.id, ...q, position: (n?.max ?? -1) + 1 });
  });
}

async function loadStep(tx: Tx, orgId: string, id: string) {
  if (!z.uuid().safeParse(id).success) throw NOT_FOUND("Step");
  const [row] = await tx
    .select({ step: onboardingSteps, userId: onboardingChecklists.userId })
    .from(onboardingSteps)
    .innerJoin(onboardingChecklists, eq(onboardingChecklists.id, onboardingSteps.checklistId))
    .where(and(eq(onboardingSteps.orgId, orgId), eq(onboardingSteps.id, id)));
  if (!row) throw NOT_FOUND("Step");
  return row;
}

/** Ticks a step on or off: HR any step, the new person the steps meant for them. */
export async function setOnboardingStepDone(
  db: Db,
  actor: Actor,
  orgId: string,
  stepId: string,
  done: boolean,
) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { canManageStaff } = await hrRights(tx, actor, orgId);
    const { step, userId } = await loadStep(tx, orgId, stepId);
    const mine = userId === actor.userId;
    if (!canManageStaff && !mine) throw NOT_FOUND("Step");
    if (!canManageStaff && step.owner !== "person")
      throw new AppError("FORBIDDEN", "HR ticks this step off.");
    await tx
      .update(onboardingSteps)
      .set(done ? { doneAt: new Date(), doneBy: actor.userId } : { doneAt: null, doneBy: null })
      .where(eq(onboardingSteps.id, step.id));
  });
}

export async function deleteOnboardingStep(db: Db, actor: Actor, orgId: string, stepId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const { step } = await loadStep(tx, orgId, stepId);
    await tx.delete(onboardingSteps).where(eq(onboardingSteps.id, step.id));
  });
}

export async function deleteOnboarding(db: Db, actor: Actor, orgId: string, checklistId: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    await staffRights(tx, actor, orgId);
    const list = await loadChecklist(tx, orgId, checklistId);
    await tx.delete(onboardingChecklists).where(eq(onboardingChecklists.id, list.id));
    await audit(tx, actor, orgId, "hr.onboarding.delete", "user", list.userId, {});
  });
}

// ---------- who approves whose leave ----------

/**
 * The people whose leave this person approves: those who report to them, and the people in a
 * department they manage who have no manager of their own. Never themselves.
 */
export async function leaveReportsOf(tx: Tx, orgId: string, userId: string): Promise<Set<string>> {
  const rows = await tx
    .select({ userId: staffProfiles.userId })
    .from(staffProfiles)
    .leftJoin(departments, eq(departments.id, staffProfiles.departmentId))
    .where(
      and(
        eq(staffProfiles.orgId, orgId),
        or(
          eq(staffProfiles.managerUserId, userId),
          and(isNull(staffProfiles.managerUserId), eq(departments.managerUserId, userId)),
        ),
      ),
    );
  return new Set(rows.map((r) => r.userId).filter((id) => id !== userId));
}

/** Who approves this person's leave, by name (their manager, else their department's manager). */
export async function leaveApproverOf(
  tx: Tx,
  orgId: string,
  userId: string,
): Promise<Person | null> {
  const dm = alias(users, "dm");
  const [row] = await tx
    .select({
      mId: mgr.id,
      mName: mgr.fullName,
      mEmail: mgr.email,
      dId: dm.id,
      dName: dm.fullName,
      dEmail: dm.email,
    })
    .from(staffProfiles)
    .leftJoin(mgr, eq(mgr.id, staffProfiles.managerUserId))
    .leftJoin(departments, eq(departments.id, staffProfiles.departmentId))
    .leftJoin(dm, eq(dm.id, departments.managerUserId))
    .where(and(eq(staffProfiles.orgId, orgId), eq(staffProfiles.userId, userId)));
  if (row?.mId && row.mEmail) return { userId: row.mId, name: displayName(row.mName, row.mEmail) };
  if (row?.dId && row.dEmail && row.dId !== userId)
    return { userId: row.dId, name: displayName(row.dName, row.dEmail) };
  return null;
}
