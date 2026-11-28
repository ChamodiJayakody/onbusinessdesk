"use client";

import { useRef, useState } from "react";

/**
 * Shows a full-size page as a small picture: the page is drawn at `width` px and scaled to fit
 * whatever room it has. It is only a picture (nothing inside can be clicked or focused).
 */
export function ScaledPreview({
  width = 1180,
  children,
}: {
  width?: number;
  children: React.ReactNode;
}) {
  const [scale, setScale] = useState(0.3);
  const observer = useRef<ResizeObserver | null>(null);

  // a ref callback keeps this free of effects: it starts watching when the box appears
  const watch = (el: HTMLDivElement | null) => {
    observer.current?.disconnect();
    if (!el) return;
    setScale(el.clientWidth / width || 0.3);
    observer.current = new ResizeObserver(() => setScale(el.clientWidth / width || 0.3));
    observer.current.observe(el);
  };

  return (
    <div ref={watch} aria-hidden className="relative h-full w-full overflow-hidden">
      <div
        inert
        className="pointer-events-none origin-top-left select-none"
        style={{ width, transform: `scale(${scale})` }}
      >
        {children}
      </div>
    </div>
  );
}
