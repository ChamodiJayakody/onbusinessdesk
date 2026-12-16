import {
  auditEvents,
  contacts,
  deals,
  memberships,
  organizations,
  projects,
  quotes,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import {
  addDays,
  dateIn,
  DEAL_SOURCES,
  DEAL_STAGES,
  displayName,
  isOpenStage,
  Money,
  OPEN_STAGES,
  positionBetween,
  weightedValue,
  winRate,
  type DealSource,
  type DealStage,
} from "@obd/domain";
import { and, asc, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalText, optionalUuid, parseInput } from "./input";
import { scopeOf } from "./invoices";
import type { Actor } from "./organizations";
import { insertProject } from "./projects";
import { insertQuote } from "./quotes";
import type { Person } from "./tasks";
import { nameOf, notify } from "./notifications";

/**
 * The sales pipeline. Until the permission sheet gets its own rows, deals follow the Clients
 * permissions: people who see all clients see every deal; anyone else sees only deals they own.
 * Adding deals needs "add a client"; changing or moving them needs "edit a client" (only your own
 * deals unless you can edit every client); deleting needs "delete a client".
 */

const NOT_FOUND = () => new AppError("NOT_FOUND", "Deal not found.");
const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");

async function orgInfo(tx: Tx, orgId: string) {
  const [org] = await tx
    .select({ currency: organizations.baseCurrency, tz: organizations.timezone })
    .from(organizations)
    .where(eq(organizations.id, orgId));
  return { currency: org?.currency ?? "LKR", today: dateIn(new Date(), org?.tz ?? "Asia/Colombo") };
}

async function rights(tx: Tx, actor: Actor, orgId: string) {
  const [read, create, update, remove] = await Promise.all([
    scopeOf(tx, actor, orgId, "crm.contact.read"),
    scopeOf(tx, actor, orgId, "crm.contact.create"),
    scopeOf(tx, actor, orgId, "crm.contact.update"),
    scopeOf(tx, actor, orgId, "crm.contact.delete"),
  ]);
  if (!read) throw FORBIDDEN();
  return {
    seeAll: read === "ALL",
    canCreate: Boolean(create),
    canEditAll: update === "ALL",
    canEdit: Boolean(update),
    canDelete: Boolean(remove),
    canDeleteAll: remove === "ALL",
  };
}
type Rights = Awaited<ReturnType<typeof rights>>;

const mineOnly = (actor: Actor) =>
  or(eq(deals.ownerId, actor.userId), eq(deals.createdBy, actor.userId));
const isMine = (actor: Actor, d: { ownerId: string | null; createdBy: string }) =>
  d.ownerId === actor.userId || d.createdBy === actor.userId;

async function audit(
  tx: Tx,
  actor: Actor,
  orgId: string,
  action: string,
  id: string,
  data: object,
) {
  await tx.insert(auditEvents).values({
    orgId,
    actorType: "user",
    actorUserId: actor.userId,
    action,
    entityType: "deal",
    entityId: id,
    data,
  });
}

// ---------- reading ----------

export type DealCard = {
  id: string;
  title: string;
  /** The client's name, or the lead's name when they aren't a client yet. */
  who: string;
  isLead: boolean;
  value: string;
  valueMinor: string;
  stage: DealStage;
  position: number;
  owner: Person | null;
  expectedCloseDate: string | null;
  followUpDate: string | null;
  nextStep: string | null;
  /** The follow-up date has passed on an open deal. */
  followUpLate: boolean;
  closedAt: Date | null;
  hasQuote: boolean;
  hasProject: boolean;
  canEdit: boolean;
};

export type Pipeline = {
  deals: DealCard[];
  currency: string;
  today: string;
  summary: {
    openCount: number;
    openValue: string;
    weightedValue: string;
    wonThisMonth: string;
    wonThisMonthCount: number;
    /** Won ÷ (won + lost) over the last 90 days, %, or null. */
    winRate: number | null;
    followUpsDue: number;
  };
  people: Person[];
  canCreate: boolean;
  seeAll: boolean;
};

const pipelineInput = z.object({
  /** board: open deals + closed in the last 30 days; open/won/lost/all for the list. */
  status: z.enum(["board", "open", "won", "lost", "all"]).default("board"),
  /** "me", a person's id, or empty for everyone I can see. */
  owner: z.string().optional(),
});

const cardColumns = {
  id: deals.id,
  title: deals.title,
  contactName: contacts.name,
  leadName: deals.leadName,
  valueMinor: deals.valueMinor,
  stage: deals.stage,
  position: deals.position,
  ownerId: deals.ownerId,
  ownerName: users.fullName,
  ownerEmail: users.email,
  expectedCloseDate: deals.expectedCloseDate,
  followUpDate: deals.followUpDate,
  nextStep: deals.nextStep,
  closedAt: deals.closedAt,
  quoteId: deals.quoteId,
  projectId: deals.projectId,
  createdBy: deals.createdBy,
};

/** The board (or list) of deals, with the numbers at the top. */
export async function getPipeline(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown = {},
): Promise<Pipeline> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const r = await rights(tx, actor, orgId);
    const q = parseInput(pipelineInput, input ?? {});
    const { currency, today } = await orgInfo(tx, orgId);
    const money = (minor: bigint) => Money.of(minor, currency).toDecimalString();
    const visible = r.seeAll ? undefined : mineOnly(actor);
    const ownerFilter =
      q.owner === "me"
        ? eq(deals.ownerId, actor.userId)
        : q.owner && isUuid(q.owner)
          ? eq(deals.ownerId, q.owner)
          : undefined;
    const since30 = new Date(Date.now() - 30 * 86400000);
    const statusFilter =
      q.status === "board"
        ? or(inArray(deals.stage, [...OPEN_STAGES]), gte(deals.closedAt, since30))
        : q.status === "open"
          ? inArray(deals.stage, [...OPEN_STAGES])
          : q.status === "all"
            ? undefined
            : eq(deals.stage, q.status);

    const rows = await tx
      .select(cardColumns)
      .from(deals)
      .leftJoin(contacts, eq(contacts.id, deals.contactId))
      .leftJoin(users, eq(users.id, deals.ownerId))
      .where(and(eq(deals.orgId, orgId), visible, ownerFilter, statusFilter))
      .orderBy(asc(deals.position), desc(deals.createdAt))
      .limit(2000);

    // the numbers cover every deal I can see (not just the filtered list)
    const all = await tx
      .select({
        stage: deals.stage,
        valueMinor: deals.valueMinor,
        closedAt: deals.closedAt,
        followUpDate: deals.followUpDate,
      })
      .from(deals)
      .where(and(eq(deals.orgId, orgId), visible, ownerFilter));
    const open = all.filter((d) => isOpenStage(d.stage as DealStage));
    const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00Z`);
    const since90 = new Date(Date.now() - 90 * 86400000);
    const wonMonth = all.filter((d) => d.stage === "won" && d.closedAt && d.closedAt >= monthStart);
    const closed90 = all.filter((d) => d.closedAt && d.closedAt >= since90);

    const people = (
      await tx
        .select({ userId: users.id, fullName: users.fullName, email: users.email })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")))
    )
      .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
      .sort((a, b) => a.name.localeCompare(b.name));

    return {
      deals: rows.map((d) => toCard(d, actor, r, today, currency)),
      currency,
      today,
      summary: {
        openCount: open.length,
        openValue: money(open.reduce((s, d) => s + d.valueMinor, 0n)),
        weightedValue: money(
          weightedValue(
            open.map((d) => ({ stage: d.stage as DealStage, valueMinor: d.valueMinor })),
          ),
        ),
        wonThisMonth: money(wonMonth.reduce((s, d) => s + d.valueMinor, 0n)),
        wonThisMonthCount: wonMonth.length,
        winRate: winRate(
          closed90.filter((d) => d.stage === "won").length,
          closed90.filter((d) => d.stage === "lost").length,
        ),
        followUpsDue: open.filter((d) => d.followUpDate && d.followUpDate <= today).length,
      },
      people: r.seeAll ? people : people.filter((p) => p.userId === actor.userId),
      canCreate: r.canCreate,
      seeAll: r.seeAll,
    };
  });
}

type CardRow = {
  id: string;
  title: string;
  contactName: string | null;
  leadName: string | null;
  valueMinor: bigint;
  stage: string;
  position: number;
  ownerId: string | null;
  ownerName: string | null;
  ownerEmail: string | null;
  expectedCloseDate: string | null;
  followUpDate: string | null;
  nextStep: string | null;
  closedAt: Date | null;
  quoteId: string | null;
  projectId: string | null;
  createdBy: string;
};

function toCard(d: CardRow, actor: Actor, r: Rights, today: string, currency: string): DealCard {
  const stage = d.stage as DealStage;
  return {
    id: d.id,
    title: d.title,
    who: d.contactName ?? d.leadName ?? "—",
    isLead: !d.contactName,
    value: Money.of(d.valueMinor, currency).toDecimalString(),
    valueMinor: d.valueMinor.toString(),
    stage,
    position: d.position,
    owner:
      d.ownerId && d.ownerEmail
        ? { userId: d.ownerId, name: displayName(d.ownerName, d.ownerEmail) }
        : null,
    expectedCloseDate: d.expectedCloseDate,
    followUpDate: d.followUpDate,
    nextStep: d.nextStep,
    followUpLate: isOpenStage(stage) && Boolean(d.followUpDate && d.followUpDate <= today),
    closedAt: d.closedAt,
    hasQuote: d.quoteId !== null,
    hasProject: d.projectId !== null,
    canEdit: r.canEditAll || (r.canEdit && isMine(actor, d)),
  };
}

export type DealDetail = DealCard & {
  currency: string;
  contactId: string | null;
  leadName: string | null;
  leadEmail: string | null;
  leadPhone: string | null;
  source: DealSource | null;
  notes: string | null;
  lostReason: string | null;
  quote: { id: string; number: string | null; status: string } | null;
  project: { id: string; name: string } | null;
  createdAt: Date;
  canDelete: boolean;
  /** For the form. */
  clients: { id: string; name: string }[];
  people: Person[];
  canMakeClient: boolean;
  canMakeQuote: boolean;
  canMakeProject: boolean;
};

async function loadDeal(tx: Tx, actor: Actor, orgId: string, id: string, r: Rights) {
  const [deal] = isUuid(id)
    ? await tx
        .select()
        .from(deals)
        .where(
          and(eq(deals.id, id), eq(deals.orgId, orgId), r.seeAll ? undefined : mineOnly(actor)),
        )
        .limit(1)
        .for("update")
    : [];
  if (!deal) throw NOT_FOUND();
  return deal;
}

/** For files on a deal: throws "not found" unless this person can see the deal. */
export async function assertDealVisible(tx: Tx, actor: Actor, orgId: string, id: string) {
  const r = await rights(tx, actor, orgId);
  await loadDeal(tx, actor, orgId, id, r);
}

export async function getDeal(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<DealDetail> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const r = await rights(tx, actor, orgId);
    const d = await loadDeal(tx, actor, orgId, id, r);
    const { currency, today } = await orgInfo(tx, orgId);
    const [row] = await tx
      .select(cardColumns)
      .from(deals)
      .leftJoin(contacts, eq(contacts.id, deals.contactId))
      .leftJoin(users, eq(users.id, deals.ownerId))
      .where(eq(deals.id, id));
    const [quote] = d.quoteId
      ? await tx
          .select({ id: quotes.id, number: quotes.number, status: quotes.status })
          .from(quotes)
          .where(eq(quotes.id, d.quoteId))
      : [];
    const [project] = d.projectId
      ? await tx
          .select({ id: projects.id, name: projects.name })
          .from(projects)
          .where(eq(projects.id, d.projectId))
      : [];
    const clients = await tx
      .select({ id: contacts.id, name: contacts.name })
      .from(contacts)
      .where(and(eq(contacts.orgId, orgId), eq(contacts.kind, "client")))
      .orderBy(asc(contacts.name));
    const people = (
      await tx
        .select({ userId: users.id, fullName: users.fullName, email: users.email })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(and(eq(memberships.orgId, orgId), eq(memberships.status, "active")))
    )
      .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const [quoteScope, projectScope, contactCreate] = await Promise.all([
      scopeOf(tx, actor, orgId, "finance.invoice.create"),
      scopeOf(tx, actor, orgId, "project.project.create"),
      scopeOf(tx, actor, orgId, "crm.contact.create"),
    ]);
    const card = toCard(row!, actor, r, today, currency);
    return {
      ...card,
      currency,
      contactId: d.contactId,
      leadName: d.leadName,
      leadEmail: d.leadEmail,
      leadPhone: d.leadPhone,
      source: d.source as DealSource | null,
      notes: d.notes,
      lostReason: d.lostReason,
      quote: quote ?? null,
      project: project ?? null,
      createdAt: d.createdAt,
      canDelete: r.canDeleteAll || (r.canDelete && isMine(actor, d)),
      clients: r.seeAll ? clients : clients.filter((c) => c.id === d.contactId),
      people: r.canEditAll
        ? people
        : people.filter((p) => p.userId === actor.userId || p.userId === d.ownerId),
      canMakeClient: card.canEdit && !d.contactId && Boolean(contactCreate),
      canMakeQuote: card.canEdit && Boolean(d.contactId) && !d.quoteId && quoteScope === "ALL",
      canMakeProject: card.canEdit && !d.projectId && d.stage === "won" && Boolean(projectScope),
    };
  });
}

// ---------- changing ----------

const money = z.preprocess(
  (v) => (v === "" || v == null ? "0" : String(v).replace(/,/g, "").trim()),
  z.string().regex(/^\d{1,12}(\.\d{1,2})?$/, "Write the value like 150000 or 150,000.00"),
);
const optionalDate = z.preprocess(
  (v) => (v === "" || v == null ? null : v),
  z.iso.date("Enter a valid date").nullable(),
);
export const dealInput = z
  .object({
    title: z.string().trim().min(2, "Give the deal a name").max(200, "The name is too long"),
    contactId: optionalUuid,
    leadName: optionalText(120),
    leadEmail: z.preprocess(
      (v) => (v === "" || v == null ? null : String(v).trim()),
      z.email("Enter a valid email").max(200).nullable(),
    ),
    leadPhone: optionalText(40),
    value: money,
    stage: z.enum(DEAL_STAGES).optional(),
    ownerId: optionalUuid,
    source: z.preprocess(
      (v) => (v === "" || v == null ? null : v),
      z.enum(DEAL_SOURCES).nullable(),
    ),
    expectedCloseDate: optionalDate,
    followUpDate: optionalDate,
    nextStep: optionalText(200),
    notes: optionalText(4000),
    lostReason: optionalText(300),
  })
  .refine((d) => d.contactId || d.leadName, {
    message: "Choose a client, or write who the lead is",
    path: ["leadName"],
  });

async function checkDealLinks(
  tx: Tx,
  actor: Actor,
  orgId: string,
  r: Rights,
  data: z.output<typeof dealInput>,
) {
  if (data.contactId) {
    const [c] = await tx
      .select({ id: contacts.id })
      .from(contacts)
      .where(and(eq(contacts.id, data.contactId), eq(contacts.orgId, orgId)));
    if (!c) throw new AppError("VALIDATION", "Choose a client from the list.");
  }
  if (data.ownerId) {
    if (!r.canEditAll && data.ownerId !== actor.userId)
      throw new AppError("FORBIDDEN", "You can only take deals yourself.");
    const [m] = await tx
      .select({ id: memberships.userId })
      .from(memberships)
      .where(
        and(
          eq(memberships.orgId, orgId),
          eq(memberships.userId, data.ownerId),
          eq(memberships.status, "active"),
        ),
      );
    if (!m) throw new AppError("VALIDATION", "Choose who looks after this deal from the list.");
  }
}

/** The next position at the end of a stage column. */
async function endOf(tx: Tx, orgId: string, stage: DealStage) {
  const [row] = await tx
    .select({ max: sql<number | null>`max(${deals.position})` })
    .from(deals)
    .where(and(eq(deals.orgId, orgId), eq(deals.stage, stage)));
  return positionBetween(row?.max ?? null, null);
}

const closedFields = (stage: DealStage, wasStage: DealStage | null, lostReason: string | null) => ({
  closedAt:
    stage === "won" || stage === "lost"
      ? wasStage === stage
        ? undefined // already closed: keep the date
        : new Date()
      : null,
  lostReason: stage === "lost" ? lostReason : null,
});

export async function createDeal(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const r = await rights(tx, actor, orgId);
    if (!r.canCreate) throw FORBIDDEN();
    const data = parseInput(dealInput, input);
    await checkDealLinks(tx, actor, orgId, r, data);
    const { currency } = await orgInfo(tx, orgId);
    const stage = data.stage ?? "lead";
    const [row] = await tx
      .insert(deals)
      .values({
        orgId,
        title: data.title,
        contactId: data.contactId,
        leadName: data.contactId ? null : data.leadName,
        leadEmail: data.contactId ? null : data.leadEmail,
        leadPhone: data.contactId ? null : data.leadPhone,
        valueMinor: Money.parse(data.value, currency).minor,
        currency,
        stage,
        position: await endOf(tx, orgId, stage),
        ownerId: data.ownerId ?? actor.userId,
        source: data.source,
        expectedCloseDate: data.expectedCloseDate,
        followUpDate: data.followUpDate,
        nextStep: data.nextStep,
        notes: data.notes,
        ...closedFields(stage, null, data.lostReason),
        createdBy: actor.userId,
      })
      .returning({ id: deals.id });
    await audit(tx, actor, orgId, "sales.deal_created", row!.id, {
      title: data.title,
      value: data.value,
      stage,
    });
    await notifyDealOwner(
      tx,
      orgId,
      actor.userId,
      data.ownerId ?? actor.userId,
      row!.id,
      data.title,
    );
    return { id: row!.id };
  });
}

/** Someone handed a deal to a teammate: the new owner hears about it. */
async function notifyDealOwner(
  tx: Tx,
  orgId: string,
  actorId: string,
  ownerId: string | null,
  dealId: string,
  title: string,
) {
  await notify(tx, orgId, actorId, [ownerId], {
    kind: "deal_assigned",
    title: `${await nameOf(tx, actorId)} gave you a deal: ${title}`,
    href: `/dashboard/sales/${dealId}`,
  });
}

async function editable(tx: Tx, actor: Actor, orgId: string, id: string) {
  const r = await rights(tx, actor, orgId);
  const deal = await loadDeal(tx, actor, orgId, id, r);
  if (!(r.canEditAll || (r.canEdit && isMine(actor, deal)))) throw FORBIDDEN();
  return { r, deal };
}

export async function updateDeal(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { r, deal } = await editable(tx, actor, orgId, id);
    const data = parseInput(dealInput, input);
    await checkDealLinks(tx, actor, orgId, r, data);
    const stage = data.stage ?? (deal.stage as DealStage);
    const { currency } = await orgInfo(tx, orgId);
    await tx
      .update(deals)
      .set({
        title: data.title,
        contactId: data.contactId,
        leadName: data.contactId ? null : data.leadName,
        leadEmail: data.contactId ? null : data.leadEmail,
        leadPhone: data.contactId ? null : data.leadPhone,
        valueMinor: Money.parse(data.value, currency).minor,
        stage,
        position: stage === deal.stage ? deal.position : await endOf(tx, orgId, stage),
        ownerId: data.ownerId ?? deal.ownerId,
        source: data.source,
        expectedCloseDate: data.expectedCloseDate,
        followUpDate: data.followUpDate,
        nextStep: data.nextStep,
        notes: data.notes,
        ...closedFields(stage, deal.stage as DealStage, data.lostReason),
        updatedAt: new Date(),
      })
      .where(eq(deals.id, id));
    await audit(tx, actor, orgId, "sales.deal_changed", id, {
      title: data.title,
      stage,
      from: deal.stage !== stage ? deal.stage : undefined,
    });
    if (data.ownerId && data.ownerId !== deal.ownerId)
      await notifyDealOwner(tx, orgId, actor.userId, data.ownerId, id, data.title);
  });
}

const moveInput = z.object({
  stage: z.enum(DEAL_STAGES, "Choose a stage"),
  /** Drop it after this card (null/empty = top of the column)… */
  afterId: optionalUuid,
  /** …and before this one (null/empty = end of the column). */
  beforeId: optionalUuid,
  lostReason: optionalText(300),
});

/** Moves a card on the board: to another stage, and/or between two cards. */
export async function moveDeal(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  input: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { deal } = await editable(tx, actor, orgId, id);
    const q = parseInput(moveInput, input);
    const neighbour = async (nid: string | null) => {
      if (!nid || nid === id) return null;
      const [n] = await tx
        .select({ position: deals.position, stage: deals.stage })
        .from(deals)
        .where(and(eq(deals.id, nid), eq(deals.orgId, orgId)));
      return n && n.stage === q.stage ? n.position : null;
    };
    const after = await neighbour(q.afterId);
    const before = await neighbour(q.beforeId);
    const position =
      after === null && before === null && !q.afterId && !q.beforeId
        ? await endOf(tx, orgId, q.stage)
        : positionBetween(after, before);
    await tx
      .update(deals)
      .set({
        stage: q.stage,
        position,
        ...closedFields(q.stage, deal.stage as DealStage, q.lostReason ?? deal.lostReason),
        updatedAt: new Date(),
      })
      .where(eq(deals.id, id));
    if (deal.stage !== q.stage)
      await audit(tx, actor, orgId, "sales.deal_moved", id, { from: deal.stage, to: q.stage });
  });
}

export async function deleteDeal(db: Db, actor: Actor, orgId: string, id: string) {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const r = await rights(tx, actor, orgId);
    const deal = await loadDeal(tx, actor, orgId, id, r);
    if (!(r.canDeleteAll || (r.canDelete && isMine(actor, deal)))) throw FORBIDDEN();
    await tx.delete(deals).where(eq(deals.id, id));
    await audit(tx, actor, orgId, "sales.deal_deleted", id, { title: deal.title });
  });
}

/** Adds the lead as a client (from the name, email and phone on the deal) and links them. */
export async function makeClientFromDeal(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<{ contactId: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { deal } = await editable(tx, actor, orgId, id);
    await authorize(tx, actor, orgId, "crm.contact.create");
    if (deal.contactId) throw new AppError("CONFLICT", "This deal already has a client.");
    const [c] = await tx
      .insert(contacts)
      .values({
        orgId,
        kind: "client",
        name: deal.leadName!,
        email: deal.leadEmail,
        phone: deal.leadPhone,
        createdBy: actor.userId,
      })
      .returning({ id: contacts.id });
    await tx.insert(auditEvents).values({
      orgId,
      actorType: "user",
      actorUserId: actor.userId,
      action: "contact.created",
      entityType: "contact",
      entityId: c!.id,
      data: { name: deal.leadName, kind: "client", from: "deal" },
    });
    await tx
      .update(deals)
      .set({
        contactId: c!.id,
        leadName: null,
        leadEmail: null,
        leadPhone: null,
        updatedAt: new Date(),
      })
      .where(eq(deals.id, id));
    return { contactId: c!.id };
  });
}

/**
 * Starts a draft quote for the deal's client with one line (the deal's name and value), links it,
 * and moves an early deal on to "Proposal sent".
 */
export async function makeQuoteFromDeal(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<{ quoteId: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { deal } = await editable(tx, actor, orgId, id);
    if (!deal.contactId)
      throw new AppError("VALIDATION", "Add the lead as a client first, then make the quote.");
    if (deal.quoteId) throw new AppError("CONFLICT", "This deal already has a quote.");
    const { currency, today } = await orgInfo(tx, orgId);
    const { id: quoteId } = await insertQuote(tx, actor, orgId, {
      contactId: deal.contactId,
      validUntil: addDays(today, 30),
      notes: deal.nextStep ?? undefined,
      lines: [
        {
          description: deal.title,
          quantity: "1",
          unitPrice: Money.of(deal.valueMinor, currency).toDecimalString(),
          taxRate: "",
        },
      ],
    });
    const early = deal.stage === "lead" || deal.stage === "contacted";
    await tx
      .update(deals)
      .set({
        quoteId,
        ...(early ? { stage: "proposal", position: await endOf(tx, orgId, "proposal") } : {}),
        updatedAt: new Date(),
      })
      .where(eq(deals.id, id));
    await audit(tx, actor, orgId, "sales.quote_made", id, { quoteId });
    return { quoteId };
  });
}

/** Turns a won deal into a project for its client, linked to the deal. */
export async function makeProjectFromDeal(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<{ projectId: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { deal } = await editable(tx, actor, orgId, id);
    if (deal.stage !== "won") throw new AppError("CONFLICT", "Mark the deal as won first.");
    if (deal.projectId) throw new AppError("CONFLICT", "This deal already has a project.");
    const { today } = await orgInfo(tx, orgId);
    const { id: projectId } = await insertProject(tx, actor, orgId, {
      name: deal.title.slice(0, 120),
      clientId: deal.contactId ?? undefined,
      startDate: today,
      description: deal.notes?.slice(0, 2000) ?? undefined,
    });
    await tx.update(deals).set({ projectId, updatedAt: new Date() }).where(eq(deals.id, id));
    await audit(tx, actor, orgId, "sales.project_made", id, { projectId });
    return { projectId };
  });
}

/** Open deals for a client (for the client's page). */
export async function dealsForContact(
  db: Db,
  actor: Actor,
  orgId: string,
  contactId: string,
): Promise<DealCard[]> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const r = await rights(tx, actor, orgId).catch(() => null);
    if (!r || !isUuid(contactId)) return [];
    const { currency, today } = await orgInfo(tx, orgId);
    const rows = await tx
      .select(cardColumns)
      .from(deals)
      .leftJoin(contacts, eq(contacts.id, deals.contactId))
      .leftJoin(users, eq(users.id, deals.ownerId))
      .where(
        and(
          eq(deals.orgId, orgId),
          eq(deals.contactId, contactId),
          r.seeAll ? undefined : mineOnly(actor),
        ),
      )
      .orderBy(desc(deals.createdAt))
      .limit(50);
    return rows.map((d) => toCard(d, actor, r, today, currency));
  });
}
