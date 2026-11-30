"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { addrUrl, chainHead, short, txUrl } from "@/lib/chain";

/**
 * Load once on mount; `deps` reloads. A failed load is retried twice (after 2 s, then 4 s) before the error is
 * shown, because the testnet RPC occasionally rejects one request; `retry()` loads again on demand.
 */
export function useAsync<T>(fn: () => Promise<T>, deps: unknown[] = [], retries = 2) {
  const [s, set] = useState<{ data?: T; error?: string; loading: boolean }>({ loading: true });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let live = true;
    set((p) => ({ ...p, loading: true, error: undefined }));
    (async () => {
      for (let i = 0; ; i++) {
        try {
          const data = await fn();
          if (live) set({ data, loading: false });
          return;
        } catch (e: any) {
          if (!live) return;
          if (i >= retries) return set({ error: String(e?.shortMessage ?? e?.message ?? e), loading: false });
          await new Promise((r) => setTimeout(r, 2000 * (i + 1)));
          if (!live) return;
        }
      }
    })();
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, attempt]);
  return { ...s, retry: () => setAttempt((a) => a + 1) };
}

/** An error line with a Retry button, for chain reads that failed after the automatic retries. */
export function LoadError({ what, error, retry }: { what: string; error: string; retry: () => void }) {
  return (
    <p className="err" role="alert">
      Could not read {what} from QoreChain testnet ({error}). The testnet RPC may be busy.{" "}
      <button type="button" className="underline font-semibold" onClick={retry}>Retry</button>
    </p>
  );
}

/** False during the static prerender and the first client render, so time-based text never mismatches. */
export function useMounted() {
  const [m, setM] = useState(false);
  useEffect(() => setM(true), []);
  return m;
}

/* -------- chain clock: unlocks are judged by block time, so the page shows block time -------- */
type Clock = { block: bigint; chainTime: number; offset: number; seenAt: number } | null;
let clock: Clock = null;
let failures = 0; // consecutive failed polls
let snap: { clock: Clock; failures: number } = { clock, failures }; // replaced on every poll so subscribers re-render
const subs = new Set<() => void>();
let timer: ReturnType<typeof setInterval> | null = null;
async function poll() {
  try {
    const h = await chainHead();
    clock = { block: h.number, chainTime: h.time, offset: h.time - Date.now() / 1000, seenAt: Date.now() };
    failures = 0;
  } catch {
    failures++; // keep the last head; the header says the RPC is unreachable
  }
  snap = { clock, failures };
  subs.forEach((f) => f());
}
function subscribe(f: () => void) {
  subs.add(f);
  if (!timer) { poll(); timer = setInterval(poll, 4000); }
  return () => { subs.delete(f); if (!subs.size && timer) { clearInterval(timer); timer = null; } };
}
const useChain = () => useSyncExternalStore(subscribe, () => snap, () => snap);
export const useHead = () => useChain().clock;

/** Seconds on the chain's clock, ticking locally between polls. */
export function useChainNow() {
  const head = useHead();
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 250); return () => clearInterval(t); }, []);
  return head ? now / 1000 + head.offset : now / 1000;
}

/** The live chain head. `compact` (the desktop header) keeps it short enough to sit on one row with the nav. */
export function HeadTick({ compact = false }: { compact?: boolean }) {
  const { clock: head, failures } = useChain();
  const stale = !head || Date.now() - head.seenAt > 15000;
  const down = failures >= 2 && stale;
  const full = down ? `QoreChain testnet RPC unreachable${head ? ` since block ${head.block.toLocaleString()}` : ""}, retrying` : head ? `QoreChain testnet block ${head.block.toLocaleString()}` : "connecting to QoreChain testnet";
  return (
    <span className="head-tick" aria-live="off" title={compact ? full : undefined}>
      <span className={`dot ${stale ? "stale" : ""}`} aria-hidden />
      {compact ? (
        <>
          <span className="sr-only">{full}</span>
          <span aria-hidden>{down ? <span className="err">RPC down, retrying</span> : head ? <>Block <b>{head.block.toLocaleString()}</b></> : "connecting…"}</span>
        </>
      ) : down ? <span className="err">{full}</span> : head ? (<>QoreChain testnet block <b>{head.block.toLocaleString()}</b></>) : full}
    </span>
  );
}

/* -------- formatting -------- */
export const utc = (t: number, sec = true) =>
  new Date(t * 1000).toISOString().replace("T", " ").slice(0, sec ? 19 : 16) + " UTC";
export const hms = (t: number) => new Date(t * 1000).toISOString().slice(11, 19);
export function span(s: number) {
  s = Math.max(0, Math.floor(s));
  const d = Math.floor(s / 86400), h = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60;
  const p = (n: number) => String(n).padStart(2, "0");
  return d ? `${d}d ${p(h)}:${p(m)}:${p(x)}` : h ? `${h}:${p(m)}:${p(x)}` : `${p(m)}:${p(x)}`;
}
export function ago(s: number) {
  s = Math.abs(Math.round(s));
  if (s < 90) return `${s} s`;
  if (s < 5400) return `${Math.round(s / 60)} min`;
  if (s < 172800) return `${Math.round(s / 3600)} h`;
  return `${Math.round(s / 86400)} days`;
}

export function Hash({ v, kind, n = 6 }: { v: string; kind?: "tx" | "addr"; n?: number }) {
  const [copied, setCopied] = useState(false);
  const text = short(v, n);
  const copy = () => navigator.clipboard?.writeText(v).then(() => { setCopied(true); setTimeout(() => setCopied(false), 1200); });
  return (
    <span className="hash" title={v}>
      {kind ? <a href={kind === "tx" ? txUrl(v) : addrUrl(v)} target="_blank" rel="noreferrer">{text}</a> : <button onClick={copy} aria-label={`Copy ${v}`}>{copied ? "copied" : text}</button>}
    </span>
  );
}

/** One OMR bubble per keyper. Filled means that keyper's seed for the round is public. */
export function Bubbles({ items }: { items: { label: string; on: boolean; bad?: boolean; note: string }[] }) {
  return (
    <div className="bubbles" role="list">
      {items.map((b, i) => (
        <div key={i} role="listitem" className={`bubble ${b.on ? "on" : ""} ${b.bad ? "bad" : ""}`} aria-label={`${b.label}: ${b.note}`}>
          <span className="o">{b.label}</span>
          <span className="t">{b.note}</span>
        </div>
      ))}
    </div>
  );
}

export function Verdict({ ok, yes, no }: { ok: boolean | undefined; yes: string; no: string }) {
  if (ok === undefined) return <span className="pending">checking…</span>;
  return <span className={ok ? "ok tick" : "no cross"}>{ok ? yes : no}</span>;
}
