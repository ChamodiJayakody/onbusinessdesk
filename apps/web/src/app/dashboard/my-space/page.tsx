import { getMyNote, listMyNotes, listMyTodos, type MyTodo } from "@obd/application";
import { addDays } from "@obd/domain";
import { Check, Lock, Pencil, Pin, PinOff, Plus, StickyNote, Trash2 } from "lucide-react";
import Link from "next/link";
import { FormError } from "@/components/form-error";
import { Modal } from "@/components/modal";
import { NotesEditor } from "@/components/notes/notes-editor";
import { RichText } from "@/components/notes/rich-text";
import { PageHeader } from "@/components/page-header";
import { SectionTabs, type SectionTab } from "@/components/section/section-tabs";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { todayIn } from "@/lib/labels";
import { cn } from "@/lib/utils";
import { getDb } from "@/server/db";
import { requireActiveOrg } from "@/server/session";
import {
  addTodoAction,
  clearDoneAction,
  deleteNoteAction,
  deleteTodoAction,
  editTodoAction,
  pinNoteAction,
  saveNoteAction,
  toggleTodoAction,
} from "./actions";

const TODO = "/dashboard/my-space";
const NOTES = "/dashboard/my-space?tab=notes";

const shortDate = (iso: string) =>
  new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  });

function dueLabel(dueOn: string | null, today: string) {
  if (!dueOn) return null;
  if (dueOn < today) return { text: `${shortDate(dueOn)} · late`, tone: "late" as const };
  if (dueOn === today) return { text: "Today", tone: "soon" as const };
  if (dueOn === addDays(today, 1)) return { text: "Tomorrow", tone: "soon" as const };
  return { text: shortDate(dueOn), tone: "later" as const };
}

const updatedLabel = (d: Date) =>
  d.toLocaleString("en-GB", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Asia/Colombo",
  });

export default async function MySpacePage({
  searchParams,
}: {
  searchParams: Promise<{ tab?: string; note?: string; edit?: string; error?: string }>;
}) {
  const { actor, org } = await requireActiveOrg();
  const sp = await searchParams;
  const db = getDb();
  const tab = sp.tab === "notes" ? "notes" : "todo";
  const [todos, notes] = await Promise.all([
    listMyTodos(db, actor, org.id),
    listMyNotes(db, actor, org.id),
  ]);
  const today = todayIn();

  const tabs: SectionTab[] = [
    { key: "todo", label: "To-do", href: TODO, count: todos.open.length },
    { key: "notes", label: "Notes", href: NOTES, count: notes.length },
  ];

  return (
    <div className="grid w-full gap-4">
      <PageHeader
        eyebrow="Just for you"
        title="My space"
        description={
          <span className="inline-flex items-center gap-1.5">
            <Lock className="size-3.5" aria-hidden />
            Only you can see this page, in {org.name}. Not your manager, not the Owner.
          </span>
        }
      />
      <SectionTabs tabs={tabs} active={tab} />
      {tab === "todo" ? (
        <TodoTab todos={todos} today={today} error={sp.error} editId={sp.edit} />
      ) : (
        <NotesTab notes={notes} noteParam={sp.note} editing={sp.edit === "1"} error={sp.error} />
      )}
    </div>
  );
}

/* ---------- to-do ---------- */

function TodoRow({ t, today }: { t: MyTodo; today: string }) {
  const due = dueLabel(t.dueOn, today);
  const done = Boolean(t.doneAt);
  return (
    <li className="group flex items-center gap-3 px-4 py-2.5">
      <form action={toggleTodoAction}>
        <input type="hidden" name="todoId" value={t.id} />
        <button
          type="submit"
          aria-label={done ? `Mark "${t.text}" as not done` : `Mark "${t.text}" as done`}
          className={cn(
            "flex size-6 items-center justify-center rounded-full border-2 transition-colors",
            done
              ? "border-primary bg-primary text-white"
              : "border-muted-foreground/40 text-transparent hover:border-primary hover:text-primary/50",
          )}
        >
          <Check className="size-3.5" aria-hidden />
        </button>
      </form>
      <span className={cn("min-w-0 flex-1 text-sm", done && "text-muted-foreground line-through")}>
        {t.text}
      </span>
      {due && !done && (
        <span
          className={cn(
            "shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold",
            due.tone === "late" && "bg-[#ffe9ea] text-destructive",
            due.tone === "soon" && "bg-[#fff4d6] text-[#8a5a00]",
            due.tone === "later" && "bg-muted text-muted-foreground",
          )}
        >
          {due.text}
        </span>
      )}
      <span className="flex shrink-0 gap-0.5 sm:opacity-0 sm:group-focus-within:opacity-100 sm:group-hover:opacity-100">
        {!done && (
          <Link
            href={`${TODO}?edit=${t.id}`}
            scroll={false}
            aria-label={`Edit "${t.text}"`}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <Pencil className="size-3.5" aria-hidden />
          </Link>
        )}
        <form action={deleteTodoAction}>
          <input type="hidden" name="todoId" value={t.id} />
          <button
            type="submit"
            aria-label={`Delete "${t.text}"`}
            className="flex size-8 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-destructive"
          >
            <Trash2 className="size-3.5" aria-hidden />
          </button>
        </form>
      </span>
    </li>
  );
}

