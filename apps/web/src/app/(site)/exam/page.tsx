"use client";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense } from "react";
import { bytesToHex, hexToBytes, k256 } from "@zerohour/hourglass";
import type { Hex } from "viem";
import { ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { centreLabel, examTitle, keyperLabel } from "@/lib/names";
import { Bubbles, Hash, hms, LoadError, span, useAsync, useChainNow, utc, Verdict } from "@/components/zh";
import { eq, loadExam, publicFile, publicText, sealedFor, verifyFairness, type ExamView, type TimelineEntry } from "@/lib/exam";

const describe = (t: TimelineEntry, v: ExamView) => {
  const k = keyperLabel; // the same name the bubbles and every other page use (position in the exam's list is not a name)
  const c = (a: string) => centreLabel(v.centres.find((x) => eq(x.address, a))?.name ?? a);
  switch (t.kind) {
    case "created": return `Board created the exam: rounds ${t.args.roundA} (paper A) and ${t.args.roundB} (backup B), ${t.args.threshold} of ${t.args.keypers.length} keypers`;
    case "centre": return `Board registered ${c(t.args.centre)} with its ciphertext hashes and permutation commitment`;
    case "release": return `${k(t.args.keyper)} posted its round ${t.args.round} seed`;
    case "opened": return `${c(t.args.centre)} opened ${t.args.backup ? "backup paper B" : "paper A"} and filed an ML-DSA-87 signed receipt`;
    case "leak": return `Leak Hunter reported a leaked copy traced to ${c(t.args.centre)} (confidence ${(t.args.confidenceBps / 100).toFixed(2)}%)`;
    case "switched": return "Board retired paper A and switched every centre to the pre-sealed backup paper B";
    case "revealed": return "Board revealed the canonical paper and permutation seeds";
    case "slashed": return `${k(t.args.keyper)} was slashed for an early seed`;
  }
};

function Centres({ v }: { v: ExamView }) {
  const backup = v.onchain.usingBackup;
  const checks = useAsync(() => Promise.all(v.centres.map((c) => sealedFor(v, c.address, backup))), [v.id]);
  return (
    <div className="cards">
      {v.centres.map((c, i) => {
        const chk = checks.data?.[i];
        return (
          <article key={c.address} className="card">
            <header>
              <div>
                <h3>{centreLabel(c.name)}</h3>
                <Hash v={c.address} kind="addr" n={4} />
              </div>
              {c.leakReports ? <Badge variant="destructive">{c.leakReports} leak report{c.leakReports > 1 ? "s" : ""}</Badge> : c.openedAt ? <Badge className="bg-[var(--pen-tint)] text-[var(--pen)]">Opened</Badge> : <Badge variant="secondary">Sealed</Badge>}
            </header>
            <dl>
              <div><dt>Published ciphertext</dt><dd><Hash v={backup ? c.ctHashB : c.ctHashA} /><br />{checks.loading ? <span className="pending">checking…</span> : chk?.sealed ? <Verdict ok={chk.matches} yes="file matches on-chain hash" no="file does not match" /> : <span className="muted">no public copy here</span>}</dd></div>
              <div><dt>Opened</dt><dd>{c.openedAt ? <>{utc(c.openedAt)}<br /><span className="muted small">{c.openedAt - v.unlockAt} s after the bell</span></> : <span className="muted">not yet</span>}</dd></div>
              {v.dep.v >= 2 && <div><dt>Signed receipt</dt><dd>{c.receipt ? <><Hash v={c.receipt} /><br /><span className="muted small">hash of the paper it decrypted</span></> : <span className="muted">none yet</span>}</dd></div>}
            </dl>
            <Button asChild variant={c.name === "centre-judges" ? "default" : "outline"} size="lg"><Link href={`/open/?id=${v.id}&centre=${c.address}`}>{c.name === "centre-judges" ? "Open it yourself" : "Open as this centre"} <ArrowRight /></Link></Button>
          </article>
        );
      })}
    </div>
  );
}

interface SwitchEvidence {
  set: string;
  photoHash: Hex;
  paperAUnlockedAtHunt: boolean;
  reader: { model: string };
  ranking: { centre: string; posterior: number; matches: number; observed: number }[];
  population: { master: number; real: number; simulated: number };
}

/** The backup switch: the reason hash on chain must equal keccak256 of the published evidence file. */
function SwitchCard({ v, t }: { v: ExamView; t: TimelineEntry }) {
  const reason = t.args.reasonHash as Hex;
  const f = useAsync(async () => {
    const text = v.dir ? await publicText(v.dir, `switch-${reason.slice(0, 10)}.json`) : null;
    return text ? { ok: eq(bytesToHex(k256(new TextEncoder().encode(text))), reason), ev: JSON.parse(text) as SwitchEvidence } : null;
  }, [v.id, reason]);
  const top = f.data?.ev.ranking[0];
  const next = f.data?.ev.ranking[1];
  return (
    <article className="card alert">
      <header>
        <div><h3>Paper A retired, every centre moved to backup B</h3><span className="muted small">{t.time ? utc(t.time) : ""}{t.time ? `, ${span(v.unlockAt - t.time)} before B's bell` : ""}</span></div>
        <Badge variant="destructive">Backup switch</Badge>
      </header>
      <dl>
        <div><dt>Why</dt><dd>{top ? <>A leaked page matched the setters&apos; master copy at posterior {top.posterior.toFixed(6)} ({top.matches}/{top.observed}); the closest of {f.data!.ev.population.real + f.data!.ev.population.simulated} centre copies matched {next?.matches}/{next?.observed}. No centre ever holds that order, so no centre is accused.{f.data!.ev.paperAUnlockedAtHunt ? "" : " Paper A was still time-locked."}</> : f.loading ? <span className="pending">reading evidence…</span> : <span className="muted">evidence not published</span>}</dd></div>
        <div><dt>Reason hash</dt><dd><Hash v={reason} />{f.data ? <><br /><Verdict ok={f.data.ok} yes="published evidence hashes to it" no="evidence does not match" /></> : null}</dd></div>
        {f.data ? <div><dt>Read by</dt><dd>{f.data.ev.reader.model}, photo <Hash v={f.data.ev.photoHash} /></dd></div> : null}
        <div><dt>Switch</dt><dd><Hash v={t.tx} kind="tx" n={4} /> <span className="muted small">signed by the board, ML-DSA-87</span></dd></div>
      </dl>
    </article>
  );
}

function Leaks({ v }: { v: ExamView }) {
  const leaks = v.timeline.filter((t) => t.kind === "leak");
  const switched = v.timeline.filter((t) => t.kind === "switched");
  const files = useAsync(async () => Promise.all(leaks.map((l) => (v.dir ? publicFile<{ envelope: Hex; evidenceHash: Hex }>(v.dir, `leak-${(l.args.evidenceHash as string).slice(0, 10)}.sealed.json`) : null))), [v.id]);
  if (!leaks.length && !switched.length) return <p className="muted">No leak reports filed.</p>;
  return (
    <div className="cards">
      {switched.map((t) => <SwitchCard key={t.tx} v={v} t={t} />)}
      {leaks.map((l, i) => {
        const f = files.data?.[i];
        const ok = f ? eq(bytesToHex(k256(hexToBytes(f.envelope))), l.args.sealedEvidenceRef) : undefined;
        const name = v.centres.find((c) => eq(c.address, l.args.centre))?.name ?? l.args.centre;
        return (
          <article key={l.tx} className="card alert">
            <header>
              <div><h3>Traced to {centreLabel(name)}</h3><span className="muted small">{l.time ? utc(l.time) : ""}</span></div>
              <Badge variant="destructive">{(l.args.confidenceBps / 100).toFixed(2)}% confidence</Badge>
            </header>
            <dl>
              <div><dt>Evidence hash</dt><dd><Hash v={l.args.evidenceHash} /></dd></div>
              <div><dt>Sealed evidence</dt><dd>{f ? <><Verdict ok={ok} yes="envelope matches on-chain ref" no="envelope mismatch" /><br /><span className="muted small">QoreSeal-sealed to the board, {Math.round(f.envelope.length / 2 / 1024)} KB</span></> : <span className="muted">not published</span>}</dd></div>
              <div><dt>Report</dt><dd><Hash v={l.tx} kind="tx" n={4} /></dd></div>
            </dl>
          </article>
        );
      })}
    </div>
  );
}

const pretty = (label: string) => label.replace(/^(centre-[a-z0-9-]+)(?=:)/, (m) => centreLabel(m));

function Fairness({ v }: { v: ExamView }) {
  const f = useAsync(() => verifyFairness(v), [v.id]);
  if (!v.onchain.revealed) return <p className="muted">The board reveals the canonical paper and permutation seeds after the exam. Until then this stays sealed.</p>;
  if (f.loading) return <p className="pending">Recomputing commitments…</p>;
  if (!f.data?.reveal) return <p className="muted">Revealed on chain, but the reveal file is not published with this site.</p>;
  return (
    <ul style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {f.data.checks.map((c) => (
        <li key={c.label} style={{ marginBottom: 8 }}><Verdict ok={c.ok} yes={pretty(c.label)} no={pretty(c.label)} />{" "}{c.detail.startsWith("0x") ? <Hash v={c.detail} /> : <span className="hash muted keyline">answer key {c.detail}</span>}</li>
      ))}
    </ul>
  );
}

function Exam({ id }: { id: Hex }) {
  const s = useAsync(() => loadExam(id), [id]);
  const now = useChainNow();
  if (s.error) return <LoadError what={`exam ${id.slice(0, 10)}`} error={s.error} retry={s.retry} />;
  const v = s.data;
  if (!v) return <p className="pending">Reading exam {id.slice(0, 10)} from QoreChain…</p>;
  const round = v.activeRound;
  const bubbles = v.keypers.map((k, i) => {
    const rel = v.timeline.find((t) => t.kind === "release" && eq(t.args.keyper, k.address) && Number(t.args.round) >= round);
    const on = round < k.nextRound;
    return { label: keyperLabel(k.address), on, bad: k.slashed, note: k.slashed ? "slashed" : on && rel?.time ? `+${rel.time - v.unlockAt} s` : on ? "released" : "sealed" };
  });
  const before = !v.unlocked && now < v.unlockAt;
  // After the bell the page leads with the outcome, not a clock of a moment that has passed.
  const delays = v.keypers.map((k) => v.timeline.find((t) => t.kind === "release" && eq(t.args.keyper, k.address) && Number(t.args.round) >= round)?.time).filter((t): t is number => !!t).map((t) => t - v.unlockAt);
  const opened = v.centres.filter((c) => c.openedAt).length;
  return (
    <>
      <h1>{examTitle(v.manifest?.exam, v.id)}</h1>
      <p className="muted" style={{ marginTop: 10 }}>{v.onchain.revealed ? <Badge className="mr-2 bg-[var(--pen-tint)] text-[var(--pen)]">Fairness proven</Badge> : null}<Hash v={v.id} n={10} /> by board <Hash v={v.onchain.board} kind="addr" n={4} /></p>
      {STORIES[v.id.slice(0, 10).toLowerCase()] && (
        <div className="card" style={{ marginTop: 16 }} role="note" aria-label="What this exam shows">
          <p style={{ margin: 0 }}><b>What this exam shows.</b> {STORIES[v.id.slice(0, 10).toLowerCase()]}</p>
        </div>
      )}

      <div className="bell">
        <div className="when">{v.onchain.usingBackup ? "Backup paper B" : "Paper A"}, round {round}, bell at {utc(v.unlockAt)}</div>
        {before || !v.unlocked ? (
          <div className={`clock ${before ? "" : "open"}`} role={before ? "timer" : undefined}>{before ? span(v.unlockAt - now) : <>{hms(v.unlockAt)}<small>UTC</small></>}</div>
        ) : (
          <dl className="outcome" aria-label="Outcome">
            <div><dt>Unlocked at the bell</dt><dd>{hms(v.unlockAt)} <small>UTC</small></dd></div>
            <div><dt>First seed on chain</dt><dd>{delays.length ? `+${Math.min(...delays)} s` : "—"}</dd></div>
            <div><dt>Centres opened</dt><dd>{opened} of {v.centres.length}</dd></div>
            <div><dt>Fairness</dt><dd className={v.onchain.revealed ? "ok" : "muted"}>{v.onchain.revealed ? "Proven" : "Not revealed yet"}</dd></div>
          </dl>
        )}
        <Bubbles items={bubbles} />
        <p className="rule-line">{v.onchain.threshold} of {v.keypers.length} keyper seeds open the time lock. {v.unlocked ? "The contract reports it unlocked." : "The contract still reports it locked."}</p>
      </div>

      <section><h2>Centres</h2><Centres v={v} /></section>
      <section><h2>Leaks</h2><Leaks v={v} /></section>
      <section className="grid2">
        <div><h2>What happened</h2>
          <ol className="timeline">
            {v.timeline.map((t) => (
              <li key={t.tx + t.kind + (t.args.keyper ?? t.args.centre ?? "")} className={t.kind === "leak" || t.kind === "slashed" || t.kind === "switched" ? "alert" : "done"}>
                <time>{t.time ? utc(t.time) : ""}</time>
                {describe(t, v)} <Hash v={t.tx} kind="tx" n={4} />
              </li>
            ))}
          </ol>
        </div>
        <div>
          <h2>Fairness</h2>
          <p className="muted small">Every centre gets the same questions in a different order. After the exam anyone can check that.</p>
          <Fairness v={v} />
        </div>
      </section>
    </>
  );
}

function Inner() {
  const id = useSearchParams().get("id");
  if (!id || !/^0x[0-9a-fA-F]{64}$/.test(id)) return <p>Pick an exam from the <Link href="/">bell page</Link>.</p>;
  return <Exam id={id as Hex} />;
}

/** One-paragraph stories for the real runs a judge is pointed at (README "Real runs on testnet"). */
const STORIES: Record<string, string> = {
  "0x53cf9dc2": "The first exam on the audited v2 contracts. Three bonded keypers posted their seeds 12–13 s after the bell, three centres opened their copies and filed signed receipts, and every receipt matches the copy rebuilt from the board's public fairness reveal. The judges' centre key is public: open it yourself below.",
  "0x6be0830d": "Bribery. Keyper K4 sold its seed 16 minutes before the bell. One seed opened nothing (1 of 2 needed). A whistleblower proved on chain that the seed was known early, and the contract slashed K4's bond: half to the whistleblower, half burned. K4 is marked slashed below; the other two keypers opened the exam on time.",
  "0x4da31f81": "A leak before the bell. A photo of paper A surfaced in the setters' own question order, so the Leak Hunter accused no centre. The board retired paper A in one signed transaction 14 minutes before its bell, and every centre opened the pre-sealed backup paper B at B's own bell. Scroll to the backup card for the evidence hash.",
  "0x7bc70985": "An outside keyper. The third keyper only ever gave the board its public round keys with Merkle proofs, each checked against the root it committed on chain. All three released 7–11 s after the bell. That keyper is a test account we run ourselves; no other team has joined yet.",
  "0x74c361d3": "A liveness failure, kept on purpose. The one laptop running all three keypers fell asleep, so every seed was posted 6 minutes after the bell. The lock held, but the paper was late: the reason the keypers now run as always-on services.",
};

export default function Page() {
  return <Suspense fallback={<p className="pending">Loading…</p>}><Inner /></Suspense>;
}
