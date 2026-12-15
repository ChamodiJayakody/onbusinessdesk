import {
  auditEvents,
  chatConversations,
  chatMessages,
  chatReads,
  memberships,
  projectMembers,
  projects,
  users,
  withTenant,
  type Db,
  type Tx,
} from "@obd/db";
import { displayName } from "@obd/domain";
import { and, asc, desc, eq, gt, inArray, lt, ne, or, sql, type SQL } from "drizzle-orm";
import { z } from "zod";
import { authorize } from "./authorization";
import { AppError } from "./errors";
import { isUuid, parseInput } from "./input";
import { myProjectIds, scopeOf } from "./invoices";
import type { Actor } from "./organizations";
import { authorizeProject } from "./project-access";
import type { Person } from "./tasks";

/**
 * Team chat: a "General" room for the whole business, a room for each project (for the people on
 * it), and direct messages between two people.
 *
 * Who may do what:
 *  - read and write in General and in direct messages: every active member
 *  - read a project's room: people who can see the project; write: people who can add tasks to it
 *  - edit a message: its author; delete: its author, or Owners and Admins
 *
 * Messages arrive by polling (the page asks every few seconds for anything new).
 */

const NOT_FOUND = () => new AppError("NOT_FOUND", "Conversation not found.");
const FORBIDDEN = () => new AppError("FORBIDDEN", "You don't have permission to do that.");

export type ChatKind = "general" | "project" | "direct";

/** Address of a conversation in the app: "general", "p-<projectId>" or "dm-<userId>". */
export type ChatKey = string;

// ---------- shared ----------

async function base(tx: Tx, actor: Actor, orgId: string) {
  await authorize(tx, actor, orgId, "project.task.read");
  const [projectScope, manage] = await Promise.all([
    scopeOf(tx, actor, orgId, "project.project.read"),
    scopeOf(tx, actor, orgId, "org.settings.update"),
  ]);
  const mine = await myProjectIds(tx, orgId, actor.userId);
  return { projectScope, mine, canModerate: manage === "ALL" };
}

/** Conversations I may read: General, my direct messages, rooms of projects I can see. */
function visibleConversations(
  actor: Actor,
  projectScope: string | undefined | null,
  mine: string[],
) {
  return or(
    eq(chatConversations.kind, "general"),
    and(
      eq(chatConversations.kind, "direct"),
      or(eq(chatConversations.dmUserA, actor.userId), eq(chatConversations.dmUserB, actor.userId)),
    ),
    projectScope === "ALL"
      ? eq(chatConversations.kind, "project")
      : mine.length
        ? and(eq(chatConversations.kind, "project"), inArray(chatConversations.projectId, mine))
        : sql`false`,
  );
}

/** Messages by others after my read marker (never before I joined the business). */
const unreadSql = (actorId: string) => sql<number>`(
  select count(*)::int from ${chatMessages} m
  where m.conversation_id = "chat_conversations"."id"
    and m.author_id <> ${actorId}
    and m.deleted_at is null
    and m.created_at > greatest(
      coalesce((select r.last_read_at from ${chatReads} r where r.conversation_id = "chat_conversations"."id" and r.user_id = ${actorId}), '-infinity'::timestamptz),
      (select ms.created_at from ${memberships} ms where ms.org_id = "chat_conversations"."org_id" and ms.user_id = ${actorId})
    )
)`;

/**
 * The unread counts as three SQL expressions, to fold into the page loader's own query (no extra
 * round trip): `base` (general + my direct chats), `allProjects`, `myProjects`. The loader adds the
 * project part the person may see (project.project.read: ALL, or only their projects).
 */
export function unreadChatParts(actorId: string, orgId: string) {
  const sum = (where: SQL) =>
    sql<number>`(select coalesce(sum(${unreadSql(actorId)}), 0)::int from ${chatConversations} where "chat_conversations"."org_id" = ${orgId} and ${where})`;
  return {
    base: sum(
      sql`("chat_conversations"."kind" = 'general' or ("chat_conversations"."kind" = 'direct' and (${actorId} in ("chat_conversations"."dm_user_a", "chat_conversations"."dm_user_b"))))`,
    ),
    allProjects: sum(sql`"chat_conversations"."kind" = 'project'`),
    myProjects: sum(
      sql`"chat_conversations"."kind" = 'project' and "chat_conversations"."project_id" in (select pm.project_id from ${projectMembers} pm where pm.user_id = ${actorId})`,
    ),
  };
}

