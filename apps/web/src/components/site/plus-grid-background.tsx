"use client";

import { useEffect, useRef } from "react";

/**
 * The grid every page outside a business shares: 44px, its lines through (22, 22) of the window.
 * The "+" marks sit on the crossings, and the cards draw their grid lines on the same crossings
 * (see GRID_LINES), so the two patterns line up.
 */
export const GRID_SIZE = 44;

/** One "+" mark on the crossing of a 44px tile (its middle), in a colour and opacity. */
const plus = (opacity: number, width = 1.1) =>
  `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='44' height='44'%3E%3Cpath d='M22.5 19v7M19 22.5h7' stroke='%2317181c' stroke-opacity='${opacity}' stroke-width='${width}' stroke-linecap='round'/%3E%3C/svg%3E")`;

/** The brand colours of "one desk": amber, orange, rose. */
const BRAND = "linear-gradient(135deg, #fbbf24 0%, #fb923c 50%, #f43f5e 100%)";

/** A fine paper grain. */
const GRAIN = `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='160' height='160'%3E%3Cfilter id='g'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/%3E%3CfeColorMatrix values='0 0 0 0 0.09 0 0 0 0 0.09 0 0 0 0 0.11 0 0 0 0.07 0'/%3E%3C/filter%3E%3Crect width='160' height='160' filter='url(%23g)'/%3E%3C/svg%3E")`;

const SPOT =
  "radial-gradient(130px circle at var(--mx) var(--my), #000 0%, #000 35%, transparent 100%)";

/**
 * The background of the pages outside a business: faint "+" marks on a 44px grid with a fine
 * grain, and the marks near the pointer light up in the amber-to-rose of "one desk" as it moves.
 * Sits behind the page's cards (fixed, so it stays put while the page scrolls). Our own take on
 * the Framer "Dots" look.
 */
export function PlusGridBackground() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return;
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        el.style.setProperty("--mx", `${e.clientX}px`);
        el.style.setProperty("--my", `${e.clientY}px`);
        el.style.setProperty("--spot", "1");
      });
    };
    const leave = () => el.style.setProperty("--spot", "0");
    window.addEventListener("pointermove", move, { passive: true });
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, []);

  return (
    <div
      ref={ref}
      aria-hidden
      className="pointer-events-none fixed inset-0 -z-10"
      style={{ "--mx": "-500px", "--my": "-500px", "--spot": "0" } as React.CSSProperties}
    >
      <div
        className="absolute inset-0"
        style={{ backgroundImage: plus(0.16), backgroundSize: "44px 44px" }}
      />
      <div
        className="absolute inset-0 transition-opacity duration-300 motion-reduce:transition-none"
        style={{
          // the brand gradient, centred on the pointer, shown only through the "+" marks near it
          backgroundImage: BRAND,
          backgroundSize: "220px 220px",
          backgroundRepeat: "no-repeat",
          backgroundPosition: "calc(var(--mx) - 110px) calc(var(--my) - 110px)",
          opacity: "var(--spot)",
          maskImage: `${plus(1, 1.6)}, ${SPOT}`,
          maskSize: "44px 44px, 100% 100%",
          maskComposite: "intersect",
          WebkitMaskImage: `${plus(1, 1.6)}, ${SPOT}`,
          WebkitMaskSize: "44px 44px, 100% 100%",
          WebkitMaskComposite: "source-in",
        }}
      />
      <div className="absolute inset-0" style={{ backgroundImage: GRAIN }} />
    </div>
  );
}
