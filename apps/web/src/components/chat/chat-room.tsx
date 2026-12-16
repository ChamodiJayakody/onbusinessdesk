"use client";

import type { ChatMessage, ChatRoom } from "@obd/application";
import { Pencil, SendHorizontal, Trash2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { Fragment, useCallback, useEffect, useRef, useState, useTransition } from "react";
import {
  deleteMessageAction,
  editMessageAction,
  sendMessageAction,
} from "@/app/dashboard/chat/actions";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

const POLL_MS = 4000;

type Loaded = { messages: ChatMessage[]; hasMore: boolean; serverTime: string };

const timeOf = (iso: string) =>
  new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
const dayOf = (iso: string) => new Date(iso).toLocaleDateString("en-CA");
const dayLabel = (iso: string) => {
  const d = dayOf(iso);
  const today = new Date().toLocaleDateString("en-CA");
  const yesterday = new Date(Date.now() - 86400000).toLocaleDateString("en-CA");
  if (d === today) return "Today";
  if (d === yesterday) return "Yesterday";
  return new Date(iso).toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
};

/** Links in a message become clickable; everything else stays plain text. */
function MessageText({ text }: { text: string }) {
  const parts = text.split(/(https?:\/\/[^\s<]+)/g);
  return (
    <p className="text-sm break-words whitespace-pre-wrap">
      {parts.map((p, i) =>
        /^https?:\/\//.test(p) ? (
          <a
            key={i}
            href={p}
            target="_blank"
            rel="noopener noreferrer"
            className="text-primary underline"
          >
            {p}
          </a>
        ) : (
          <Fragment key={i}>{p}</Fragment>
        ),
      )}
    </p>
  );
}

