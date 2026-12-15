"use client";

import { Bold, Heading, Highlighter, List } from "lucide-react";
import { useRef } from "react";
import { cn } from "@/lib/utils";

/**
 * A notes box with four small helpers above it: heading, bold, highlight and list. They add the
 * plain-text marks RichText understands (# , **…**, ==…==, - ), around the selected words.
 */
export function NotesEditor({
  name,
  id,
  defaultValue,
  rows = 5,
  maxLength = 4000,
  className,
}: {
  name: string;
  id?: string;
  defaultValue?: string;
  rows?: number;
  maxLength?: number;
  className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);

  const apply = (kind: "heading" | "bold" | "highlight" | "list") => {
    const el = ref.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const picked = value.slice(a, b);
    let next: string;
    let caret: number;
    if (kind === "bold" || kind === "highlight") {
      const mark = kind === "bold" ? "**" : "==";
      const word = picked || (kind === "bold" ? "bold text" : "highlighted text");
      next = value.slice(0, a) + mark + word + mark + value.slice(b);
      caret = a + mark.length + word.length + mark.length;
    } else {
      // whole lines: from the start of the first selected line to the end of the last
      const start = value.lastIndexOf("\n", a - 1) + 1;
      const endAt = value.indexOf("\n", b);
      const end = endAt === -1 ? value.length : endAt;
      const prefix = kind === "heading" ? "## " : "- ";
      const changed = value
        .slice(start, end)
        .split("\n")
        .map((l) => (l.startsWith(prefix) ? l.slice(prefix.length) : prefix + l))
        .join("\n");
      next = value.slice(0, start) + changed + value.slice(end);
      caret = start + changed.length;
    }
    if (next.length > maxLength) return;
    el.value = next;
    el.focus();
    el.setSelectionRange(caret, caret);
  };

  const btn =
    "flex h-8 items-center gap-1.5 rounded-full px-2.5 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground";
  return (
    <div className="grid gap-1.5">
      <div role="toolbar" aria-label="Formatting" className="flex flex-wrap gap-1">
        <button type="button" className={btn} onClick={() => apply("heading")}>
          <Heading className="size-3.5" aria-hidden /> Heading
        </button>
        <button type="button" className={btn} onClick={() => apply("bold")}>
          <Bold className="size-3.5" aria-hidden /> Bold
        </button>
        <button type="button" className={btn} onClick={() => apply("highlight")}>
          <Highlighter className="size-3.5" aria-hidden /> Highlight
        </button>
        <button type="button" className={btn} onClick={() => apply("list")}>
          <List className="size-3.5" aria-hidden /> List
        </button>
      </div>
      <textarea
        ref={ref}
        id={id}
        name={name}
        rows={rows}
        maxLength={maxLength}
        defaultValue={defaultValue}
        className={cn(
          "w-full rounded-xl border border-input bg-card px-3 py-2 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50",
          className,
        )}
      />
      <p className="text-xs text-muted-foreground">
        Select words and press Bold or Highlight; Heading and List work on whole lines.
      </p>
    </div>
  );
}
