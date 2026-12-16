"use client";

import type { Person } from "@obd/application";
import { LogOut, Settings2, Trash2, UsersRound, X } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  createGroupAction,
  deleteGroupAction,
  leaveGroupAction,
  updateGroupAction,
} from "@/app/dashboard/chat/actions";
import { Avatar } from "@/components/profile/avatar";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

function Sheet({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  return (
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-black/40 p-0 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div
        role="dialog"
        aria-modal
        aria-label={title}
        className="flex max-h-[90dvh] w-full max-w-md flex-col rounded-t-2xl border bg-card p-4 text-card-foreground shadow-xl sm:rounded-2xl"
      >
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="flex size-8 items-center justify-center rounded-full hover:bg-muted"
          >
            <X className="size-4" aria-hidden />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

/** A tick list of people with a search box. */
function PeoplePicker({
  people,
  chosen,
  onToggle,
}: {
  people: Person[];
  chosen: Set<string>;
  onToggle: (id: string) => void;
}) {
  const [q, setQ] = useState("");
  const shown = people.filter((p) => p.name.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div className="grid min-h-0 gap-2">
      <Input
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search people"
        aria-label="Search people"
      />
      <ul className="max-h-64 min-h-0 overflow-y-auto rounded-lg border">
        {shown.length === 0 && (
          <li className="px-3 py-3 text-sm text-muted-foreground">Nobody matches.</li>
        )}
        {shown.map((p) => (
          <li key={p.userId}>
            <label className="flex cursor-pointer items-center gap-2.5 px-3 py-2 text-sm hover:bg-muted">
              <input
                type="checkbox"
                className="size-4 accent-[var(--primary)]"
                checked={chosen.has(p.userId)}
                onChange={() => onToggle(p.userId)}
              />
              <Avatar name={p.name} userId={p.userId} className="size-7 text-[10px]" />
              <span className="truncate">{p.name}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

const toggle = (set: Set<string>, id: string) => {
  const next = new Set(set);
  if (next.has(id)) next.delete(id);
  else next.add(id);
  return next;
};

/** "New group": a name and the people in it. */
export function NewGroupButton({ people }: { people: Person[] }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const close = () => {
    setOpen(false);
    setTitle("");
    setChosen(new Set());
    setError(null);
  };
  const save = () =>
    start(async () => {
      const r = await createGroupAction(title, [...chosen]);
      if (!r.ok) return setError(r.error);
      close();
      router.push(`/dashboard/chat/${r.key}`);
      router.refresh();
    });
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center gap-2 rounded-md px-2.5 py-2 text-sm font-medium text-primary hover:bg-muted"
      >
        <UsersRound className="size-4" aria-hidden /> New group
      </button>
      {open && (
        <Sheet title="New group" onClose={close}>
          <div className="grid min-h-0 gap-3">
            <div className="grid gap-1.5">
              <Label htmlFor="group-title">Group name</Label>
              <Input
                id="group-title"
                value={title}
                maxLength={60}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. Shop floor, Weekend team"
              />
            </div>
            <div className="grid min-h-0 gap-1.5">
              <p className="text-sm font-medium">
                Who is in it{" "}
                <span className="font-normal text-muted-foreground">
                  ({chosen.size} chosen, plus you)
                </span>
              </p>
              <PeoplePicker
                people={people}
                chosen={chosen}
                onToggle={(id) => setChosen((c) => toggle(c, id))}
              />
            </div>
            {error && <p className="text-sm text-destructive">{error}</p>}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={close}>
                Cancel
              </Button>
              <Button
                type="button"
                onClick={save}
                disabled={pending || !title.trim() || chosen.size === 0}
              >
                {pending ? "Making…" : "Make group"}
              </Button>
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}

/** The group's people, and (for whoever may) renaming it, adding or removing people, deleting it. */
export function GroupSettingsButton({
  groupId,
  title,
  members,
  people,
  canManage,
  amMember,
  me,
}: {
  groupId: string;
  title: string;
  members: Person[];
  /** everyone in the business except me */
  people: Person[];
  canManage: boolean;
  amMember: boolean;
  me: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(title);
  const [adding, setAdding] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const memberIds = new Set(members.map((m) => m.userId));
  const outside = people.filter((p) => !memberIds.has(p.userId));
  const done = (r: { ok: boolean; error?: string }, after?: () => void) => {
    if (!r.ok) return setError(r.error ?? "Something went wrong.");
    setError(null);
    after?.();
    router.refresh();
  };
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium hover:bg-muted"
      >
        <Settings2 className="size-4" aria-hidden />
        <span className="hidden sm:inline">{canManage ? "Manage group" : "People"}</span>
      </button>
      {open && (
        <Sheet
          title={canManage ? "Manage group" : "People in this group"}
          onClose={() => setOpen(false)}
        >
          <div className="grid min-h-0 gap-4 overflow-y-auto">
            {canManage && (
              <div className="flex items-end gap-2">
                <div className="grid flex-1 gap-1.5">
                  <Label htmlFor="group-rename">Group name</Label>
                  <Input
                    id="group-rename"
                    value={name}
                    maxLength={60}
                    onChange={(e) => setName(e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending || !name.trim() || name.trim() === title}
                  onClick={() =>
                    start(async () => done(await updateGroupAction(groupId, { title: name })))
                  }
                >
                  Rename
                </Button>
              </div>
            )}

            <div className="grid gap-1.5">
              <p className="text-sm font-medium">In the group ({members.length})</p>
              <ul className="divide-y rounded-lg border">
                {members.map((m) => (
                  <li key={m.userId} className="flex items-center gap-2.5 px-3 py-2 text-sm">
                    <Avatar name={m.name} userId={m.userId} className="size-7 text-[10px]" />
                    <span className="flex-1 truncate">
                      {m.name}
                      {m.userId === me && <span className="text-muted-foreground"> (you)</span>}
                    </span>
                    {canManage && m.userId !== me && (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() =>
                          start(async () =>
                            done(await updateGroupAction(groupId, { remove: [m.userId] })),
                          )
                        }
                        className="rounded-full px-2 py-1 text-xs font-semibold text-destructive hover:bg-destructive/10"
                      >
                        Remove
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            {canManage && outside.length > 0 && (
              <div className="grid min-h-0 gap-1.5">
                <p className="text-sm font-medium">Add people</p>
                <PeoplePicker
                  people={outside}
                  chosen={adding}
                  onToggle={(id) => setAdding((c) => toggle(c, id))}
                />
                <Button
                  type="button"
                  className="justify-self-end"
                  disabled={pending || adding.size === 0}
                  onClick={() =>
                    start(async () =>
                      done(await updateGroupAction(groupId, { add: [...adding] }), () =>
                        setAdding(new Set()),
                      ),
                    )
                  }
                >
                  {adding.size === 0
                    ? "Add people"
                    : `Add ${adding.size} ${adding.size === 1 ? "person" : "people"}`}
                </Button>
              </div>
            )}

            {error && <p className="text-sm text-destructive">{error}</p>}

            <div className={cn("flex flex-wrap justify-between gap-2 border-t pt-3")}>
              {amMember ? (
                <Button
                  type="button"
                  variant="ghost"
                  disabled={pending}
                  onClick={() =>
                    start(async () =>
                      done(await leaveGroupAction(groupId), () => router.push("/dashboard/chat")),
                    )
                  }
                >
                  <LogOut className="size-4" aria-hidden /> Leave group
                </Button>
              ) : canManage ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={pending}
                  onClick={() =>
                    start(async () => done(await updateGroupAction(groupId, { add: [me] })))
                  }
                >
                  <UsersRound className="size-4" aria-hidden /> Join this group
                </Button>
              ) : (
                <span />
              )}
              {canManage && (
                <Button
                  type="button"
                  variant="ghost"
                  className="text-destructive hover:bg-destructive/10"
                  disabled={pending}
                  onClick={() => {
                    if (!window.confirm(`Delete "${title}" and all its messages for everyone?`))
                      return;
                    start(async () =>
                      done(await deleteGroupAction(groupId), () => router.push("/dashboard/chat")),
                    );
                  }}
                >
                  <Trash2 className="size-4" aria-hidden /> Delete group
                </Button>
              )}
            </div>
          </div>
        </Sheet>
      )}
    </>
  );
}
