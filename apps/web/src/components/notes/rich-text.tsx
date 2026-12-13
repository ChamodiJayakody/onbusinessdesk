import type { ReactNode } from "react";

/**
 * Notes with a little formatting, written as plain text so they stay readable anywhere:
 *   # Heading        ## Smaller heading
 *   **bold**         ==highlight==
 *   - a list item
 * Everything else is shown as typed. Built as React elements (never as HTML), so nothing in a
 * note can run as code.
 */
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|==[^=]+==)/g;
  let last = 0;
  let m: RegExpExecArray | null;
  let i = 0;
  while ((m = re.exec(text))) {
    if (m.index > last) out.push(text.slice(last, m.index));
    const token = m[0];
    out.push(
      token.startsWith("**") ? (
        <strong key={`${key}-${i++}`} className="font-semibold">
          {token.slice(2, -2)}
        </strong>
      ) : (
        <mark
          key={`${key}-${i++}`}
          className="rounded-[4px] bg-[#fde68a] px-0.5 text-[#3f2d00] dark:bg-[#facc15]/30 dark:text-inherit"
        >
          {token.slice(2, -2)}
        </mark>
      ),
    );
    last = m.index + token.length;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export function RichText({ text, className }: { text: string; className?: string }) {
  const blocks: ReactNode[] = [];
  let list: string[] = [];
  const lines = text.replace(/\r\n/g, "\n").split("\n");
  const flushList = (k: number) => {
    if (list.length === 0) return;
    blocks.push(
      <ul key={`ul-${k}`} className="ml-5 list-disc space-y-0.5">
        {list.map((item, i) => (
          <li key={i}>{inline(item, `li-${k}-${i}`)}</li>
        ))}
      </ul>,
    );
    list = [];
  };
  lines.forEach((line, k) => {
    const t = line.trimEnd();
    if (/^\s*[-*]\s+/.test(t)) {
      list.push(t.replace(/^\s*[-*]\s+/, ""));
      return;
    }
    flushList(k);
    if (t.startsWith("## ")) {
      blocks.push(
        <h4 key={k} className="pt-1 text-sm font-semibold">
          {inline(t.slice(3), `h4-${k}`)}
        </h4>,
      );
    } else if (t.startsWith("# ")) {
      blocks.push(
        <h3 key={k} className="pt-1.5 text-base font-semibold">
          {inline(t.slice(2), `h3-${k}`)}
        </h3>,
      );
    } else if (t.trim() === "") {
      blocks.push(<div key={k} className="h-2" aria-hidden />);
    } else {
      blocks.push(<p key={k}>{inline(t, `p-${k}`)}</p>);
    }
  });
  flushList(lines.length);
  return <div className={className ?? "grid gap-1 text-sm leading-relaxed"}>{blocks}</div>;
}
