"use client";

import { useEffect } from "react";

/**
 * Brings the cards of a page in as they scroll into view: each `[data-reveal]` element starts a
 * little lower and faded, then rises into place. Cards that come in together follow one another.
 * Nothing is hidden until this has run (the `reveal-ready` class), so the page still shows
 * without JavaScript, and people who ask for less motion see the cards straight away.
 */
export function ScrollReveal() {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const root = document.documentElement;
    const items = Array.from(document.querySelectorAll<HTMLElement>("[data-reveal]"));
    if (!items.length || !("IntersectionObserver" in window)) return;
    // what is already on screen stays put; only what is below the fold waits to come in
    const fold = window.innerHeight;
    for (const el of items) {
      if (el.getBoundingClientRect().top < fold * 0.92) el.classList.add("is-in");
    }
    root.classList.add("reveal-ready");
    const io = new IntersectionObserver(
      (entries) => {
        const coming = entries.filter((e) => e.isIntersecting);
        coming.forEach((e, i) => {
          const el = e.target as HTMLElement;
          el.style.transitionDelay = `${Math.min(i, 4) * 90}ms`;
          el.classList.add("is-in");
          io.unobserve(el);
        });
      },
      { rootMargin: "0px 0px -8% 0px", threshold: 0.08 },
    );
    for (const el of items) if (!el.classList.contains("is-in")) io.observe(el);
    return () => {
      io.disconnect();
      root.classList.remove("reveal-ready");
    };
  }, []);
  return null;
}
