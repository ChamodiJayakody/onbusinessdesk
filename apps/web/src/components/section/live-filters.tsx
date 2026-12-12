"use client";

import { Search } from "lucide-react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { cn } from "@/lib/utils";

/** Changes one value in the address and lets the server page re-render the list. */
function useSetParam() {
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [pending, start] = useTransition();
  const set = (key: string, value: string) => {
    const q = new URLSearchParams(params.toString());
    if (value) q.set(key, value);
    else q.delete(key);
    q.delete("error");
    q.delete("message");
    const s = q.toString();
    start(() => router.replace(s ? `${pathname}?${s}` : pathname, { scroll: false }));
  };
  return { set, pending, params };
}

/**
 * The search box: the list filters while you type (a short pause, so it doesn't reload on every
 * key). Still a GET form underneath, so Enter works without JavaScript.
 */
export function LiveSearch({ placeholder, name = "q" }: { placeholder: string; name?: string }) {
  const { set, pending, params } = useSetParam();
  const [value, setValue] = useState(params.get(name) ?? "");
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  const last = useRef(value);

  useEffect(() => () => clearTimeout(timer.current), []);

  return (
    <form
      role="search"
      className="relative min-w-[200px] flex-1 sm:max-w-xs"
      onSubmit={(e) => {
        e.preventDefault();
        clearTimeout(timer.current);
        last.current = value.trim();
        set(name, value.trim());
      }}
    >
      {[...params.entries()]
        .filter(([k]) => k !== name && k !== "error")
        .map(([k, v]) => (
          <input key={k} type="hidden" name={k} value={v} />
        ))}
      <Search
        className={cn(
          "pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground",
          pending && "animate-pulse",
        )}
        aria-hidden
      />
      <input
        type="search"
        name={name}
        value={value}
        onChange={(e) => {
          const v = e.target.value;
          setValue(v);
          clearTimeout(timer.current);
          timer.current = setTimeout(() => {
            if (v.trim() === last.current) return;
            last.current = v.trim();
            set(name, v.trim());
          }, 250);
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className="h-9 w-full rounded-full border border-input bg-card pr-3 pl-9 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
      />
    </form>
  );
}

/** A filter dropdown that applies as soon as it changes (no Filter button). */
export function LiveSelect({
  name,
  label,
  options,
  anyLabel,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  /** The first choice, meaning "no filter". */
  anyLabel: string;
}) {
  const { set, params } = useSetParam();
  return (
    <select
      name={name}
      value={params.get(name) ?? ""}
      onChange={(e) => set(name, e.target.value)}
      aria-label={label}
      className="h-9 w-auto rounded-full border border-input bg-card px-3 pr-8 text-sm outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50"
    >
      <option value="">{anyLabel}</option>
      {options.map((o) => (
        <option key={o.value} value={o.value}>
          {o.label}
        </option>
      ))}
    </select>
  );
}