/**
 * The unread count in ONE query, for the app frame on every page. `projectScope` comes from the
 * access already loaded there; "my projects" is a subquery.
 */
export async function unreadChatCount(
  tx: Tx,
  actorId: string,
  orgId: string,
  projectScope: string | null | undefined,
): Promise<number> {
  const visible = or(
    eq(chatConversations.kind, "general"),
    and(
      eq(chatConversations.kind, "direct"),
      or(eq(chatConversations.dmUserA, actorId), eq(chatConversations.dmUserB, actorId)),
    ),
    projectScope === "ALL"
      ? eq(chatConversations.kind, "project")
      : projectScope
        ? and(
            eq(chatConversations.kind, "project"),
            sql`${chatConversations.projectId} in (select pm.project_id from ${projectMembers} pm where pm.user_id = ${actorId})`,
          )
        : sql`false`,
  );
  const [row] = await tx
    .select({ n: sql<number>`coalesce(sum(${unreadSql(actorId)}), 0)::int` })
    .from(chatConversations)
    .where(and(eq(chatConversations.orgId, orgId), visible));
  return row?.n ?? 0;
}

/** How many unread messages I have across all my conversations (for the sidebar badge). */
export async function countUnreadChat(tx: Tx, actor: Actor, orgId: string): Promise<number> {
  const { projectScope, mine } = await base(tx, actor, orgId);
  const [row] = await tx
    .select({ n: sql<number>`coalesce(sum(${unreadSql(actor.userId)}), 0)::int` })
    .from(chatConversations)
    .where(
      and(eq(chatConversations.orgId, orgId), visibleConversations(actor, projectScope, mine)),
    );
  return row?.n ?? 0;
}

const pair = (a: string, b: string) => (a < b ? [a, b] : [b, a]) as [string, string];

async function activeMember(tx: Tx, orgId: string, userId: string) {
  const [row] = await tx
    .select({ userId: users.id, fullName: users.fullName, email: users.email })
    .from(memberships)
    .innerJoin(users, eq(users.id, memberships.userId))
    .where(
      and(
        eq(memberships.orgId, orgId),
        eq(memberships.userId, userId),
        eq(memberships.status, "active"),
      ),
    );
  return row ?? null;
}

// ---------- the list of conversations ----------

export type ChatSummary = {
  key: ChatKey;
  kind: ChatKind;
  title: string;
  conversationId: string | null;
  lastMessageAt: Date | null;
  /** The newest message, shortened ("You: …" for mine). */
  preview: string | null;
  unread: number;
};

export type ChatOverview = {
  general: ChatSummary;
  projects: ChatSummary[];
  directs: ChatSummary[];
  /** People I can start a direct message with. */
  people: Person[];
  unreadTotal: number;
};

