import { personalNotes, personalTodos, withTenant, type Db, type Tx } from "@obd/db";
import { and, asc, desc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import { loadMember } from "./authorization";
import { AppError } from "./errors";
import { isUuid, optionalDate, parseInput } from "./input";
import type { Actor } from "./organizations";

/**
 * My space: a private to-do list and notes for each person in a business.
 *  - nobody else sees them, not even the Owner: the database rules only return the writer's own rows
 *  - anyone active in the business has one; no permission to grant
 *  - kept per business, so a person in two businesses has two separate spaces
 */

export type MyTodo = {
  id: string;
  text: string;
  dueOn: string | null;
  doneAt: Date | null;
  createdAt: Date;
};

export type MyNoteSummary = {
  id: string;
  title: string;
  preview: string;
  pinned: boolean;
  updatedAt: Date;
};

export type MyNote = MyNoteSummary & { body: string };

/** How many finished to-dos stay listed (the oldest drop off the list, not out of the database). */
const DONE_SHOWN = 30;

async function mine<T>(
  db: Db,
  actor: Actor,
  orgId: string,
  run: (tx: Tx) => Promise<T>,
): Promise<T> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    if (!(await loadMember(tx, actor, orgId)))
      throw new AppError("FORBIDDEN", "You don't have permission to do that.");
    return run(tx);
  });
}

const notFound = () => new AppError("NOT_FOUND", "That isn't in your space any more.");

/* ---------- to-dos ---------- */

export async function listMyTodos(
  db: Db,
  actor: Actor,
  orgId: string,
): Promise<{ open: MyTodo[]; done: MyTodo[]; doneTotal: number }> {
  return mine(db, actor, orgId, async (tx) => {
    const cols = {
      id: personalTodos.id,
      text: personalTodos.text,
      dueOn: personalTodos.dueOn,
      doneAt: personalTodos.doneAt,
      createdAt: personalTodos.createdAt,
    };
    const own = and(eq(personalTodos.orgId, orgId), eq(personalTodos.userId, actor.userId));
    const [open, done, [total]] = await Promise.all([
      tx
        .select(cols)
        .from(personalTodos)
        .where(and(own, isNull(personalTodos.doneAt)))
        // dated ones first, soonest first; then the rest, oldest first
        .orderBy(sql`${personalTodos.dueOn} asc nulls last`, asc(personalTodos.createdAt)),
      tx
        .select(cols)
        .from(personalTodos)
        .where(and(own, isNotNull(personalTodos.doneAt)))
        .orderBy(desc(personalTodos.doneAt))
        .limit(DONE_SHOWN),
      tx
        .select({ n: sql<number>`count(*)::int` })
        .from(personalTodos)
        .where(and(own, isNotNull(personalTodos.doneAt))),
    ]);
    return { open, done, doneTotal: total?.n ?? 0 };
  });
}

const todoInput = z.object({
  text: z
    .string("Write what you need to do")
    .trim()
    .min(1, "Write what you need to do")
    .max(300, "Keep this under 300 characters"),
  dueOn: optionalDate,
});

export async function addMyTodo(
  db: Db,
  actor: Actor,
  orgId: string,
  input: unknown,
): Promise<string> {
  const { text, dueOn } = parseInput(todoInput, input);
  return mine(db, actor, orgId, async (tx) => {
    const [row] = await tx
      .insert(personalTodos)
      .values({ orgId, userId: actor.userId, text, dueOn })
      .returning({ id: personalTodos.id });
    return row!.id;
  });
}

export async function editMyTodo(
  db: Db,
  actor: Actor,
  orgId: string,
  todoId: string,
  input: unknown,
): Promise<void> {
  if (!isUuid(todoId)) throw notFound();
  const { text, dueOn } = parseInput(todoInput, input);
  await mine(db, actor, orgId, async (tx) => {
    const done = await tx
      .update(personalTodos)
      .set({ text, dueOn })
      .where(and(eq(personalTodos.id, todoId), eq(personalTodos.orgId, orgId)))
      .returning({ id: personalTodos.id });
    if (done.length === 0) throw notFound();
  });
}

/** Ticks a to-do, or unticks it if it was done. */
export async function toggleMyTodo(
  db: Db,
  actor: Actor,
  orgId: string,
  todoId: string,
): Promise<void> {
  if (!isUuid(todoId)) throw notFound();
  await mine(db, actor, orgId, async (tx) => {
    const done = await tx
      .update(personalTodos)
      .set({ doneAt: sql`case when ${personalTodos.doneAt} is null then now() else null end` })
      .where(and(eq(personalTodos.id, todoId), eq(personalTodos.orgId, orgId)))
      .returning({ id: personalTodos.id });
    if (done.length === 0) throw notFound();
  });
}

export async function deleteMyTodo(
  db: Db,
  actor: Actor,
  orgId: string,
  todoId: string,
): Promise<void> {
  if (!isUuid(todoId)) throw notFound();
  await mine(db, actor, orgId, async (tx) => {
    const gone = await tx
      .delete(personalTodos)
      .where(and(eq(personalTodos.id, todoId), eq(personalTodos.orgId, orgId)))
      .returning({ id: personalTodos.id });
    if (gone.length === 0) throw notFound();
  });
}

