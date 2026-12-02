"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Lock, KeyRound, Timer } from "lucide-react";
import { hexToBytes, makeVariant } from "@zerohour/hourglass";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { OmrField } from "@/components/OmrField";
import { SafeScene } from "@/components/hero/SafeScene";
import { useReveal } from "@/components/Reveal";
import { span, useAsync, useChainNow, useMounted } from "@/components/zh";
import { allExams, registryState } from "@/lib/overview";
import { addrUrl, txUrl } from "@/lib/chain";
import { publicFile, type Reveal } from "@/lib/exam";
import { centreLabel } from "@/lib/names";


const DEMO = "0xe54bb5d08c756ff06bdeb69145566653781d71644beecc8c0c47e3abd6b2b1ed";
// The v2 Public exam and its judges' centre, whose decryption key is public on purpose: anyone can open a real paper.
const PUBLIC_EXAM = "0x53cf9dc20c56b3abec5f0763981dab01f541fdb78cff5bc650c0c9d80e8670b0";
const JUDGES_CENTRE = "0x42cAa5806f04b7AE51CFd4A0afB4dC08aeA0a303";
const CLOCK = { genesis: 1795179900, roundSeconds: 300 }; // the v2 keypers' shared clock (deployments/testnet.json)

function Hero() {
  const now = useChainNow();
  const mounted = useMounted();
  const reg = useAsync(() => registryState());
  const exams = useAsync(allExams);
  const k0 = reg.data?.keypers[0] ?? CLOCK;
  const round = Math.floor((now - k0.genesis) / k0.roundSeconds);
  const into = now - (k0.genesis + round * k0.roundSeconds);
  const progress = useRef(0);
  progress.current = into / k0.roundSeconds;

  const latest = exams.data?.[0];
  const released = latest ? latest.keypers.map((k) => latest.round < k.nextRound) : [false, false, false];
  const early = reg.data?.releases.filter((r) => r.time < r.unlockAt).length;
  const still = mounted && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  // three.js is ~270 KB compressed: start it once the browser is idle (at most 1.5 s), so the
  // first chain reads are not competing with it for bandwidth on a slow connection.
  const [sceneReady, setSceneReady] = useState(false);
  useEffect(() => {
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number };
    if (w.requestIdleCallback) w.requestIdleCallback(() => setSceneReady(true), { timeout: 1500 });
    else { const t = setTimeout(() => setSceneReady(true), 300); return () => clearTimeout(t); }
  }, []);

  return (
    <section className="hero" aria-labelledby="hero-title">
      <OmrField />
      <div className="wrap hero-grid">
        <div className="hero-copy">
          <p className="hero-kicker">Post-quantum time lock for exam papers, running on QoreChain testnet</p>
          <h1 id="hero-title">The paper opens at the bell. Not one second sooner.</h1>
          <p className="hero-sub">
            ZeroHour seals each centre&apos;s question paper to two locks: a time lock held by bonded keypers, and the centre&apos;s own
            ML-KEM-1024 key. Post a seed early and you lose your bond. Leak the paper after the bell and the copy tells us which centre it came from.
          </p>
          <div className="hero-cta">
            <Button asChild size="xl" className="bg-[#c92d62] text-white hover:bg-[#b0264f]">
              <Link href={`/open/?id=${PUBLIC_EXAM}&centre=${JUDGES_CENTRE}`}>Open a real sealed paper</Link>
            </Button>
            <Button asChild size="xl" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
              <Link href="/seal/">Seal a message to the next bell</Link>
            </Button>
            <Button asChild size="xl" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
              <Link href="/cheat/">Try to cheat</Link>
            </Button>
          </div>
          <dl className="chips" aria-label="Live from QoreChain">
            <div><dt>Round {mounted ? round : "…"} ends in</dt><dd>{mounted ? span(k0.roundSeconds - into) : "…"}</dd></div>
            <div><dt>Keypers bonded</dt><dd>{reg.data ? reg.data.keypers.filter((k) => k.registered && !k.slashed && !k.exitAt).length : "…"}</dd></div>
            <div><dt>Seeds posted on chain early</dt><dd className={early ? "text-[#ff8a8a]" : ""}>{early ?? "…"}</dd></div>
            <div><dt>Caught leaking (slashed)</dt><dd>{reg.data ? reg.data.slashes.length : "…"}</dd></div>
          </dl>
        </div>
        <figure className="hero-scene">
          {sceneReady ? <SafeScene progress={progress} released={released} still={still} /> : <div className="scene-wait" aria-hidden />}
          <figcaption>
            The sand is the current 5-minute keyper round on chain time. The orbs are the keypers of the latest exam, solid once their seed is public.
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

const STAGES = [
  { name: "Paper setter", note: "writes the questions" },
  { name: "Printing press", note: "prints thousands of copies" },
  { name: "Transport", note: "trucks, couriers, handovers" },
  { name: "Centre strongroom", note: "days or weeks in storage" },
  { name: "Exam hall", note: "opened at the bell" },
];

function Chain() {
  return (
    <section className="wrap band" aria-labelledby="chain-title">
      <div className="split">
        <div>
          <h2 id="chain-title" className="display">Every hand that holds a printed paper is a place it can leak.</h2>
          <p className="lead">
            A paper travels for days before the exam. ZeroHour replaces the readable copy with a ciphertext that can be
            published openly, so there is nothing worth stealing until the bell.
          </p>
        </div>
        <ol className="track" aria-label="Where a paper sits before the bell">
          {STAGES.map((s, i) => (
            <li key={s.name}>
              <span className="track-dot" aria-hidden>{i + 1}</span>
              <div>
                <b>{s.name}</b>
                <span className="muted small">{s.note}</span>
              </div>
              <span className="track-today">{i === STAGES.length - 1 ? "Readable" : "Readable copy"}</span>
              <span className="track-zh">{i === STAGES.length - 1 ? "Opens at the bell" : "Ciphertext only"}</span>
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function Locks() {
  return (
    <section className="locks-band" aria-labelledby="locks-title">
      <div className="wrap">
        <h2 id="locks-title" className="display">Two locks. Both must open.</h2>
        <p className="lead">Neither lock alone reveals anything. A thief needs the time and the centre&apos;s key, and the time is enforced by people who lose money if they cheat.</p>
        <Tabs defaultValue="bell" className="mt-8">
          <TabsList className="h-auto flex-wrap gap-1 bg-[var(--paper-2)] p-1">
            <TabsTrigger value="bell" className="px-4 py-2"><Timer /> Lock 1: the bell</TabsTrigger>
            <TabsTrigger value="centre" className="px-4 py-2"><KeyRound /> Lock 2: the centre</TabsTrigger>
            <TabsTrigger value="both" className="px-4 py-2"><Lock /> Together</TabsTrigger>
          </TabsList>
          <TabsContent value="bell" className="lock-panel">
            <div>
              <h3>Keypers hold the time</h3>
              <p>Each keyper commits a hash chain of seeds on chain, one per 5-minute round, and bonds 1 QOR. A round&apos;s ML-KEM-1024 key comes from its seed. The paper&apos;s time key is split 2-of-3 with Shamir and sealed to the keypers&apos; round keys.</p>
              <p>At the bell each keyper posts a 32-byte seed. The contract checks it against the keyper&apos;s anchor. A seed seen before its time lets anyone take half the bond.</p>
            </div>
            <ul className="spec">
              <li><span>Key</span>ML-KEM-1024 per keyper per round</li>
              <li><span>Threshold</span>2 of 3 seeds (Shamir)</li>
              <li><span>Penalty</span>Half the bond to whoever reports an early seed</li>
              <li><span>Clock</span>Block time, never a local clock</li>
            </ul>
          </TabsContent>
          <TabsContent value="centre" className="lock-panel">
            <div>
              <h3>Only the right centre can read its copy</h3>
              <p>Each centre registers an ML-KEM-1024 key in QoreChain&apos;s key registry and signs a recipient card with ECDSA and ML-DSA-87. The board seals only to keys it read from the chain, never to a key someone emailed it.</p>
              <p>Even after the bell, Pune-17&apos;s copy is useless to Patna-05.</p>
            </div>
            <ul className="spec">
              <li><span>Seal</span>QoreSeal: ML-KEM-1024 + X25519</li>
              <li><span>Identity</span>Hybrid-signed recipient card</li>
              <li><span>Receipt</span>ML-DSA-87 signed opening, on chain</li>
              <li><span>Paper</span>AES-256-GCM under both keys</li>
            </ul>
          </TabsContent>
          <TabsContent value="both" className="lock-panel">
            <div>
              <h3>The paper key needs both halves</h3>
              <p>The paper is encrypted under keccak(time key ‖ centre key). The time key opens for everyone at the bell. The centre key never leaves the centre. Ciphertext hashes are committed on chain before the exam, so a swapped file is caught.</p>
            </div>
            <pre className="formula" aria-label="Key derivation">{`dataKey = keccak256("zerohour-v1" ‖ timeKey ‖ recipKey)
timeKey  → Shamir 2-of-3 → ML-KEM-1024 (keyper round keys)
recipKey → QoreSeal      → ML-KEM-1024 + X25519 (centre)`}</pre>
          </TabsContent>
        </Tabs>
      </div>
    </section>
  );
}

const STEPS = [
  ["The round opens on chain time", "Keyper daemons watch block timestamps, not their own clocks, so nobody can fake the bell."],
  ["Keypers post their seeds", "Each 32-byte seed is checked against the keyper's anchor by the contract and by anyone watching."],
  ["The time lock opens", "Once 2 of 3 seeds are public, the time half of every centre's key can be rebuilt by anyone."],
  ["Each centre opens its own copy", "With its own key, in seconds, then files an ML-DSA-87 signed receipt on chain."],
  ["Fairness is proven in public", "After the exam the board reveals the paper and permutation seeds. Anyone can check the paper and every centre's order were fixed before the exam, and each centre's signed receipt says which copy it opened."],
];

function Bell() {
  return (
    <section className="wrap band" aria-labelledby="bell-title">
      <div className="split">
        <div>
          <h2 id="bell-title" className="display">What happens at the bell</h2>
          <p className="lead">Nobody presses a button. The daemons see the round open and act.</p>
          <div className="real-run">
            <p className="small muted">The real run on 15 November 2026, round 38, bell at 16:30:00 UTC</p>
            <ul>
              <li><b>+10 s</b> keyper 3 posts its seed</li>
              <li><b>+12 s</b> keyper 2 posts, and the time lock opens</li>
              <li><b>+15 s</b> keyper 1 posts</li>
              <li><b>+34 s</b> Pune-17 opens its paper</li>
              <li><b>+42 s</b> Patna-05 opens its paper</li>
            </ul>
            <Link href={`/exam/?id=${DEMO}`} className="inline-flex items-center gap-1 font-semibold">Check it on chain <ArrowUpRight className="size-4" /></Link>
          </div>
        </div>
        <ol className="steps">
          {STEPS.map(([t, d]) => (
            <li key={t}><h3>{t}</h3><p className="muted">{d}</p></li>
          ))}
        </ol>
      </div>
    </section>
  );
}

function LeakHunter() {
  const reveal = useAsync(() => publicFile<Reveal>("demo/0xe54bb5d0", "reveal.json"));
  const rows = useMemo(() => {
    const r = reveal.data;
    if (!r) return [];
    return r.centres.map((c) => ({ name: c.name, key: makeVariant(r.canonicalPaper, c.name, hexToBytes(c.permSeedA)).answerKey.slice(0, 10) }));
  }, [reveal.data]);
  const leak = rows.find((r) => r.name === "centre-patna-05");
  return (
    <section className="lh" aria-labelledby="lh-title">
      <OmrField gap={30} />
      <div className="wrap split">
        <div>
          <h2 id="lh-title" className="display">A leaked copy names its centre.</h2>
          <p className="lead">
            Every centre gets the same questions in its own order, with its own option order. Four questions from a phone photo are
            enough: the Leak Hunter scores the photo against every centre&apos;s variant and files a signed report on chain, with the
            evidence sealed to the board.
          </p>
          <p className="lh-result"><b>1 of 1,000</b> centres matched a four-question photo in the demo. The best decoy matched 3 of 8 observations.</p>
        </div>
        <div className="keys" aria-label="Answer keys of two real centre variants, first ten positions">
          {rows.map((r) => (
            <div key={r.name} className={r.name === leak?.name ? "keyrow leak" : "keyrow"}>
              <span className="keyname">Centre {centreLabel(r.name)}{r.name === leak?.name ? ", matches the leaked photo" : ""}</span>
              <div className="keycells">
                {r.key.map((l, i) => (
                  <Tooltip key={i}>
                    <TooltipTrigger asChild><span className={i < 4 && r.name === leak?.name ? "kc seen" : "kc"} tabIndex={0}>{l}</span></TooltipTrigger>
                    <TooltipContent>Position {i + 1}: answer {l}{i < 4 && r.name === leak?.name ? ", seen in the leaked photo" : ""}</TooltipContent>
                  </Tooltip>
                ))}
              </div>
            </div>
          ))}
          {!rows.length && <p className="text-white/60">Loading the revealed variants…</p>}
          <p className="small text-white/60">Computed in your browser from the seeds the board revealed after the exam.</p>
        </div>
      </div>
    </section>
  );
}


const GH = "https://github.com/Nixon-CSE/zerohour/blob/main/";

/** The judge's path: three things to do in two minutes, each against the live chain. */
function JudgePath() {
  const mounted = useMounted();
  const now = useChainNow();
  // The beacon keypers release every third round (every 15 minutes); a message sealed now opens at the next one.
  const every = 3 * CLOCK.roundSeconds;
  const nextBell = Math.ceil((now - CLOCK.genesis + 60) / every) * every + CLOCK.genesis;
  return (
    <section className="wrap band judge" aria-labelledby="judge-title">
      <p className="kicker">For judges</p>
      <h2 id="judge-title" className="display">Judge it in two minutes.</h2>
      <p className="lead">Three things to try. Each one runs in your browser against QoreChain testnet: nothing here is a recording or a mock.</p>
      <ol className="judge-steps">
        <li>
          <Link href={`/open/?id=${PUBLIC_EXAM}&centre=${JUDGES_CENTRE}`}>
            <span className="judge-n" aria-hidden>1</span>
            <b>Open a real exam paper</b>
            <span className="muted">The judges&apos; centre key is public on purpose. Your browser checks the ciphertext against its hash on chain, rebuilds the time key from the keypers&apos; seeds and decrypts. About 15 seconds.</span>
            <span className="proof-go">Open the paper <ArrowUpRight className="size-4" /></span>
          </Link>
        </li>
        <li>
          <Link href="/seal/">
            <span className="judge-n" aria-hidden>2</span>
            <b>Lock a message yourself</b>
            <span className="muted">Seal a note in your browser with ML-KEM-1024. It cannot be opened before the next bell{mounted ? <> (in <span className="num">{span(nextBell - now)}</span>)</> : null}, then it opens for you. Our keypers release a round every 15 minutes, around the clock.</span>
            <span className="proof-go">Seal a message <ArrowUpRight className="size-4" /></span>
          </Link>
        </li>
        <li>
          <Link href="/ledger/">
            <span className="judge-n" aria-hidden>3</span>
            <b>Check us on chain</b>
            <span className="muted">Every seed, slash and receipt is a QoreChain transaction, re-checked in your browser. The deployed bytecode matches the source byte for byte (<code>contracts/verify-deployed.py</code>).</span>
            <span className="proof-go">Release ledger <ArrowUpRight className="size-4" /></span>
          </Link>
        </li>
      </ol>
    </section>
  );
}

/** Rubric item "QoreChain tech usage": each feature, where the code uses it, and a testnet transaction that shows it. */
const STACK: { feature: string; use: string; code: [string, string]; proof: [string, string] }[] = [
  { feature: "pqcVerify precompile (0x…0a01)", use: "Every board, centre, keyper and Leak Hunter action is ML-DSA-87 signed and checked inside the contracts.", code: ["QorePQC.sol", `${GH}contracts/src/QorePQC.sol`], proof: ["createExam, board signature checked", txUrl("0xfc74539776aea4096a77769070516ef1b29bb36cb76f8e529cb9f29c66852ad6")] },
  { feature: "pqcKeyStatus precompile (0x…0a02)", use: "Contracts read each account's registered ML-DSA-87 key; the seal page reads it live to verify recipient cards.", code: ["seal/page.tsx", `${GH}apps/web/src/app/(site)/seal/page.tsx`], proof: ["try it on /seal", "/seal/"] },
  { feature: "QoreSeal + KEM key registry", use: "Each centre registers an ML-KEM-1024 key on chain; its paper is sealed to that key with an ML-DSA-signed recipient card.", code: ["seal.ts", `${GH}packages/hourglass/src/seal.ts`], proof: ["judges' centre receipt", txUrl("0x1f8485a7d93b3a6d25af66fa271a7f547926df5f40b1b4a0bae89f2472234103")] },
  { feature: "Hybrid ECDSA + ML-DSA-87 transactions", use: "Key registration, transfers and window openings are hybrid-signed native transactions.", code: ["native.ts", `${GH}apps/keyper/src/native.ts`], proof: ["board account", addrUrl("0xe1FD768beFA0516Ef3dBf7bFc80aAC471298F9dA")] },
  { feature: "Scoped EVM windows", use: "Keypers can only call the registry; the drill account opens one-transaction windows because its ECDSA key is public.", code: ["daemon.ts", `${GH}apps/keyper/src/daemon.ts`], proof: ["keyper #2", addrUrl("0x17aB3569aF1136D8CF22Ccc83b22ec73a4FE5BbA")] },
  { feature: "Smart accounts and spending rules", use: "Keyper #1's server holds no recovery phrase: a linked agent key may call only release() on the registry and move at most 1 uqor. Its attempt to call requestExit was refused: the chain recorded it as a failed execution.", code: ["agent.ts", `${GH}apps/keyper/src/agent.ts`], proof: ["forbidden call refused", "https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/7E4308166D58B6E4D982B43F21FD4EBB2A5E8A943D61DC5F2C17B0DA7D95E6A8"] },
  { feature: "Slashing in HourglassRegistry", use: "An early seed is commit-revealed by anyone; the contract checks it against the keyper's hash chain and takes the bond.", code: ["HourglassRegistry.sol", `${GH}contracts/src/HourglassRegistry.sol`], proof: ["keyper #4 slashed (v2)", txUrl("0xc5ff84e707208048f4f585a7bcfc22cb71895454b1edfdf727e2c4a815576308")] },
  { feature: "Q-Day Drill", use: "The keyper account handed its ECDSA key to the attacker bot on 18 Nov and lost nothing: every action that matters needs ML-DSA-87.", code: ["THREAT_MODEL.md", `${GH}THREAT_MODEL.md`], proof: ["drill-day release", txUrl("0xa57f4aa7d22d82254f94de31473e1d31c33cd64193c87708d3cf655d88550799")] },
];

function Stack() {
  return (
    <section className="wrap band" aria-labelledby="stack-title">
      <p className="kicker">QoreChain inside</p>
      <h2 id="stack-title" className="display">Built on QoreChain, not beside it.</h2>
      <p className="lead">Each piece of the lock is a QoreChain feature doing real work. Follow any row to the code that uses it and a testnet transaction where it happened.</p>
      <div className="stack-grid">
        {STACK.map((r) => (
          <article key={r.feature} className="stack-card">
            <h3>{r.feature}</h3>
            <p className="muted">{r.use}</p>
            <p className="stack-links">
              <a href={r.code[1]} target="_blank" rel="noreferrer">Code: {r.code[0]} <ArrowUpRight className="size-3.5" /></a>
              {r.proof[1].startsWith("/") ? <Link href={r.proof[1]}>Proof: {r.proof[0]} <ArrowUpRight className="size-3.5" /></Link> : <a href={r.proof[1]} target="_blank" rel="noreferrer">Proof: {r.proof[0]} <ArrowUpRight className="size-3.5" /></a>}
            </p>
          </article>
        ))}
      </div>
    </section>
  );
}

function Proof() {
  const reg = useAsync(() => registryState());
  const all = reg.data?.releases ?? [];
  const early = all.filter((r) => r.time < r.unlockAt).length;
  return (
    <section className="wrap band" aria-labelledby="proof-title">
      <h2 id="proof-title" className="display">Don&apos;t take our word for it.</h2>
      <p className="lead">Every page below reads QoreChain directly and runs the checks in your browser. There is no ZeroHour server.</p>
      <div className="proof">
        <Link href="/ledger/" className="proof-big">
          <span className="proof-num">{reg.data ? `${all.length - early}/${all.length}` : "…"}</span>
          <span className="proof-label">seeds posted on time, each rehashed to its anchor</span>
          <span className="proof-go">Open the release ledger <ArrowUpRight className="size-4" /></span>
        </Link>
        <Link href={`/exam/?id=${DEMO}`} className="proof-item">
          <b>A real exam, end to end</b>
          <span className="muted">Ciphertext hashes, receipts, a leak report and the fairness proof.</span>
          <span className="proof-go">Board view <ArrowUpRight className="size-4" /></span>
        </Link>
        <Link href={`/open/?id=${PUBLIC_EXAM}&centre=${JUDGES_CENTRE}`} className="proof-item">
          <b>Open a paper yourself</b>
          <span className="muted">As the judges&apos; centre, whose key is public: the console decrypts in the page, in milliseconds.</span>
          <span className="proof-go">Centre console <ArrowUpRight className="size-4" /></span>
        </Link>
      </div>
    </section>
  );
}

const FAQ = [
  ["What if a keyper goes offline at the bell?", "Any 2 of the 3 seeds open the time lock, so one missing keyper changes nothing."],
  ["What if the paper leaks before the exam anyway?", "Then it leaked from the setting room, because no centre can read its copy before the bell. The Leak Hunter can tell: a leaked page in the setters' own question order accuses no centre. The board switches every centre to a backup paper, sealed in advance to a later round, in one signed transaction. We ran exactly this on testnet, 13 minutes before the bell."],
  ["What stops the keypers from colluding?", "Two keypers who pass each other seeds early can each be turned in for half a bond. Two who pass only the decrypted pieces for one paper leave no evidence the contract can check, so the bond does not stop them. What stops them is the second lock: those pieces still open nothing without a centre's own key. Reading a paper early takes 2 keypers and a corrupt centre, and a paper leaked through a centre carries that centre's question order, so the Leak Hunter names it. Keypers from independent institutions raise the bar further."],
  ["Can the exam board read the paper early?", "The board writes the paper, so ZeroHour does not hide it from the board. It removes the readable copy from everyone after the board: the press, transport, and every centre. Splitting the paper across several setters is on the roadmap."],
  ["Why post-quantum?", "The ciphertexts are public weeks in advance and question banks are reused for years. ML-KEM-1024 and ML-DSA-87 keep sealed papers, receipts and slashing evidence safe against a future quantum attacker who records everything today."],
  ["What does a centre need on exam day?", "A key registered on QoreChain and a browser. The centre console checks the ciphertext against the chain, rebuilds the time key from public seeds and decrypts locally."],
  ["Is this running for real?", "Yes, on QoreChain testnet. The contracts, keypers, centres and the demo exam on this site are live, and every number is read from the chain as you watch."],
];

function Faq() {
  return (
    <section className="wrap band faq" aria-labelledby="faq-title">
      <h2 id="faq-title" className="display">Questions exam boards ask</h2>
      <Accordion type="single" collapsible className="mt-6">
        {FAQ.map(([q, a]) => (
          <AccordionItem key={q} value={q}>
            <AccordionTrigger className="py-5 text-[17px] font-semibold">{q}</AccordionTrigger>
            <AccordionContent className="pb-5 text-[16px] leading-relaxed text-[var(--graphite-2)]"><p>{a}</p></AccordionContent>
          </AccordionItem>
        ))}
      </Accordion>
    </section>
  );
}

function Cta() {
  return (
    <section className="cta" aria-labelledby="cta-title">
      <OmrField gap={30} />
      <div className="wrap cta-inner">
        <h2 id="cta-title">Hold a piece of the bell.</h2>
        <p>Run a keyper on QoreChain testnet in about five minutes. Bond 1 QOR, keep your seeds, post them on time.</p>
        <div className="hero-cta">
          <Button asChild size="xl" className="bg-white text-[var(--navy)] hover:bg-white/90"><Link href="/keypers/">Become a keyper</Link></Button>
          <Button asChild size="xl" variant="outline" className="border-white/30 bg-transparent text-white hover:bg-white/10 hover:text-white">
            <a href="https://github.com/Nixon-CSE/zerohour" target="_blank" rel="noreferrer">Read the code</a>
          </Button>
        </div>
      </div>
    </section>
  );
}

// What rises into view on scroll (the hero is already on screen, so it is never hidden).
const REVEAL = [
  "main > section .kicker", "main > section h2.display", "main > section .lead", ".judge-steps > li", ".track > li",
  ".steps > li", ".real-run", ".stack-grid > .stack-card", ".proof", ".lh-result", ".keys", '.locks-band [data-slot="tabs"]',
  '.faq > [data-slot="accordion"]', ".cta-inner > *",
].join(", ");

export default function Landing() {
  useReveal(REVEAL);
  useEffect(() => {
    document.documentElement.classList.add("is-landing");
    return () => document.documentElement.classList.remove("is-landing");
  }, []);
  return (
    <main id="content">
      <Hero />
      <JudgePath />
      <Chain />
      <Locks />
      <Bell />
      <LeakHunter />
      <Stack />
      <Proof />
      <Faq />
      <Cta />
    </main>
  );
}