/** Everything for the chat sidebar. */
export async function chatOverview(db: Db, actor: Actor, orgId: string): Promise<ChatOverview> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { projectScope, mine } = await base(tx, actor, orgId);
    const convs = await tx
      .select({
        id: chatConversations.id,
        kind: chatConversations.kind,
        projectId: chatConversations.projectId,
        dmUserA: chatConversations.dmUserA,
        dmUserB: chatConversations.dmUserB,
        lastMessageAt: chatConversations.lastMessageAt,
        unread: unreadSql(actor.userId),
        preview: sql<
          string | null
        >`(select left(m.body, 80) from ${chatMessages} m where m.conversation_id = "chat_conversations"."id" and m.deleted_at is null order by m.created_at desc limit 1)`,
        previewMine: sql<
          boolean | null
        >`(select m.author_id = ${actor.userId} from ${chatMessages} m where m.conversation_id = "chat_conversations"."id" and m.deleted_at is null order by m.created_at desc limit 1)`,
      })
      .from(chatConversations)
      .where(
        and(eq(chatConversations.orgId, orgId), visibleConversations(actor, projectScope, mine)),
      );
    const summary = (
      c: (typeof convs)[number] | undefined,
      key: ChatKey,
      kind: ChatKind,
      title: string,
    ): ChatSummary => ({
      key,
      kind,
      title,
      conversationId: c?.id ?? null,
      lastMessageAt: c?.lastMessageAt ?? null,
      preview: c?.preview ? `${c.previewMine ? "You: " : ""}${c.preview}` : null,
      unread: c?.unread ?? 0,
    });

    const projectRows = await tx
      .select({ id: projects.id, name: projects.name })
      .from(projects)
      .where(
        and(
          eq(projects.orgId, orgId),
          sql`${projects.status} <> 'archived'`,
          projectScope === "ALL"
            ? undefined
            : mine.length
              ? inArray(projects.id, mine)
              : sql`false`,
        ),
      )
      .orderBy(asc(projects.name));
    const people = (
      await tx
        .select({ userId: users.id, fullName: users.fullName, email: users.email })
        .from(memberships)
        .innerJoin(users, eq(users.id, memberships.userId))
        .where(
          and(
            eq(memberships.orgId, orgId),
            eq(memberships.status, "active"),
            ne(memberships.userId, actor.userId),
          ),
        )
    )
      .map((p) => ({ userId: p.userId, name: displayName(p.fullName, p.email) }))
      .sort((a, b) => a.name.localeCompare(b.name));
    const nameOf = new Map(people.map((p) => [p.userId, p.name]));

    const directs = convs
      .filter((c) => c.kind === "direct" && c.lastMessageAt)
      .map((c) => {
        const other = c.dmUserA === actor.userId ? c.dmUserB! : c.dmUserA!;
        return summary(c, `dm-${other}`, "direct", nameOf.get(other) ?? "Former member");
      });
    const byRecent = (a: ChatSummary, b: ChatSummary) =>
      (b.lastMessageAt?.getTime() ?? 0) - (a.lastMessageAt?.getTime() ?? 0) ||
      a.title.localeCompare(b.title);
    const general = summary(
      convs.find((c) => c.kind === "general"),
      "general",
      "general",
      "General",
    );
    const projectSummaries = projectRows
      .map((p) =>
        summary(
          convs.find((c) => c.kind === "project" && c.projectId === p.id),
          `p-${p.id}`,
          "project",
          p.name,
        ),
      )
      .sort(byRecent);
    return {
      general,
      projects: projectSummaries,
      directs: directs.sort(byRecent),
      people,
      unreadTotal: [general, ...projectSummaries, ...directs].reduce((s, c) => s + c.unread, 0),
    };
  });
}

// ---------- one conversation ----------

export type ChatRoom = {
  id: string;
  key: ChatKey;
  kind: ChatKind;
  title: string;
  /** Second line: "Everyone in the business", "People on this project", or the person's email. */
  sub: string;
  canPost: boolean;
  /** For project rooms: link to the project. */
  projectId: string | null;
};

/** Finds (or makes) the conversation behind a key, checking I may read it. */
async function resolveRoom(tx: Tx, actor: Actor, orgId: string, key: ChatKey): Promise<ChatRoom> {
  await base(tx, actor, orgId);
  const upsert = async (
    values: typeof chatConversations.$inferInsert,
    target: "general" | "project" | "direct",
  ) => {
    const where =
      target === "general"
        ? and(eq(chatConversations.orgId, orgId), eq(chatConversations.kind, "general"))
        : target === "project"
          ? and(
              eq(chatConversations.kind, "project"),
              eq(chatConversations.projectId, values.projectId!),
            )
          : and(
              eq(chatConversations.orgId, orgId),
              eq(chatConversations.kind, "direct"),
              eq(chatConversations.dmUserA, values.dmUserA!),
              eq(chatConversations.dmUserB, values.dmUserB!),
            );
    const [found] = await tx
      .select({ id: chatConversations.id })
      .from(chatConversations)
      .where(where);
    if (found) return found.id;
    await tx.insert(chatConversations).values(values).onConflictDoNothing();
    const [made] = await tx
      .select({ id: chatConversations.id })
      .from(chatConversations)
      .where(where);
    return made!.id;
  };

  if (key === "general") {
    const id = await upsert({ orgId, kind: "general" }, "general");
    return {
      id,
      key,
      kind: "general",
      title: "General",
      sub: "Everyone in the business",
      canPost: true,
      projectId: null,
    };
  }
  if (key.startsWith("p-") && isUuid(key.slice(2))) {
    const projectId = key.slice(2);
    const gate = await authorizeProject(tx, actor, orgId, projectId, "project.project.read").catch(
      (e) => {
        throw e instanceof AppError ? NOT_FOUND() : e;
      },
    );
    const id = await upsert({ orgId, kind: "project", projectId }, "project");
    return {
      id,
      key,
      kind: "project",
      title: gate.project.name,
      sub: "People on this project",
      canPost: gate.project.status !== "archived" && gate.can("project.task.create"),
      projectId,
    };
  }
  if (key.startsWith("dm-") && isUuid(key.slice(3))) {
    const otherId = key.slice(3);
    if (otherId === actor.userId)
      throw new AppError("VALIDATION", "Choose someone else to message.");
    const other = await activeMember(tx, orgId, otherId);
    const [a, b] = pair(actor.userId, otherId);
    // a former member's old conversation stays readable, but nobody can start a new one with them
    const [existing] = await tx
      .select({ id: chatConversations.id })
      .from(chatConversations)
      .where(
        and(
          eq(chatConversations.orgId, orgId),
          eq(chatConversations.kind, "direct"),
          eq(chatConversations.dmUserA, a),
          eq(chatConversations.dmUserB, b),
        ),
      );
    if (!other && !existing) throw NOT_FOUND();
    const id =
      existing?.id ?? (await upsert({ orgId, kind: "direct", dmUserA: a, dmUserB: b }, "direct"));
    return {
      id,
      key,
      kind: "direct",
      title: other ? displayName(other.fullName, other.email) : "Former member",
      sub: other ? other.email : "No longer in this business",
      canPost: Boolean(other),
      projectId: null,
    };
  }
  throw NOT_FOUND();
}