/** Deletes every finished to-do. Returns how many went. */
export async function clearMyDoneTodos(db: Db, actor: Actor, orgId: string): Promise<number> {
  return mine(db, actor, orgId, async (tx) => {
    const gone = await tx
      .delete(personalTodos)
      .where(
        and(
          eq(personalTodos.orgId, orgId),
          eq(personalTodos.userId, actor.userId),
          isNotNull(personalTodos.doneAt),
        ),
      )
      .returning({ id: personalTodos.id });
    return gone.length;
  });
}

/* ---------- notes ---------- */

const previewOf = (body: string) =>
  body
    .replace(/^#+\s*/gm, "")
    .replace(/\*\*|==/g, "")
    .replace(/^- /gm, "")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, 140);

export async function listMyNotes(db: Db, actor: Actor, orgId: string): Promise<MyNoteSummary[]> {
  return mine(db, actor, orgId, async (tx) => {
    const rows = await tx
      .select({
        id: personalNotes.id,
        title: personalNotes.title,
        start: sql<string>`left(${personalNotes.body}, 400)`,
        pinned: personalNotes.pinned,
        updatedAt: personalNotes.updatedAt,
      })
      .from(personalNotes)
      .where(and(eq(personalNotes.orgId, orgId), eq(personalNotes.userId, actor.userId)))
      .orderBy(desc(personalNotes.pinned), desc(personalNotes.updatedAt));
    return rows.map(({ start, ...r }) => ({ ...r, preview: previewOf(start) }));
  });
}

export async function getMyNote(
  db: Db,
  actor: Actor,
  orgId: string,
  noteId: string,
): Promise<MyNote> {
  if (!isUuid(noteId)) throw notFound();
  return mine(db, actor, orgId, async (tx) => {
    const [row] = await tx
      .select({
        id: personalNotes.id,
        title: personalNotes.title,
        body: personalNotes.body,
        pinned: personalNotes.pinned,
        updatedAt: personalNotes.updatedAt,
      })
      .from(personalNotes)
      .where(and(eq(personalNotes.id, noteId), eq(personalNotes.orgId, orgId)));
    if (!row) throw notFound();
    return { ...row, preview: previewOf(row.body) };
  });
}

const noteInput = z.object({
  title: z.preprocess(
    (v) => (typeof v === "string" ? v : ""),
    z.string().trim().max(120, "Keep the title under 120 characters"),
  ),
  body: z.preprocess(
    (v) => (typeof v === "string" ? v : ""),
    z.string().max(20000, "This note is too long (20,000 characters at most)"),
  ),
});

/** A note needs a title; with none, its first line is used, or "Untitled note". */
function titleFor(title: string, body: string): string {
  if (title) return title;
  const first = previewOf(body.split("\n").find((l) => l.trim()) ?? "");
  return first ? first.slice(0, 60) : "Untitled note";
}

/** Creates a note (no id) or saves changes to one. Returns its id. */
export async function saveMyNote(
  db: Db,
  actor: Actor,
  orgId: string,
  noteId: string | null,
  input: unknown,
): Promise<string> {
  const { title, body } = parseInput(noteInput, input);
  const clean = body.replace(/\r\n/g, "\n").trimEnd();
  if (!title && !clean.trim()) throw new AppError("VALIDATION", "Write something first");
  const values = { title: titleFor(title, clean), body: clean };
  return mine(db, actor, orgId, async (tx) => {
    if (!noteId) {
      const [row] = await tx
        .insert(personalNotes)
        .values({ orgId, userId: actor.userId, ...values })
        .returning({ id: personalNotes.id });
      return row!.id;
    }
    if (!isUuid(noteId)) throw notFound();
    const saved = await tx
      .update(personalNotes)
      .set({ ...values, updatedAt: new Date() })
      .where(and(eq(personalNotes.id, noteId), eq(personalNotes.orgId, orgId)))
      .returning({ id: personalNotes.id });
    if (saved.length === 0) throw notFound();
    return noteId;
  });
}

export async function pinMyNote(
  db: Db,
  actor: Actor,
  orgId: string,
  noteId: string,
  pinned: boolean,
): Promise<void> {
  if (!isUuid(noteId)) throw notFound();
  await mine(db, actor, orgId, async (tx) => {
    const done = await tx
      .update(personalNotes)
      .set({ pinned })
      .where(and(eq(personalNotes.id, noteId), eq(personalNotes.orgId, orgId)))
      .returning({ id: personalNotes.id });
    if (done.length === 0) throw notFound();
  });
}

export async function deleteMyNote(
  db: Db,
  actor: Actor,
  orgId: string,
  noteId: string,
): Promise<void> {
  if (!isUuid(noteId)) throw notFound();
  await mine(db, actor, orgId, async (tx) => {
    const gone = await tx
      .delete(personalNotes)
      .where(and(eq(personalNotes.id, noteId), eq(personalNotes.orgId, orgId)))
      .returning({ id: personalNotes.id });
    if (gone.length === 0) throw notFound();
  });
}
