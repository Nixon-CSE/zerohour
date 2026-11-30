"use client";
/** Try to cheat: the attacks live in lib/cheat.ts (also run by `npm run test:live`). */
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Hash } from "@/components/zh";
import { ATTACKS, REFUSED_FOR_REAL, attempt, context, nativeUrl, type Result } from "@/lib/cheat";

export default function Cheat() {
  const [results, setResults] = useState<Record<string, Result>>({});
  const [busy, setBusy] = useState(false);
  const [ctxError, setCtxError] = useState<string | null>(null);

  async function run(ids: string[]) {
    setBusy(true);
    setCtxError(null);
    setResults((r) => ({ ...r, ...Object.fromEntries(ids.map((id) => [id, { state: "running" } as Result])) }));
    try {
      const c = await context();
      await Promise.all(ids.map(async (id) => {
        const a = ATTACKS.find((x) => x.id === id)!;
        const r = await attempt(a, c);
        setResults((prev) => ({ ...prev, [id]: r }));
      }));
    } catch (e) {
      setCtxError(e instanceof Error ? e.message.split("\n")[0] : String(e));
      setResults((r) => Object.fromEntries(Object.entries(r).filter(([k]) => !ids.includes(k))));
    } finally {
      setBusy(false);
    }
  }

  const done = ATTACKS.filter((a) => results[a.id] && results[a.id].state !== "running");
  const asExpected = done.filter((a) => { const r = results[a.id]; return r.state === "refused" && r.error === a.expect; });

  return (
    <>
      <h1>Try to cheat</h1>
      <p className="muted" style={{ marginTop: 14 }}>
        Ten attacks on the live contracts, sent from your browser as an attacker would send them. Each is a dry run
        (<code>eth_call</code>): nothing is signed, sent or spent, and no wallet is needed. The contract on QoreChain
        testnet answers with the rule that stops it. Next to each refusal is the honest transaction the chain accepted.
      </p>

      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 20 }}>
        <Button onClick={() => run(ATTACKS.map((a) => a.id))} disabled={busy}>{busy ? "Attacking…" : "Run all ten attacks"}</Button>
        {done.length > 0 && (
          <span className={asExpected.length === done.length ? "ok tick" : "no cross"} aria-live="polite">
            {asExpected.length} of {done.length} refused by the expected rule
          </span>
        )}
      </div>
      {ctxError && <p className="err">Could not read the chain: {ctxError}. Try again in a moment.</p>}

      <div className="scroll" style={{ marginTop: 20 }}>
        <table className="sheet">
          <thead><tr><th>Attack</th><th>The attacker holds</th><th>Contract&apos;s answer</th><th>The honest version</th><th></th></tr></thead>
          <tbody>
            {ATTACKS.map((a) => {
              const r = results[a.id];
              return (
                <tr key={a.id}>
                  <td><b>{a.title}</b><br /><span className="muted small">{a.why}</span></td>
                  <td className="small">{a.holds}</td>
                  <td>
                    {!r && <span className="muted small">expected: <code>{a.expect}</code></span>}
                    {r?.state === "running" && <span className="pending">asking the contract…</span>}
                    {r?.state === "refused" && (
                      <span className={r.error === a.expect ? "ok tick" : "no cross"}>
                        refused: <code>{r.error}</code> <span className="muted small">({r.ms} ms)</span>
                      </span>
                    )}
                    {r?.state === "accepted" && <span className="no cross">NOT refused: the contract accepted this call</span>}
                    {r?.state === "failed" && <span className="no cross small">no answer: {r.message}</span>}
                  </td>
                  <td className="small">
                    {a.honest.native
                      ? <a href={nativeUrl(a.honest.tx)} target="_blank" rel="noreferrer">{a.honest.label}</a>
                      : <>{a.honest.label}<br /><Hash v={a.honest.tx} kind="tx" n={4} /></>}
                  </td>
                  <td><Button size="sm" variant="outline" onClick={() => run([a.id])} disabled={busy} aria-label={`Run: ${a.title}`}>Run</Button></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <section style={{ marginTop: 32 }} aria-labelledby="real">
        <h2 id="real">Refused for real, on chain</h2>
        <p className="muted small">
          Keyper #1&apos;s always-on server holds a QoreChain smart-account agent key, never the account&apos;s recovery phrase.
          Its spending rule allows exactly one call, <code>HourglassRegistry.release</code>, and at most 1 uqor of value. We sent these
          three transactions with that key on 26 Nov. QoreChain included each one but refused to run it, and recorded the reason in an <code>abstractaccount_execution_failed</code> event:
        </p>
        <ul className="small">
          {REFUSED_FOR_REAL.map((x) => (
            <li key={x.tx}>{x.what}: <a href={nativeUrl(x.tx)} target="_blank" rel="noreferrer">{x.tx.slice(0, 8)}…{x.tx.slice(-4)}</a></li>
          ))}
        </ul>
        <p className="muted small">
          What these attacks cannot show, and the threat model states, is what happens when a threshold of keypers
          colludes, or when the exam board itself leaks the paper it wrote. See the <a href="/security/">security page</a>.
        </p>
      </section>
    </>
  );
}
