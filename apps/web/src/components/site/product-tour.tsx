"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { ScaledPreview } from "./scaled-preview";
import { SCENE_HEIGHT, SCENE_WIDTH } from "./tour-scenes";

export type TourScene = { id: string; label: string; url: string; node: React.ReactNode };

const SECONDS_PER_SCENE = 7;

/**
 * A browser window that plays short scenes of the app (a cursor clicks, things appear). It moves to
 * the next scene by itself; the buttons below let a visitor pick one, which stops the auto-play.
 * People who ask their device for less motion get still pictures.
 */
export function ProductTour({ scenes }: { scenes: TourScene[] }) {
  const [index, setIndex] = useState(0);
  const [auto, setAuto] = useState(true);

  useEffect(() => {
    if (!auto) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = setInterval(
      () => setIndex((i) => (i + 1) % scenes.length),
      SECONDS_PER_SCENE * 1000,
    );
    return () => clearInterval(timer);
  }, [auto, scenes.length]);

  const scene = scenes[index]!;

  return (
    <div className="grid gap-3">
      <div className="overflow-hidden rounded-lg border bg-card shadow-[0_12px_40px_rgb(18_23_51/0.14)]">
        <div className="flex items-center gap-3 border-b bg-muted px-3 py-2">
          <span className="flex gap-1.5" aria-hidden>
            <i className="size-2.5 rounded-full bg-[#ff6159]" />
            <i className="size-2.5 rounded-full bg-[#ffbd2e]" />
            <i className="size-2.5 rounded-full bg-[#28c940]" />
          </span>
          <span className="mx-auto w-full max-w-[360px] truncate rounded-md bg-card px-3 py-1 text-center text-xs text-muted-foreground">
            {scene.url}
          </span>
          <span className="w-10" aria-hidden />
        </div>
        <div style={{ aspectRatio: `${SCENE_WIDTH} / ${SCENE_HEIGHT}` }} className="bg-frame">
          {/* key restarts the scene's animation each time it is shown */}
          <ScaledPreview key={scene.id} width={SCENE_WIDTH}>
            {scene.node}
          </ScaledPreview>
        </div>
      </div>
      <div className="flex flex-wrap justify-center gap-2" role="group" aria-label="Product tour">
        {scenes.map((s, i) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={i === index}
            onClick={() => {
              setAuto(false);
              setIndex(i);
            }}
            className={cn(
              "rounded-md border px-3.5 py-1.5 text-sm font-semibold transition-colors",
              i === index
                ? "border-primary bg-primary text-primary-foreground"
                : "bg-card text-muted-foreground hover:text-foreground",
            )}
          >
            {s.label}
          </button>
        ))}
      </div>
    </div>
  );
}
