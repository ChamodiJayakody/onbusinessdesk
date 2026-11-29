"use client";

import { LOGO_MAX_BYTES, LOGO_SIZE } from "@obd/domain";
import { ImageUp, Trash2 } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

/** The square the person sees and drags the picture inside (CSS pixels). */
const VIEW = 240;
const MAX_FILE_BYTES = 6 * 1024 * 1024;

type Loaded = { img: HTMLImageElement; w: number; h: number };

/**
 * Picks a picture and crops it to the logo size. The business logo is always exactly
 * LOGO_SIZE × LOGO_SIZE: if the picture isn't square or is the wrong size, the person drags and zooms
 * it inside a square, and we draw that square into a LOGO_SIZE canvas. The server checks the size again.
 */
export function LogoCropper({
  value,
  onChange,
}: {
  /** The finished logo (a PNG data URL), or "" for none. */
  value: string;
  onChange: (logoPng: string) => void;
}) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 }); // picture centre, from the square's centre
  const [error, setError] = useState<string | null>(null);
  const drag = useRef<{ px: number; py: number; ox: number; oy: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);

  const base = loaded ? VIEW / Math.min(loaded.w, loaded.h) : 1; // "cover" scale
  const scale = base * zoom;

  /** Keeps the picture covering the whole square (no empty edges). */
  const clamp = useCallback(
    (o: { x: number; y: number }, z: number) => {
      if (!loaded) return o;
      const s = base * z;
      const maxX = Math.max(0, (loaded.w * s - VIEW) / 2);
      const maxY = Math.max(0, (loaded.h * s - VIEW) / 2);
      return { x: Math.min(maxX, Math.max(-maxX, o.x)), y: Math.min(maxY, Math.max(-maxY, o.y)) };
    },
    [loaded, base],
  );

  /** Draws the square into a LOGO_SIZE canvas and hands the PNG up. Called whenever the crop changes. */
  function emit(l: Loaded, z: number, o: { x: number; y: number }) {
    const canvas = document.createElement("canvas");
    canvas.width = LOGO_SIZE;
    canvas.height = LOGO_SIZE;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const k = LOGO_SIZE / VIEW;
    const s = (VIEW / Math.min(l.w, l.h)) * z;
    ctx.imageSmoothingQuality = "high";
    const dw = l.w * s * k;
    const dh = l.h * s * k;
    ctx.drawImage(l.img, (LOGO_SIZE - dw) / 2 + o.x * k, (LOGO_SIZE - dh) / 2 + o.y * k, dw, dh);
    const url = canvas.toDataURL("image/png");
    // a data URL is about 4/3 of the file size
    if ((url.length * 3) / 4 > LOGO_MAX_BYTES) {
      setError("This picture is too detailed for a logo. Try a simpler one, like a flat logo.");
      onChange("");
    } else {
      setError(null);
      onChange(url);
    }
  }

  function pick(file: File | undefined) {
    setError(null);
    if (!file) return;
    if (!/^image\/(png|jpeg|webp)$/.test(file.type)) {
      setError("Please choose a PNG, JPG or WebP picture.");
      return;
    }
    if (file.size > MAX_FILE_BYTES) {
      setError("That picture is larger than 6 MB.");
      return;
    }
    // Read the file as a data URL: unlike a temporary blob URL it stays valid for the preview.
    const reader = new FileReader();
    reader.onerror = () => setError("We couldn't read that picture.");
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        setZoom(1);
        setOffset({ x: 0, y: 0 });
        const l = { img, w: img.naturalWidth, h: img.naturalHeight };
        setLoaded(l);
        emit(l, 1, { x: 0, y: 0 });
      };
      img.onerror = () => setError("We couldn't read that picture.");
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  }

  function remove() {
    setLoaded(null);
    setError(null);
    onChange("");
    if (fileInput.current) fileInput.current.value = "";
  }

  const small = loaded ? Math.min(loaded.w, loaded.h) < LOGO_SIZE : false;

  return (
    <div className="grid gap-4">
      <input
        ref={fileInput}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="sr-only"
        id="logo-file"
        onChange={(e) => pick(e.target.files?.[0])}
      />

      {!loaded ? (
        <label
          htmlFor="logo-file"
          className="flex cursor-pointer flex-col items-center gap-2 rounded-lg border-2 border-dashed border-[#aeb8f7] bg-card px-4 py-9 text-center transition-colors hover:border-primary focus-within:border-primary"
        >
          <span className="flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
            <ImageUp className="size-6" aria-hidden />
          </span>
          <span className="font-bold">Choose a picture</span>
          <span className="text-sm text-muted-foreground">
            PNG, JPG or WebP. We&apos;ll crop it to {LOGO_SIZE} × {LOGO_SIZE} pixels.
          </span>
        </label>
      ) : (
        <div className="grid gap-4 sm:grid-cols-[auto_1fr] sm:items-start">
          <div
            role="img"
            aria-label="Drag the picture to choose which part is used as your logo"
            className="relative touch-none overflow-hidden rounded-lg border-2 border-primary bg-[repeating-conic-gradient(#e9ecf5_0%_25%,#fff_0%_50%)] bg-[length:16px_16px] select-none"
            style={{ width: VIEW, height: VIEW, cursor: "grab" }}
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId);
              drag.current = { px: e.clientX, py: e.clientY, ox: offset.x, oy: offset.y };
            }}
            onPointerMove={(e) => {
              const d = drag.current;
              if (!d) return;
              setOffset(clamp({ x: d.ox + e.clientX - d.px, y: d.oy + e.clientY - d.py }, zoom));
            }}
            onPointerUp={() => (drag.current = null)}
            onPointerCancel={() => (drag.current = null)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- a local, unsaved picture being cropped */}
            <img
              src={loaded.img.src}
              alt=""
              draggable={false}
              className="pointer-events-none absolute max-w-none"
              style={{
                width: loaded.w * scale,
                height: loaded.h * scale,
                left: VIEW / 2 - (loaded.w * scale) / 2 + offset.x,
                top: VIEW / 2 - (loaded.h * scale) / 2 + offset.y,
              }}
            />
          </div>
          <div className="grid gap-3">
            <div className="grid gap-1.5">
              <label htmlFor="logo-zoom" className="text-sm font-medium">
                Zoom
              </label>
              <input
                id="logo-zoom"
                type="range"
                min={1}
                max={4}
                step={0.01}
                value={zoom}
                onChange={(e) => {
                  const z = Number(e.target.value);
                  const o = clamp(offset, z);
                  setZoom(z);
                  setOffset(o);
                  emit(loaded, z, o);
                }}
                className="w-full accent-primary"
              />
              <p className="text-xs text-muted-foreground">
                Drag the picture to move it. Result: {LOGO_SIZE} × {LOGO_SIZE} px.
              </p>
            </div>
            {small && (
              <p className="text-xs text-muted-foreground">
                This picture is smaller than {LOGO_SIZE} px, so the logo may look a little soft.
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <Button type="button" variant="outline" size="sm" asChild>
                <label htmlFor="logo-file" className="cursor-pointer">
                  Change picture
                </label>
              </Button>
              <Button type="button" variant="outline" size="sm" onClick={remove}>
                <Trash2 className="size-4" aria-hidden /> Remove
              </Button>
            </div>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      {!loaded && value && <p className="text-xs text-muted-foreground">Logo ready.</p>}
    </div>
  );
}
