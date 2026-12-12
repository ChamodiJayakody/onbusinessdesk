"use client";

import { ArrowRight, Copy, FolderKanban, Mail, MapPin, Phone, X } from "lucide-react";
import Link from "next/link";
import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { clientCardAction, type ClientCard } from "@/app/dashboard/clients/actions";
import { cn } from "@/lib/utils";

const STATUS: Record<string, string> = {
  active: "Active",
  on_hold: "On hold",
  completed: "Completed",
  archived: "Archived",
};

/**
 * A client's name that opens their details in a pop-up (contact details and their projects),
 * so a quick look doesn't leave the page. "Open client" goes to the full page.
 */
export function ClientLink({
  id,
  children,
  className,
}: {
  id: string;
  children: ReactNode;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  const [card, setCard] = useState<ClientCard | null | undefined>(undefined);

  useEffect(() => {
    if (!open) return;
    let live = true;
    if (card === undefined) clientCardAction(id).then((c) => live && setCard(c));
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => {
      live = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [open, id, card]);

  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          setOpen(true);
        }}
        aria-haspopup="dialog"
        className={cn("cursor-pointer text-left hover:underline", className)}
      >
        {children}
      </button>
      {open &&
        createPortal(
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-black/25 p-4 backdrop-blur-[2px]"
            onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-label="Client"
              className="w-full max-w-md rounded-2xl border bg-card p-5 text-left shadow-2xl"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-xs font-semibold tracking-wide text-primary uppercase">
                    {card?.contact.kind === "supplier" ? "Supplier" : "Client"}
                  </p>
                  <h2 className="mt-0.5 truncate text-lg font-semibold">
                    {card ? card.contact.name : card === null ? "Not available" : children}
                  </h2>
                </div>
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Close"
                  className="-mt-1 -mr-1 flex size-8 items-center justify-center rounded-full text-muted-foreground hover:bg-muted"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>

              {card === undefined && (
                <div className="mt-4 grid gap-2" aria-busy="true">
                  {[0, 1, 2].map((i) => (
                    <div key={i} className="h-5 animate-pulse rounded bg-muted" />
                  ))}
                </div>
              )}
              {card === null && (
                <p className="mt-3 text-sm text-muted-foreground">
                  You can&apos;t see this contact, or it was removed.
                </p>
              )}
              {card && (
                <>
                  <dl className="mt-4 grid gap-2 text-sm">
                    <Line icon={Mail} label="Email" value={card.contact.email} copy />
                    <Line icon={Phone} label="Phone" value={card.contact.phone} copy />
                    <Line icon={MapPin} label="Address" value={card.contact.address} />
                  </dl>
                  {card.contact.notes && (
                    <p className="mt-3 rounded-lg bg-muted/60 px-3 py-2 text-sm whitespace-pre-wrap">
                      {card.contact.notes}
                    </p>
                  )}
                  <div className="mt-4 border-t pt-3">
                    <p className="mb-2 text-xs font-semibold text-muted-foreground uppercase">
                      Projects ({card.projects.length})
                    </p>
                    {card.projects.length === 0 ? (
                      <p className="text-sm text-muted-foreground">No projects yet.</p>
                    ) : (
                      <ul className="grid max-h-48 gap-1 overflow-y-auto">
                        {card.projects.map((p) => (
                          <li key={p.id}>
                            <Link
                              href={`/dashboard/projects/${p.id}`}
                              className="flex items-center justify-between gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-muted"
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <FolderKanban
                                  className="size-3.5 shrink-0 text-muted-foreground"
                                  aria-hidden
                                />
                                <span className="truncate">{p.name}</span>
                              </span>
                              <span className="text-xs text-muted-foreground">
                                {STATUS[p.status] ?? p.status}
                              </span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                  <Link
                    href={`/dashboard/clients/${card.contact.id}`}
                    className="mt-4 inline-flex h-9 items-center gap-1.5 rounded-full bg-primary px-4 text-sm font-medium text-primary-foreground hover:bg-primary/90"
                  >
                    {card.canEdit ? "Open and edit" : "Open client"}
                    <ArrowRight className="size-4" aria-hidden />
                  </Link>
                </>
              )}
            </div>
          </div>,
          document.querySelector("[data-app-shell]") ?? document.body,
        )}
    </>
  );
}

function Line({
  icon: Icon,
  label,
  value,
  copy = false,
}: {
  icon: typeof Mail;
  label: string;
  value: string | null;
  copy?: boolean;
}) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="flex items-center gap-2">
      <Icon className="size-4 shrink-0 text-muted-foreground" aria-hidden />
      <dt className="sr-only">{label}</dt>
      <dd className="min-w-0 flex-1 truncate">
        {value ?? <span className="text-muted-foreground">No {label.toLowerCase()}</span>}
      </dd>
      {copy && value && (
        <button
          type="button"
          onClick={() => {
            void navigator.clipboard?.writeText(value).then(() => {
              setCopied(true);
              setTimeout(() => setCopied(false), 1200);
            });
          }}
          className="flex h-7 items-center gap-1 rounded-full px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground"
          aria-label={`Copy ${label.toLowerCase()}`}
        >
          <Copy className="size-3" aria-hidden />
          {copied ? "Copied" : "Copy"}
        </button>
      )}
    </div>
  );
}
