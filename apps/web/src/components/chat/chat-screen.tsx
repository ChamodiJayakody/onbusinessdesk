import {
  AppError,
  chatOverview,
  getChatMessages,
  openChat,
  type ChatSummary,
} from "@obd/application";
import { ChevronLeft, FolderKanban, Hash, MessageSquarePlus, UsersRound } from "lucide-react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Avatar } from "@/components/profile/avatar";
import { cn } from "@/lib/utils";
import { BackLink } from "@/components/page-header";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import { ChatRoomView } from "./chat-room";
import { GroupSettingsButton, NewGroupButton } from "./group-dialogs";

const when = (d: Date | null) => {
  if (!d) return "";
  const sameDay = d.toDateString() === new Date().toDateString();
  return sameDay
    ? d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("en-GB", { day: "numeric", month: "short" });
};

function Row({ c, active, note }: { c: ChatSummary; active: boolean; note?: string }) {
  return (
    <li>
      <Link
        href={`/dashboard/chat/${c.key}`}
        aria-current={active ? "page" : undefined}
        className={cn(
          "flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm transition-colors",
          active ? "bg-secondary" : "hover:bg-muted",
        )}
      >
        {c.kind === "direct" ? (
          <Avatar
            name={c.title}
            userId={c.key.startsWith("dm-") ? c.key.slice(3) : null}
            className="size-8 text-[11px]"
          />
        ) : (
          <span className="flex size-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
            {c.kind === "general" ? (
              <Hash className="size-4" aria-hidden />
            ) : c.kind === "group" ? (
              <UsersRound className="size-4" aria-hidden />
            ) : (
              <FolderKanban className="size-4" aria-hidden />
            )}
          </span>
        )}
        <span className="min-w-0 flex-1">
          <span className="flex items-baseline gap-2">
            <span className={cn("truncate", c.unread ? "font-bold" : "font-medium")}>
              {c.title}
            </span>
            {note && (
              <span className="shrink-0 rounded-full bg-muted px-1.5 text-[10px] font-semibold text-muted-foreground">
                {note}
              </span>
            )}
            <span className="ml-auto shrink-0 text-[11px] text-muted-foreground">
              {when(c.lastMessageAt)}
            </span>
          </span>
          <span className="flex items-center gap-2">
            <span className="truncate text-xs text-muted-foreground">
              {c.preview ?? "No messages yet"}
            </span>
            {c.unread > 0 && (
              <span className="ml-auto min-w-5 rounded-full bg-[#ef4444] px-1.5 text-center text-[11px] leading-5 font-bold text-white">
                {c.unread > 99 ? "99+" : c.unread}
              </span>
            )}
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * The chat page: conversations on the left, the open one on the right. On phones only one shows:
 * the list at /dashboard/chat, a conversation at /dashboard/chat/<key>.
 */
export async function ChatScreen({
  chatKey,
  listOnPhones,
}: {
  chatKey: string;
  listOnPhones: boolean;
}) {
  const { actor, org } = await requireActiveOrg();
  const db = getDb();
  // the conversation list loads at the same time as this conversation (no waiting in turn)
  const overviewP = chatOverview(db, actor, org.id);
  overviewP.catch(() => undefined);
  const room = await openChat(db, actor, org.id, chatKey).catch((e) => {
    if (e instanceof AppError) notFound();
    throw e;
  });
  const [initial, loaded] = await Promise.all([
    getChatMessages(db, actor, org.id, room.id),
    overviewP,
  ]);
  // reading the messages marked this conversation read: show it so in the list too
  const seen = (c: ChatSummary): ChatSummary => (c.key === room.key ? { ...c, unread: 0 } : c);
  const opened = [loaded.general, ...loaded.projects, ...loaded.groups, ...loaded.directs].find(
    (c) => c.key === room.key,
  );
  const overview = {
    ...loaded,
    general: seen(loaded.general),
    projects: loaded.projects.map(seen),
    groups: loaded.groups.map((g) => ({ ...g, ...seen(g) })),
    directs: loaded.directs.map(seen),
    unreadTotal: Math.max(0, loaded.unreadTotal - (opened?.unread ?? 0)),
  };
  const startable = overview.people.filter(
    (p) => !overview.directs.some((d) => d.key === `dm-${p.userId}`),
  );

  // a way back: a project's chat leads back to the project; the others to the chat list
  const crumbs =
    room.projectId !== null ? (
      <BackLink href={`/dashboard/projects/${room.projectId}`} current="Chat">
        {room.title}
      </BackLink>
    ) : (
      <BackLink href="/dashboard/chat" current={room.key === "general" ? "General" : room.title}>
        Chat
      </BackLink>
    );

  return (
    <div className="grid w-full gap-2">
      {crumbs}
      <div className="flex h-[calc(100dvh-8.5rem)] min-h-[420px] w-full overflow-hidden rounded-lg border bg-card md:h-[calc(100dvh-6rem)]">
        <nav
          aria-label="Conversations"
          className={cn(
            "w-full shrink-0 overflow-y-auto border-r p-2 md:block md:w-72",
            listOnPhones ? "block" : "hidden",
          )}
        >
          <h1 className="px-2.5 pt-1.5 pb-2 text-lg font-bold">Chat</h1>
          <ul>
            <Row c={overview.general} active={room.key === "general"} />
          </ul>
          {overview.projects.length > 0 && (
            <>
              <p className="px-2.5 pt-4 pb-1 text-[10.5px] font-bold tracking-[0.09em] text-muted-foreground uppercase">
                Projects
              </p>
              <ul>
                {overview.projects.map((c) => (
                  <Row key={c.key} c={c} active={room.key === c.key} />
                ))}
              </ul>
            </>
          )}
          {(overview.groups.length > 0 || overview.canMakeGroups) && (
            <>
              <p className="px-2.5 pt-4 pb-1 text-[10.5px] font-bold tracking-[0.09em] text-muted-foreground uppercase">
                Groups
              </p>
              <ul>
                {overview.groups.map((c) => (
                  <Row
                    key={c.key}
                    c={c}
                    active={room.key === c.key}
                    note={c.member ? undefined : "Not in it"}
                  />
                ))}
              </ul>
              {overview.canMakeGroups && (
                <div className="px-1">
                  <NewGroupButton people={overview.people} />
                </div>
              )}
            </>
          )}
          <div className="flex items-center justify-between px-2.5 pt-4 pb-1">
            <p className="text-[10.5px] font-bold tracking-[0.09em] text-muted-foreground uppercase">
              Direct messages
            </p>
          </div>
          <ul>
            {overview.directs.map((c) => (
              <Row key={c.key} c={c} active={room.key === c.key} />
            ))}
          </ul>
          {startable.length > 0 && (
            <details className="mt-1 px-1">
              <summary className="flex cursor-pointer list-none items-center gap-2 rounded-md px-1.5 py-2 text-sm font-medium text-primary hover:bg-muted">
                <MessageSquarePlus className="size-4" aria-hidden /> New message
              </summary>
              <ul className="mt-1 grid gap-0.5 border-l pl-2">
                {startable.map((p) => (
                  <li key={p.userId}>
                    <Link
                      href={`/dashboard/chat/dm-${p.userId}`}
                      className="flex items-center gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                    >
                      <Avatar name={p.name} userId={p.userId} className="size-6 text-[10px]" />
                      {p.name}
                    </Link>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </nav>

        <section
          aria-label={room.title}
          className={cn("min-w-0 flex-1 flex-col md:flex", listOnPhones ? "hidden" : "flex")}
        >
          <header className="flex items-center gap-3 border-b px-4 py-3">
            <Link
              href="/dashboard/chat"
              className="-ml-1 flex size-8 items-center justify-center rounded-md hover:bg-muted md:hidden"
              aria-label="All conversations"
            >
              <ChevronLeft className="size-5" aria-hidden />
            </Link>
            <div className="min-w-0 flex-1">
              <h2 className="truncate font-bold">
                {room.kind === "general" ? "# General" : room.title}
              </h2>
              <p className="truncate text-xs text-muted-foreground">{room.sub}</p>
            </div>
            {room.group && (
              <GroupSettingsButton
                key={`${room.id}-${room.title}-${room.group.members.length}`}
                groupId={room.id}
                title={room.title}
                members={room.group.members}
                people={overview.people}
                canManage={room.group.canManage}
                amMember={room.group.amMember}
                me={actor.userId}
              />
            )}
            {room.projectId && (
              <Link
                href={`/dashboard/projects/${room.projectId}`}
                className="shrink-0 text-sm font-medium text-primary hover:underline"
              >
                Open project
              </Link>
            )}
          </header>
          <div className="min-h-0 flex-1">
            {/* a new key per conversation resets the message list */}
            <ChatRoomView key={room.id} room={room} initial={initial} />
          </div>
        </section>
      </div>
    </div>
  );
}