/** Merges fresh messages into the list by id (new ones appended, changed ones replaced). */
function merge(list: ChatMessage[], fresh: ChatMessage[]) {
  const byId = new Map(list.map((m) => [m.id, m]));
  for (const m of fresh) byId.set(m.id, m);
  return [...byId.values()].sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function ChatRoomView({ room, initial }: { room: ChatRoom; initial: Loaded }) {
  const router = useRouter();
  const [messages, setMessages] = useState(initial.messages);
  const [hasMore, setHasMore] = useState(initial.hasMore);
  const [error, setError] = useState<string | null>(null);
  const [draft, setDraft] = useState("");
  const [editing, setEditing] = useState<{ id: string; text: string } | null>(null);
  const [sending, startSending] = useTransition();
  const since = useRef(initial.serverTime);
  const listRef = useRef<HTMLDivElement>(null);
  const stickToBottom = useRef(true);

  // ask for anything new every few seconds while the page is visible
  const refresh = useCallback(async () => {
    const res = await fetch(
      `/dashboard/chat/messages?c=${room.id}&since=${encodeURIComponent(since.current)}`,
      { cache: "no-store" },
    ).catch(() => null);
    if (!res?.ok) return;
    const data = (await res.json()) as Loaded;
    since.current = data.serverTime;
    if (data.messages.length) setMessages((list) => merge(list, data.messages));
  }, [room.id]);
  useEffect(() => {
    const id = setInterval(() => {
      if (document.visibilityState === "visible") void refresh();
    }, POLL_MS);
    const onFocus = () => void refresh();
    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
    };
  }, [refresh]);

  // keep the newest message in view unless the person has scrolled up to read older ones
  useEffect(() => {
    const el = listRef.current;
    if (el && stickToBottom.current) el.scrollTop = el.scrollHeight;
  }, [messages]);
  const onScroll = () => {
    const el = listRef.current;
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
  };

  const loadEarlier = async () => {
    const first = messages[0];
    if (!first) return;
    const el = listRef.current;
    const before = el?.scrollHeight ?? 0;
    const res = await fetch(
      `/dashboard/chat/messages?c=${room.id}&before=${encodeURIComponent(first.createdAt)}`,
      { cache: "no-store" },
    );
    if (!res.ok) return;
    const data = (await res.json()) as Loaded;
    stickToBottom.current = false;
    setMessages((list) => merge(list, data.messages));
    setHasMore(data.hasMore);
    // keep the view where it was
    requestAnimationFrame(() => {
      if (el) el.scrollTop = el.scrollHeight - before;
    });
  };

  const send = () => {
    const text = draft.trim();
    if (!text || sending) return;
    setError(null);
    startSending(async () => {
      const r = await sendMessageAction(room.id, text);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setDraft("");
      stickToBottom.current = true;
      await refresh();
      router.refresh(); // the conversation list and unread badges
    });
  };

  const saveEdit = () => {
    if (!editing) return;
    startSending(async () => {
      const r = await editMessageAction(editing.id, editing.text);
      if (!r.ok) setError(r.error);
      else {
        setEditing(null);
        await refresh();
      }
    });
  };

  const remove = (id: string) => {
    if (!window.confirm("Delete this message?")) return;
    startSending(async () => {
      const r = await deleteMessageAction(id);
      if (!r.ok) setError(r.error);
      else await refresh();
    });
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div
        ref={listRef}
        onScroll={onScroll}
        className="min-h-0 flex-1 overflow-y-auto px-4 py-3"
        aria-live="polite"
        aria-label="Messages"
      >
        {hasMore && (
          <div className="mb-3 text-center">
            <Button size="sm" variant="ghost" onClick={loadEarlier}>
              Load earlier messages
            </Button>
          </div>
        )}
        {messages.length === 0 && (
          <p className="py-16 text-center text-sm text-muted-foreground">
            No messages yet. Say hello 👋
          </p>
        )}
        {messages.map((m, i) => {
          const prev = messages[i - 1];
          const newDay = !prev || dayOf(prev.createdAt) !== dayOf(m.createdAt);
          // messages from the same person within 5 minutes sit together under one name
          const grouped =
            !newDay &&
            prev?.author.userId === m.author.userId &&
            new Date(m.createdAt).getTime() - new Date(prev.createdAt).getTime() < 5 * 60000;
          return (
            <Fragment key={m.id}>
              {newDay && (
                <div className="my-3 flex items-center gap-3 text-xs font-semibold text-muted-foreground">
                  <span className="h-px flex-1 bg-border" />
                  {dayLabel(m.createdAt)}
                  <span className="h-px flex-1 bg-border" />
                </div>
              )}
              {/* your own messages sit on the right in the business colour; others on the left */}
              <div
                className={cn(
                  "group relative flex gap-3 px-2 py-0.5",
                  m.mine && "flex-row-reverse",
                  !grouped && "mt-2 pt-1.5",
                )}
              >
                {!m.mine && (
                  <div className="w-9 shrink-0">
                    {!grouped && (
                      <Avatar
                        name={m.author.name}
                        userId={m.author.userId}
                        className="size-9 text-xs"
                      />
                    )}
                  </div>
                )}
                <div
                  className={cn(
                    "flex max-w-[78%] min-w-0 flex-col gap-0.5",
                    m.mine ? "items-end" : "items-start",
                  )}
                >
                  {!grouped && (
                    <p className={cn("flex items-baseline gap-2", m.mine && "flex-row-reverse")}>
                      <span className="text-sm font-semibold">
                        {m.mine ? "You" : m.author.name}
                      </span>
                      <span className="text-xs text-muted-foreground">{timeOf(m.createdAt)}</span>
                    </p>
                  )}
                  {m.deleted ? (
                    <p className="rounded-2xl border border-dashed px-3.5 py-2 text-sm text-muted-foreground italic">
                      Message deleted
                    </p>
                  ) : editing?.id === m.id ? (
                    <div className="grid w-[min(520px,70vw)] gap-2 py-1">
                      <textarea
                        value={editing.text}
                        onChange={(e) => setEditing({ id: m.id, text: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === "Enter" && !e.shiftKey) {
                            e.preventDefault();
                            saveEdit();
                          }
                          if (e.key === "Escape") setEditing(null);
                        }}
                        rows={2}
                        maxLength={4000}
                        aria-label="Change message"
                        className="w-full resize-none rounded-md border bg-card px-3 py-2 text-sm"
                        autoFocus
                      />
                      <div className="flex gap-2">
                        <Button size="sm" onClick={saveEdit}>
                          Save
                        </Button>
                        <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>
                          Cancel
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <div
                      className={cn(
                        "rounded-2xl px-3.5 py-2 text-sm",
                        m.mine
                          ? "rounded-tr-md bg-primary text-primary-foreground [&_a]:text-primary-foreground [&_a]:underline"
                          : "rounded-tl-md border bg-card shadow-[0_2px_8px_rgb(0_0_0/0.04)]",
                      )}
                    >
                      <MessageText text={m.body ?? ""} />
                      {m.editedAt && (
                        <span
                          className={cn(
                            "text-[11px]",
                            m.mine ? "text-primary-foreground/75" : "text-muted-foreground",
                          )}
                        >
                          {" "}
                          (edited)
                        </span>
                      )}
                    </div>
                  )}
                </div>
                {!m.deleted && editing?.id !== m.id && (m.mine || m.canDelete) && (
                  <div
                    className={cn(
                      "absolute -top-3 hidden gap-0.5 rounded-md border bg-card p-0.5 shadow-sm group-hover:flex group-focus-within:flex",
                      m.mine ? "left-2" : "right-2",
                    )}
                  >
                    {m.mine && (
                      <button
                        type="button"
                        onClick={() => setEditing({ id: m.id, text: m.body ?? "" })}
                        className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
                        aria-label="Change message"
                        title="Change"
                      >
                        <Pencil className="size-3.5" aria-hidden />
                      </button>
                    )}
                    {m.canDelete && (
                      <button
                        type="button"
                        onClick={() => remove(m.id)}
                        className="flex size-7 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-destructive"
                        aria-label="Delete message"
                        title="Delete"
                      >
                        <Trash2 className="size-3.5" aria-hidden />
                      </button>
                    )}
                  </div>
                )}
              </div>
            </Fragment>
          );
        })}
      </div>

      <div className="border-t bg-card p-3">
        {error && (
          <p role="alert" className="mb-2 text-sm text-destructive">
            {error}
          </p>
        )}
        {room.canPost ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send();
            }}
            className="flex items-end gap-2"
          >
            <textarea
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  send();
                }
              }}
              rows={Math.min(6, Math.max(1, draft.split("\n").length))}
              maxLength={4000}
              placeholder={`Message ${room.kind === "general" ? "everyone" : room.title}`}
              aria-label="Message"
              className="max-h-40 min-h-10 flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
            />
            <Button type="submit" disabled={!draft.trim() || sending} aria-label="Send">
              <SendHorizontal className="size-4" aria-hidden />
            </Button>
          </form>
        ) : (
          <p className="text-center text-sm text-muted-foreground">
            {room.kind === "direct"
              ? "This person is no longer in the business."
              : room.kind === "group"
                ? "You can read this group because you're the Owner. Add yourself to write in it."
                : "You can read this conversation but not write in it."}
          </p>
        )}
        {room.canPost && (
          <p className="mt-1.5 hidden text-[11px] text-muted-foreground md:block">
            Enter to send · Shift + Enter for a new line
          </p>
        )}
      </div>
    </div>
  );
}