function TodoTab({
  todos,
  today,
  error,
  editId,
}: {
  todos: Awaited<ReturnType<typeof listMyTodos>>;
  today: string;
  error?: string;
  editId?: string;
}) {
  const editing = editId ? todos.open.find((t) => t.id === editId) : undefined;
  const late = todos.open.filter((t) => t.dueOn && t.dueOn < today);
  const rest = todos.open.filter((t) => !(t.dueOn && t.dueOn < today));
  return (
    <div className="grid gap-4">
      {!editing && <FormError message={error} />}
      <form
        action={addTodoAction}
        className="flex flex-wrap items-end gap-3 rounded-2xl border bg-card p-4 shadow-sm"
      >
        <div className="grid min-w-[min(100%,260px)] flex-1 gap-1.5">
          <Label htmlFor="todo-text">Add a to-do</Label>
          <Input
            id="todo-text"
            name="text"
            required
            maxLength={300}
            placeholder="e.g. Call the printer about the cards"
            autoComplete="off"
          />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="todo-due">By (optional)</Label>
          <Input id="todo-due" name="dueOn" type="date" className="w-[170px]" />
        </div>
        <Button type="submit">
          <Plus aria-hidden /> Add
        </Button>
      </form>

      {todos.open.length === 0 ? (
        <div className="grid justify-items-center gap-1 rounded-2xl border border-dashed bg-card px-6 py-10 text-center">
          <p className="font-semibold">Nothing on your list</p>
          <p className="text-sm text-muted-foreground">
            Add the small things you need to remember. Team work belongs in Tasks.
          </p>
        </div>
      ) : (
        <div className="grid gap-4">
          {late.length > 0 && (
            <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
              <h2 className="border-b bg-[#fff5f5] px-4 py-2.5 text-sm font-semibold text-destructive dark:bg-destructive/10">
                Late ({late.length})
              </h2>
              <ul className="divide-y">
                {late.map((t) => (
                  <TodoRow key={t.id} t={t} today={today} />
                ))}
              </ul>
            </section>
          )}
          {rest.length > 0 && (
            <section className="overflow-hidden rounded-2xl border bg-card shadow-sm">
              <h2 className="border-b bg-muted/50 px-4 py-2.5 text-sm font-semibold">
                To do ({rest.length})
              </h2>
              <ul className="divide-y">
                {rest.map((t) => (
                  <TodoRow key={t.id} t={t} today={today} />
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {todos.done.length > 0 && (
        <details className="group overflow-hidden rounded-2xl border bg-card shadow-sm">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-2.5 text-sm font-semibold [&::-webkit-details-marker]:hidden">
            <span>
              Done ({todos.doneTotal})
              <span className="ml-2 font-normal text-muted-foreground group-open:hidden">Show</span>
            </span>
          </summary>
          <ul className="divide-y border-t">
            {todos.done.map((t) => (
              <TodoRow key={t.id} t={t} today={today} />
            ))}
          </ul>
          <form action={clearDoneAction} className="border-t px-4 py-2.5">
            <Button type="submit" size="sm" variant="outline">
              <Trash2 aria-hidden /> Clear finished to-dos
            </Button>
          </form>
        </details>
      )}

      {editing && (
        <Modal title="Edit to-do" closeHref={TODO}>
          <FormError message={error} />
          <form action={editTodoAction} className="grid gap-4">
            <input type="hidden" name="todoId" value={editing.id} />
            <div className="grid gap-1.5">
              <Label htmlFor="edit-text">To-do</Label>
              <Input
                id="edit-text"
                name="text"
                required
                maxLength={300}
                defaultValue={editing.text}
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="edit-due">By (optional)</Label>
              <Input
                id="edit-due"
                name="dueOn"
                type="date"
                defaultValue={editing.dueOn ?? ""}
                className="w-[170px]"
              />
            </div>
            <div className="flex gap-2">
              <Button type="submit">Save</Button>
              <Button asChild variant="outline">
                <Link href={TODO} scroll={false}>
                  Cancel
                </Link>
              </Button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  );
}

/* ---------- notes ---------- */

async function NotesTab({
  notes,
  noteParam,
  editing,
  error,
}: {
  notes: Awaited<ReturnType<typeof listMyNotes>>;
  noteParam?: string;
  editing: boolean;
  error?: string;
}) {
  const { actor, org } = await requireActiveOrg();
  const isNew = noteParam === "new";
  const pickedId = isNew ? null : (notes.find((n) => n.id === noteParam)?.id ?? notes[0]?.id);
  const note = pickedId ? await getMyNote(getDb(), actor, org.id, pickedId) : null;
  const showForm = isNew || (editing && note) || (!note && notes.length === 0);

  return (
    <div className="grid gap-4 md:grid-cols-[280px_minmax(0,1fr)]">
      <aside className="grid content-start gap-2">
        <Button asChild>
          <Link href={`${NOTES}&note=new`} scroll={false}>
            <Plus aria-hidden /> New note
          </Link>
        </Button>
        {notes.length > 0 && (
          <ul className="grid gap-1.5">
            {notes.map((n) => {
              const on = !isNew && n.id === note?.id;
              return (
                <li key={n.id}>
                  <Link
                    href={`${NOTES}&note=${n.id}`}
                    scroll={false}
                    aria-current={on ? "page" : undefined}
                    className={cn(
                      "grid gap-0.5 rounded-xl border px-3 py-2.5 transition-colors",
                      on ? "border-primary/40 bg-card shadow-sm" : "bg-card/60 hover:bg-card",
                    )}
                  >
                    <span className="flex items-center gap-1.5 text-sm font-semibold">
                      {n.pinned && (
                        <Pin className="size-3 shrink-0 text-primary" aria-label="Pinned" />
                      )}
                      <span className="truncate">{n.title}</span>
                    </span>
                    {n.preview && (
                      <span className="line-clamp-2 text-xs text-muted-foreground">
                        {n.preview}
                      </span>
                    )}
                    <span className="text-[11px] text-muted-foreground">
                      {updatedLabel(n.updatedAt)}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </aside>

      <section className="min-w-0 rounded-2xl border bg-card p-5 shadow-sm">
        {showForm ? (
          <form action={saveNoteAction} className="grid gap-4">
            <FormError message={error} />
            <input type="hidden" name="noteId" value={isNew || !note ? "" : note.id} />
            <div className="grid gap-1.5">
              <Label htmlFor="note-title">Title</Label>
              <Input
                id="note-title"
                name="title"
                maxLength={120}
                defaultValue={isNew || !note ? "" : note.title}
                placeholder="Leave empty to use the first line"
                autoFocus
              />
            </div>
            <div className="grid gap-1.5">
              <Label htmlFor="note-body">Note</Label>
              <NotesEditor
                id="note-body"
                name="body"
                rows={14}
                maxLength={20000}
                defaultValue={isNew || !note ? "" : note.body}
              />
            </div>
            <div className="flex flex-wrap gap-2">
              <Button type="submit">Save note</Button>
              {(note || isNew) && notes.length > 0 && (
                <Button asChild variant="outline">
                  <Link href={isNew || !note ? NOTES : `${NOTES}&note=${note.id}`} scroll={false}>
                    Cancel
                  </Link>
                </Button>
              )}
            </div>
          </form>
        ) : note ? (
          <article className="grid gap-4">
            <FormError message={error} />
            <header className="flex flex-wrap items-start justify-between gap-3 border-b pb-3">
              <div className="min-w-0">
                <h2 className="text-xl font-bold break-words">{note.title}</h2>
                <p className="text-xs text-muted-foreground">
                  Last changed {updatedLabel(note.updatedAt)}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <Button asChild size="sm" variant="outline">
                  <Link href={`${NOTES}&note=${note.id}&edit=1`} scroll={false}>
                    <Pencil className="size-3.5" aria-hidden /> Edit
                  </Link>
                </Button>
                <form action={pinNoteAction}>
                  <input type="hidden" name="noteId" value={note.id} />
                  <input type="hidden" name="pinned" value={note.pinned ? "false" : "true"} />
                  <Button type="submit" size="sm" variant="outline">
                    {note.pinned ? (
                      <PinOff className="size-3.5" aria-hidden />
                    ) : (
                      <Pin className="size-3.5" aria-hidden />
                    )}
                    {note.pinned ? "Unpin" : "Pin to top"}
                  </Button>
                </form>
                <details className="group relative">
                  <summary className="inline-flex h-8 cursor-pointer list-none items-center gap-1.5 rounded-full border bg-background px-3 shadow-xs text-sm font-medium text-destructive hover:bg-muted [&::-webkit-details-marker]:hidden">
                    <Trash2 className="size-3.5" aria-hidden /> Delete
                  </summary>
                  <form
                    action={deleteNoteAction}
                    className="absolute right-0 z-10 mt-1 grid w-56 gap-2 rounded-xl border bg-card p-3 text-sm shadow-lg"
                  >
                    <input type="hidden" name="noteId" value={note.id} />
                    <p>Delete this note? It can&apos;t be brought back.</p>
                    <Button type="submit" size="sm" variant="destructive">
                      Yes, delete it
                    </Button>
                  </form>
                </details>
              </div>
            </header>
            {note.body ? (
              <RichText text={note.body} />
            ) : (
              <p className="text-sm text-muted-foreground">This note is empty.</p>
            )}
          </article>
        ) : (
          <div className="grid justify-items-center gap-2 py-10 text-center">
            <StickyNote className="size-6 text-muted-foreground" aria-hidden />
            <p className="text-sm text-muted-foreground">Pick a note on the left.</p>
          </div>
        )}
      </section>
    </div>
  );
}
