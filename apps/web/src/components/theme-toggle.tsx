"use client";

import { Moon, Sun } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { rememberTheme } from "@/lib/sidebar-style";

/**
 * The light/dark switch, floating in the top right corner above everything else on every page.
 * Switches at once in the browser, then remembers the choice (a cookie) so the server draws the
 * same theme on the next page.
 */
export function ThemeToggle({ theme }: { theme: "dark" | "light" }) {
  const router = useRouter();
  const [current, setCurrent] = useState(theme);
  const [seen, setSeen] = useState(theme);
  if (seen !== theme) {
    setSeen(theme);
    setCurrent(theme);
  }
  const dark = current === "dark";
  const flip = () => {
    const next = dark ? "light" : "dark";
    setCurrent(next);
    const shell = document.querySelector<HTMLElement>("[data-app-shell]");
    if (shell) {
      shell.dataset.theme = next;
      shell.classList.toggle("dark", next === "dark");
    }
    rememberTheme(next);
    router.refresh();
  };
  return (
    <button
      type="button"
      onClick={flip}
      aria-label={dark ? "Switch to light mode" : "Switch to dark mode"}
      title={dark ? "Light mode" : "Dark mode"}
      className="fixed top-3 right-3 z-[100] flex size-11 items-center justify-center rounded-full border border-frame-line bg-frame text-frame-strong shadow-[0_8px_22px_rgb(17_24_39/0.28)] transition hover:scale-105 active:scale-95 md:top-3 md:right-6 print:hidden"
    >
      {dark ? <Sun className="size-5" aria-hidden /> : <Moon className="size-5" aria-hidden />}
    </button>
  );
}
