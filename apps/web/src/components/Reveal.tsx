"use client";
/**
 * Scroll reveal: blocks rise and fade into place as they enter the viewport, siblings one after another.
 *
 * Progressive by design. Without JavaScript nothing is hidden. Anything already on screen when the page mounts is
 * left alone (no flash), each block animates once, and a viewer who prefers reduced motion gets no animation.
 * It only toggles two classes; the motion itself is a compositor-only opacity/transform transition in globals.css.
 */
import { useEffect } from "react";

export function useReveal(selector: string) {
  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches || !("IntersectionObserver" in window)) return;
    const fold = window.innerHeight * 0.9;
    const els = [...document.querySelectorAll<HTMLElement>(selector)].filter((el) => el.getBoundingClientRect().top > fold);
    const order = new Map<Element | null, number>();
    for (const el of els) {
      const n = order.get(el.parentElement) ?? 0;
      order.set(el.parentElement, n + 1);
      el.style.setProperty("--rv-i", String(Math.min(n, 5)));
      el.classList.add("rv");
    }
    const io = new IntersectionObserver(
      (entries) => entries.forEach((e) => {
        if (!e.isIntersecting) return;
        e.target.classList.add("rv-in");
        io.unobserve(e.target);
      }),
      { rootMargin: "0px 0px -6% 0px", threshold: 0.06 },
    );
    els.forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      els.forEach((el) => el.classList.remove("rv", "rv-in"));
    };
  }, [selector]);
}
