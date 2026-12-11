"use client";

import { useEffect, useRef } from "react";

/**
 * The grid every page outside a business shares: 44px, its lines through (22, 22) of the window.
 * The cards draw their own grid lines on the same lines (see GRID in app/page.tsx), so the two
 * patterns line up.
 */
export const GRID_SIZE = 44;

/**
 * White grid lines, 1.5px, laid over the colour shapes. On the white page they can't be seen;
 * they only show where a shape is passing underneath.
 */
const LINES =
  "linear-gradient(to right, #fff 1.5px, transparent 1.5px), linear-gradient(to bottom, #fff 1.5px, transparent 1.5px)";

/** Soft round shapes in the colours of "one desk": amber, orange, rose. */
const SHAPES = [
  { color: "251 191 36", size: "46vmax", left: "-8%", top: "-12%", path: "obd-drift-a", time: 38 },
  { color: "251 146 60", size: "40vmax", left: "58%", top: "8%", path: "obd-drift-b", time: 44 },
  { color: "244 63 94", size: "38vmax", left: "22%", top: "52%", path: "obd-drift-c", time: 50 },
  { color: "251 146 60", size: "30vmax", left: "72%", top: "64%", path: "obd-drift-a", time: 56 },
  { color: "251 191 36", size: "26vmax", left: "-6%", top: "70%", path: "obd-drift-b", time: 47 },
] as const;

/**
 * The background of the pages outside a business, three layers from the bottom up: the white
 * page; soft amber, orange and rose shapes drifting slowly; white 44px grid lines, seen only where
 * a shape passes under them. Fixed
 * behind the page's cards, so it stays put while the page scrolls. Each visit
 * starts the shapes at a different point of their paths, so the page never looks the same twice.
 */
export function PlusGridBackground() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    // start each shape somewhere random along its path
    el.querySelectorAll<HTMLElement>("[data-shape]").forEach((s) => {
      s.style.animationDelay = `-${Math.round(Math.random() * 40)}s`;
    });
  }, []);

  return (
    <div ref={ref} aria-hidden className="pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      {SHAPES.map((s, i) => (
        <div
          key={i}
          data-shape
          className="absolute rounded-full motion-reduce:!animate-none"
          style={{
            width: s.size,
            height: s.size,
            left: s.left,
            top: s.top,
            background: `radial-gradient(circle at 50% 50%, rgb(${s.color} / 0.42) 0%, rgb(${s.color} / 0.18) 42%, transparent 70%)`,
            animation: `${s.path} ${s.time}s ease-in-out infinite alternate`,
          }}
        />
      ))}
      <div
        className="absolute inset-0"
        style={{
          backgroundImage: LINES,
          backgroundSize: `${GRID_SIZE}px ${GRID_SIZE}px`,
          backgroundPosition: "22px 22px",
        }}
      />
    </div>
  );
}