/** Opens a conversation by its key ("general", "p-<project>", "dm-<person>"). */
export async function openChat(
  db: Db,
  actor: Actor,
  orgId: string,
  key: ChatKey,
): Promise<ChatRoom> {
  return withTenant(db, { orgId, userId: actor.userId }, (tx) =>
    resolveRoom(tx, actor, orgId, key),
  );
}

/** The conversation behind an id, if I may read it. */
async function roomById(tx: Tx, actor: Actor, orgId: string, conversationId: string) {
  const { projectScope, mine, canModerate } = await base(tx, actor, orgId);
  const [conv] = isUuid(conversationId)
    ? await tx
        .select()
        .from(chatConversations)
        .where(
          and(
            eq(chatConversations.id, conversationId),
            eq(chatConversations.orgId, orgId),
            visibleConversations(actor, projectScope, mine),
          ),
        )
    : [];
  if (!conv) throw NOT_FOUND();
  const key =
    conv.kind === "general"
      ? "general"
      : conv.kind === "project"
        ? `p-${conv.projectId}`
        : `dm-${conv.dmUserA === actor.userId ? conv.dmUserB : conv.dmUserA}`;
  return { conv, key, canModerate };
}

export type ChatMessage = {
  id: string;
  author: Person;
  /** null once deleted */
  body: string | null;
  createdAt: string;
  editedAt: string | null;
  deleted: boolean;
  mine: boolean;
  canDelete: boolean;
};

const messagesInput = z.object({
  /** Only what changed after this moment (new, edited or deleted), for polling. */
  since: z.iso.datetime({ offset: true }).optional(),
  /** Older messages, before this moment ("Load earlier"). */
  before: z.iso.datetime({ offset: true }).optional(),
  limit: z.number().int().min(1).max(100).default(50),
});

/**
 * Messages in a conversation, oldest first. Without `before`, it also moves my read marker to now.
 * `serverTime` is what to pass as `since` next time.
 */
export async function getChatMessages(
  db: Db,
  actor: Actor,
  orgId: string,
  conversationId: string,
  input: unknown = {},
): Promise<{ messages: ChatMessage[]; hasMore: boolean; serverTime: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { conv, canModerate } = await roomById(tx, actor, orgId, conversationId);
    const q = parseInput(messagesInput, input);
    const res = (await tx.execute<{ now: string | Date }>(sql`select now() as now`)).rows;
    const now = new Date(res[0]!.now);
    const filters = [eq(chatMessages.conversationId, conv.id)];
    if (q.since) {
      const since = new Date(q.since);
      filters.push(
        or(
          gt(chatMessages.createdAt, since),
          gt(chatMessages.editedAt, since),
          gt(chatMessages.deletedAt, since),
        )!,
      );
    }
    if (q.before) filters.push(lt(chatMessages.createdAt, new Date(q.before)));
    const rows = await tx
      .select({
        id: chatMessages.id,
        authorId: chatMessages.authorId,
        fullName: users.fullName,
        email: users.email,
        body: chatMessages.body,
        createdAt: chatMessages.createdAt,
        editedAt: chatMessages.editedAt,
        deletedAt: chatMessages.deletedAt,
      })
      .from(chatMessages)
      .innerJoin(users, eq(users.id, chatMessages.authorId))
      .where(and(...filters))
      .orderBy(desc(chatMessages.createdAt))
      .limit(q.limit + 1);
    const hasMore = !q.since && rows.length > q.limit;
    if (!q.before) await markRead(tx, orgId, conv.id, actor.userId, now);
    return {
      messages: rows
        .slice(0, q.limit)
        .reverse()
        .map((m) => ({
          id: m.id,
          author: { userId: m.authorId, name: displayName(m.fullName, m.email) },
          body: m.deletedAt ? null : m.body,
          createdAt: m.createdAt.toISOString(),
          editedAt: m.editedAt?.toISOString() ?? null,
          deleted: m.deletedAt !== null,
          mine: m.authorId === actor.userId,
          canDelete: !m.deletedAt && (m.authorId === actor.userId || canModerate),
        })),
      hasMore,
      // look back a few seconds next time: a message saved while this ran may carry an earlier
      // time than now(); the page skips messages it already has
      serverTime: new Date(now.getTime() - 5000).toISOString(),
    };
  });
}

