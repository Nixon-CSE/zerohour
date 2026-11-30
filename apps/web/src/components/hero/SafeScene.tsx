"use client";
/**
 * The 3D hourglass, made safe. Without WebGL (blocked, hardware acceleration off, some VMs and phones) three.js
 * throws while mounting, and an unhandled error there took the whole landing page down. So: check for WebGL before
 * loading the scene, catch anything the scene throws later, and show a static hourglass in both cases.
 */
import dynamic from "next/dynamic";
import { Component, useEffect, useState, type ReactNode, type RefObject } from "react";

const Scene = dynamic(() => import("./HourglassScene"), { ssr: false, loading: () => <div className="scene-wait" aria-hidden /> });

function hasWebGL(): boolean {
  try {
    const c = document.createElement("canvas");
    return !!(c.getContext("webgl2") || c.getContext("webgl"));
  } catch {
    return false;
  }
}

class Boundary extends Component<{ fallback: ReactNode; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(e: unknown) {
    console.warn("3D hourglass disabled:", e instanceof Error ? e.message : e);
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** A still hourglass: the top bulb empties as the round runs out. */
export function StaticHourglass({ progress = 0 }: { progress?: number }) {
  const p = Math.min(1, Math.max(0, progress));
  return (
    <svg viewBox="0 0 120 200" className="scene-static" role="img" aria-label="Hourglass">
      <path d="M20 10h80M20 190h80" stroke="currentColor" strokeWidth="6" strokeLinecap="round" />
      <path d="M28 16c0 46 26 62 26 84s-26 38-26 84h64c0-46-26-62-26-84s26-38 26-84z" fill="none" stroke="currentColor" strokeWidth="3" opacity="0.7" />
      <clipPath id="zh-top"><path d="M28 16c0 46 26 62 26 84h12c0-22 26-38 26-84z" /></clipPath>
      <clipPath id="zh-bottom"><path d="M54 100c0 22-26 38-26 84h64c0-46-26-62-26-84z" /></clipPath>
      <rect x="20" y={16 + 84 * p} width="80" height={84 * (1 - p)} fill="#c92d62" opacity="0.85" clipPath="url(#zh-top)" />
      <rect x="20" y={184 - 84 * p} width="80" height={84 * p} fill="#c92d62" opacity="0.85" clipPath="url(#zh-bottom)" />
    </svg>
  );
}

export function SafeScene({ progress, released, still }: { progress: RefObject<number>; released: boolean[]; still: boolean }) {
  const [gl, setGl] = useState<boolean | null>(null);
  useEffect(() => setGl(hasWebGL()), []);
  const fallback = <StaticHourglass progress={progress.current ?? 0} />;
  if (gl === null) return <div className="scene-wait" aria-hidden />;
  if (!gl) return fallback;
  return (
    <Boundary fallback={fallback}>
      <Scene progress={progress} released={released} still={still} />
    </Boundary>
  );
}
