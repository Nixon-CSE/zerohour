"use client";
/**
 * Background: an answer sheet's bubble grid in drop-out ink. Bubbles near the pointer fill in
 * as if pencilled, then fade back. Static when the viewer prefers reduced motion.
 *
 * Cheap by design, because it sits behind three landing sections: the empty grid is one cached path stroked once
 * per frame, only bubbles still holding ink are drawn one by one, and the animation sleeps whenever nothing is
 * fading or the canvas is off screen. On a phone (no hovering pointer) it draws once and never runs a loop.
 */
import { useEffect, useRef } from "react";

const R = 5.5; // bubble radius
const REACH = 120; // pointer influence radius

export function OmrField({ ink = "rgba(240,115,156,", fill = "rgba(147,169,255,", gap = 34, className = "" }: { ink?: string; fill?: string; gap?: number; className?: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current!;
    const ctx = c.getContext("2d")!;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0, cols = 0, rows = 0, onScreen = true;
    let heat = new Float32Array(0);
    let grid = new Path2D();
    const p = { x: -1e4, y: -1e4 };

    const resize = () => {
      const r = c.getBoundingClientRect();
      const d = Math.min(2, window.devicePixelRatio || 1);
      w = r.width; h = r.height;
      c.width = Math.round(w * d); c.height = Math.round(h * d);
      ctx.setTransform(d, 0, 0, d, 0, 0);
      cols = Math.ceil(w / gap) + 1; rows = Math.ceil(h / gap) + 1;
      heat = new Float32Array(cols * rows);
      grid = new Path2D();
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const x = i * gap + gap / 2, y = j * gap + gap / 2;
        grid.moveTo(x + R, y);
        grid.arc(x, y, R, 0, Math.PI * 2);
      }
      draw();
    };

    /** Draws one frame; returns true while any bubble is still changing (so the loop should keep going). */
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      ctx.lineWidth = 1;
      ctx.strokeStyle = `${ink}0.14)`;
      ctx.stroke(grid);
      if (still) return false;
      let changing = false;
      for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
        const k = j * cols + i;
        const x = i * gap + gap / 2, y = j * gap + gap / 2;
        const dx = x - p.x, dy = y - p.y;
        const near = dx * dx + dy * dy < REACH * REACH ? 1 - Math.sqrt(dx * dx + dy * dy) / REACH : 0;
        const before = heat[k];
        const v = (heat[k] = Math.max(before * 0.94, near));
        if (v < 0.02) { heat[k] = 0; if (before) changing = true; continue; }
        if (Math.abs(v - before) > 0.002) changing = true;
        ctx.beginPath();
        ctx.arc(x, y, R, 0, Math.PI * 2);
        ctx.strokeStyle = `${ink}${v * 0.5})`;
        ctx.stroke();
        ctx.fillStyle = `${fill}${v * 0.85})`;
        ctx.fill();
      }
      return changing;
    };

    const loop = () => {
      raf = 0;
      if (draw() && onScreen) raf = requestAnimationFrame(loop);
    };
    const kick = () => { if (!raf && onScreen && !still) raf = requestAnimationFrame(loop); };
    const move = (e: PointerEvent) => {
      if (e.pointerType === "touch") return; // a finger scrolling the page should not paint the sheet
      const r = c.getBoundingClientRect();
      p.x = e.clientX - r.left; p.y = e.clientY - r.top;
      kick();
    };
    const leave = () => { p.x = p.y = -1e4; kick(); };

    const ro = new ResizeObserver(resize);
    ro.observe(c);
    const io = new IntersectionObserver(([e]) => { onScreen = e.isIntersecting; if (onScreen) kick(); else p.x = p.y = -1e4; });
    io.observe(c);
    resize();
    const host = c.parentElement;
    if (!still) {
      host?.addEventListener("pointermove", move, { passive: true });
      host?.addEventListener("pointerleave", leave);
    }
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      host?.removeEventListener("pointermove", move);
      host?.removeEventListener("pointerleave", leave);
    };
  }, [ink, fill, gap]);
  return <canvas ref={ref} aria-hidden className={`pointer-events-none absolute inset-0 h-full w-full ${className}`} />;
}
