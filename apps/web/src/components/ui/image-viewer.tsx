"use client";

import * as React from "react";
import * as DialogPrimitive from "@radix-ui/react-dialog";
import { IconChevronLeft, IconChevronRight, IconX } from "@tabler/icons-react";
import { cn } from "@/lib/utils";
import { ALT_BADGE } from "@ostracon/shared/uploads";

/**
 * Images open full screen (F.23): pinch or wheel to zoom, double-click or
 * double-tap to zoom in or out, drag to move a zoomed image, swipe down
 * (at normal size) or Escape to close. Alt text, when there is one, is read
 * out, and sits under the image in the viewer. `ViewableImage` is the
 * thumbnail: a button around the image, with a small "ALT" badge when it
 * has alt text.
 *
 * A set of images (profile photos, F.25): pass `count`, `index` and
 * `onNavigate`; swipe sideways at normal size, use the arrow keys or the
 * side buttons to move through them, with "Photo 2 of 5" at the top.
 * `actions` sit in the top bar (Report photo).
 */

const MAX_SCALE = 4;

type View = { scale: number; x: number; y: number };

export function ImageViewer({
  src,
  alt,
  open,
  onOpenChange,
  count = 1,
  index = 0,
  onNavigate,
  counterLabel,
  actions,
}: {
  src: string;
  alt?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** How many images in the set (1: a single image). */
  count?: number;
  index?: number;
  onNavigate?: (index: number) => void;
  /** "Photo 2 of 5". */
  counterLabel?: string;
  actions?: React.ReactNode;
}) {
  const [view, setView] = React.useState<View>({ scale: 1, x: 0, y: 0 });
  const [dragY, setDragY] = React.useState(0);
  const [dragX, setDragX] = React.useState(0);
  const axis = React.useRef<"x" | "y" | null>(null);
  const many = count > 1 && !!onNavigate;
  const go = React.useCallback(
    (step: -1 | 1) => {
      if (!many) return;
      const next = index + step;
      if (next < 0 || next >= count) return;
      setView({ scale: 1, x: 0, y: 0 });
      onNavigate?.(next);
    },
    [many, index, count, onNavigate],
  );
  const [touching, setTouching] = React.useState(false);
  const pointers = React.useRef(new Map<number, { x: number; y: number }>());
  const gesture = React.useRef<{ dist: number; scale: number; x: number; y: number; px: number; py: number } | null>(null);
  const lastTap = React.useRef(0);

  const reset = () => {
    setView({ scale: 1, x: 0, y: 0 });
    setDragY(0);
    setDragX(0);
  };
  const clamp = (scale: number) => Math.min(MAX_SCALE, Math.max(1, scale));

  const start = (pts: { x: number; y: number }[]) => {
    const [a, b] = pts;
    gesture.current = {
      dist: b ? Math.hypot(a.x - b.x, a.y - b.y) : 0,
      scale: view.scale,
      x: view.x,
      y: view.y,
      px: b ? (a.x + b.x) / 2 : a.x,
      py: b ? (a.y + b.y) / 2 : a.y,
    };
  };

  const onPointerDown = (e: React.PointerEvent) => {
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    setTouching(true);
    start([...pointers.current.values()]);
    if (pointers.current.size === 1) {
      const now = Date.now();
      if (now - lastTap.current < 300) {
        setView((v) => (v.scale > 1 ? { scale: 1, x: 0, y: 0 } : { scale: 2, x: 0, y: 0 }));
        lastTap.current = 0;
      } else lastTap.current = now;
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const pts = [...pointers.current.values()];
    const g = gesture.current;
    if (pts.length >= 2) {
      const [a, b] = pts;
      const dist = Math.hypot(a.x - b.x, a.y - b.y);
      const scale = clamp(g.dist ? (g.scale * dist) / g.dist : g.scale);
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      setView({ scale, x: g.x + (mx - g.px), y: g.y + (my - g.py) });
    } else if (view.scale > 1) {
      setView((v) => ({ ...v, x: g.x + (pts[0].x - g.px), y: g.y + (pts[0].y - g.py) }));
    } else {
      const dx = pts[0].x - g.px;
      const dy = pts[0].y - g.py;
      // The first clear direction wins: sideways moves through a set, down closes.
      if (!axis.current && Math.hypot(dx, dy) > 8) axis.current = many && Math.abs(dx) > Math.abs(dy) ? "x" : "y";
      if (axis.current === "x") setDragX(dx);
      else if (axis.current === "y") setDragY(Math.max(0, dy));
    }
  };

  const onPointerUp = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size === 0) {
      setTouching(false);
      if (view.scale <= 1 && dragY > 120) {
        onOpenChange(false);
        return;
      }
      if (view.scale <= 1 && Math.abs(dragX) > 70) go(dragX < 0 ? 1 : -1);
      axis.current = null;
      setDragX(0);
      setDragY(0);
      if (view.scale <= 1) setView({ scale: 1, x: 0, y: 0 });
      gesture.current = null;
    } else start([...pointers.current.values()]);
  };

  const onWheel = (e: React.WheelEvent) => {
    const scale = clamp(view.scale * (e.deltaY < 0 ? 1.15 : 1 / 1.15));
    setView(scale === 1 ? { scale: 1, x: 0, y: 0 } : { ...view, scale });
  };

  return (
    <DialogPrimitive.Root
      open={open}
      onOpenChange={(o) => {
        if (!o) reset();
        onOpenChange(o);
      }}
    >
      <DialogPrimitive.Portal>
        <DialogPrimitive.Overlay
          className="fixed inset-0 z-[60] bg-black data-[state=open]:animate-fade-in data-[state=closed]:animate-fade-out"
          style={{ opacity: 1 - Math.min(dragY / 400, 0.6) }}
        />
        <DialogPrimitive.Content
          aria-describedby={undefined}
          className="fixed inset-0 z-[60] flex flex-col text-white focus:outline-none"
          onKeyDown={(e) => {
            if (e.key === "ArrowRight") go(1);
            else if (e.key === "ArrowLeft") go(-1);
          }}
        >
          <DialogPrimitive.Title className="sr-only">
            {counterLabel ? `${counterLabel}${alt ? `: ${alt}` : ""}` : alt ? `Image: ${alt}` : "Image"}
          </DialogPrimitive.Title>
          <div className="flex items-center justify-end gap-2 p-3 pt-[max(0.75rem,env(safe-area-inset-top))]">
            {counterLabel && (
              <p aria-hidden="true" className="mr-auto pl-2 text-ui text-white/80">
                {counterLabel}
              </p>
            )}
            {actions}
            <DialogPrimitive.Close
              aria-label="Close"
              className="grid size-11 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20"
            >
              <IconX size={22} aria-hidden="true" />
            </DialogPrimitive.Close>
          </div>
          <div
            className="relative min-h-0 flex-1 touch-none select-none overflow-hidden"
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={src}
              alt={alt ?? ""}
              draggable={false}
              className="absolute inset-0 m-auto max-h-full max-w-full object-contain"
              style={{
                transform: `translate(${view.x + dragX}px, ${view.y + dragY}px) scale(${view.scale})`,
                transition: touching ? "none" : "transform 160ms ease-out",
              }}
            />
            {many && index > 0 && (
              <button
                type="button"
                aria-label="Previous photo"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => go(-1)}
                className="absolute left-3 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 md:grid"
              >
                <IconChevronLeft size={22} aria-hidden="true" />
              </button>
            )}
            {many && index < count - 1 && (
              <button
                type="button"
                aria-label="Next photo"
                onPointerDown={(e) => e.stopPropagation()}
                onClick={() => go(1)}
                className="absolute right-3 top-1/2 hidden size-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 md:grid"
              >
                <IconChevronRight size={22} aria-hidden="true" />
              </button>
            )}
          </div>
          {alt && (
            <p className="max-h-[30vh] overflow-y-auto px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-3 text-ui text-white/90">
              {alt}
            </p>
          )}
        </DialogPrimitive.Content>
      </DialogPrimitive.Portal>
    </DialogPrimitive.Root>
  );
}

/** A thumbnail that opens the viewer; "ALT" badge when it has alt text. */
export function ViewableImage({
  src,
  alt,
  label = "Open image",
  className,
  children,
}: {
  src: string;
  /** What the image shows (read out; the badge shows when set). */
  alt?: string | null;
  label?: string;
  className?: string;
  /** The thumbnail itself (an <img> or next/image). */
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          setOpen(true);
        }}
        aria-label={alt ? `${label}: ${alt}` : label}
        className={cn("relative block cursor-zoom-in", className)}
      >
        {children}
        {alt && (
          <span
            aria-hidden="true"
            className="absolute bottom-1.5 left-1.5 rounded-[5px] bg-black/70 px-1.5 py-0.5 text-[10px] font-semibold tracking-wide text-white"
          >
            {ALT_BADGE}
          </span>
        )}
      </button>
      <ImageViewer src={src} alt={alt} open={open} onOpenChange={setOpen} />
    </>
  );
}