async function markRead(tx: Tx, orgId: string, conversationId: string, userId: string, at: Date) {
  await tx
    .insert(chatReads)
    .values({ orgId, conversationId, userId, lastReadAt: at })
    .onConflictDoUpdate({
      target: [chatReads.conversationId, chatReads.userId],
      set: { lastReadAt: sql`greatest(${chatReads.lastReadAt}, excluded.last_read_at)` },
    });
}

const bodyInput = z
  .string("Write a message")
  .transform((v) => v.replace(/\r\n/g, "\n").trim())
  .pipe(
    z
      .string()
      .min(1, "Write a message")
      .max(4000, "That message is too long (4,000 characters at most)"),
  );

/** Sends a message. */
export async function postChatMessage(
  db: Db,
  actor: Actor,
  orgId: string,
  conversationId: string,
  body: unknown,
): Promise<{ id: string }> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { key } = await roomById(tx, actor, orgId, conversationId);
    const room = await resolveRoom(tx, actor, orgId, key);
    if (!room.canPost) throw FORBIDDEN();
    const text = parseInput(bodyInput, body);
    const [row] = await tx
      .insert(chatMessages)
      .values({ orgId, conversationId, authorId: actor.userId, body: text })
      .returning({ id: chatMessages.id, createdAt: chatMessages.createdAt });
    await tx
      .update(chatConversations)
      .set({ lastMessageAt: row!.createdAt })
      .where(eq(chatConversations.id, conversationId));
    await markRead(tx, orgId, conversationId, actor.userId, row!.createdAt);
    return { id: row!.id };
  });
}

async function loadMessage(tx: Tx, actor: Actor, orgId: string, id: string) {
  const [msg] = isUuid(id)
    ? await tx
        .select()
        .from(chatMessages)
        .where(and(eq(chatMessages.id, id), eq(chatMessages.orgId, orgId)))
    : [];
  if (!msg) throw new AppError("NOT_FOUND", "Message not found.");
  const { canModerate } = await roomById(tx, actor, orgId, msg.conversationId).catch(() => {
    throw new AppError("NOT_FOUND", "Message not found.");
  });
  return { msg, canModerate };
}

/** Changes my own message. */
export async function editChatMessage(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
  body: unknown,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { msg } = await loadMessage(tx, actor, orgId, id);
    if (msg.authorId !== actor.userId || msg.deletedAt) throw FORBIDDEN();
    const text = parseInput(bodyInput, body);
    await tx
      .update(chatMessages)
      .set({ body: text, editedAt: new Date() })
      .where(eq(chatMessages.id, id));
  });
}

/** Deletes a message: mine, or anyone's for Owners and Admins (recorded in the activity log). */
export async function deleteChatMessage(
  db: Db,
  actor: Actor,
  orgId: string,
  id: string,
): Promise<void> {
  return withTenant(db, { orgId, userId: actor.userId }, async (tx) => {
    const { msg, canModerate } = await loadMessage(tx, actor, orgId, id);
    if (msg.deletedAt) return;
    if (msg.authorId !== actor.userId && !canModerate) throw FORBIDDEN();
    await tx
      .update(chatMessages)
      .set({ body: "", deletedAt: new Date() })
      .where(eq(chatMessages.id, id));
    if (msg.authorId !== actor.userId)
      await tx.insert(auditEvents).values({
        orgId,
        actorType: "user",
        actorUserId: actor.userId,
        action: "chat.message_removed",
        entityType: "chat_message",
        entityId: id,
        data: { conversationId: msg.conversationId, authorId: msg.authorId },
      });
  });
}
