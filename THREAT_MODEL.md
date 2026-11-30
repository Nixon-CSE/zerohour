# ZeroHour threat model

What ZeroHour protects, from whom, how, and where it stops. Every "live" claim below names the code
that enforces it and, where one exists, the testnet transaction that shows it happening.
Contracts referred to are the audited **v2** ones (`deployments/testnet.json`).

## 1. What we protect

| Asset | Property | Until |
|---|---|---|
| Each centre's question paper | Nobody but the board can read it | The exam bell (round *r* on chain time) |
| The same paper after the bell | Only that centre can read its copy | The fairness reveal after the exam |
| Fairness | Every centre got the same questions, and the copy it opened is the one committed before the exam | Forever (public, re-checkable) |
| Accountability | An early seed costs its keyper the bond; a leaked copy names its centre | Forever |

## 2. Parties and what each is trusted with

| Party | Trusted to | Not trusted to |
|---|---|---|
| Exam board | Write the paper and backup; run the switch and reveal honestly | Nothing below depends on the board keeping the paper secret from *others* |
| Keypers (*n*, threshold *t*) | Fewer than *t* collude; at least *t* are online at the bell | Any single keyper is honest |
| Centres | Guard their own ML-KEM-1024 key | Open anything early, or another centre's copy |
| Printer, courier, strongroom, mirrors | Nothing | They only ever hold ciphertext |
| QoreChain validators | Block timestamps roughly track real time; the PQC precompiles are correct | Anything about paper content |
| Leak Hunter model (Claude) | Transcribe a photo | Accuse anyone: code decides, at ≥ 99% posterior, only on operator request |

## 3. Threats and defences

| # | Threat | Defence | Enforced by | Status |
|---|---|---|---|---|
| T1 | Someone at the press, in transport or in a strongroom copies the paper | They hold ciphertext only. Lock 1 (time) needs *t* keyper seeds that do not exist publicly before the bell; lock 2 needs the centre's key | `packages/hourglass/src/seal.ts` | Live |
| T2 | A centre opens early | Its key opens only lock 2 of its own envelope. `recordOpening` reverts `NotUnlocked` before *t* seeds | `ZeroHourExam.recordOpening`, test `test_nobodyOpensBeforeThreshold` | Live |
| T3 | One keyper leaks its seed early | One seed opens nothing. Anyone holding it commits, then reveals; the contract checks the seed against the keyper's chain and that the commit predates the round, then pays half the bond to the reporter and burns half. Commit binds the reporter, so it cannot be front-run | `HourglassRegistry.revealReport`; tests `test_earlyLeak_isSlashed_reporterPaidHalf`, `test_report_cannotBeFrontRun` | Live: keyper slashed on 16 Nov, tx `0xa5cdae7f…023a` |
| T4 | *t* keypers trade seeds | Every accomplice can turn the others in for half a bond | as T3 | Live |
| T5 | *t* keypers trade **decrypted pieces** for one paper instead of seeds | Not slashable: the contract cannot verify a piece, and any check we could add would let the board (who created the pieces) frame keypers. The defence is lock 2: pieces open nothing without a centre's key, so an early read needs *t* keypers **and** a corrupt centre, and the leaked copy carries that centre's order (T8). Independent keypers raise the bar | Design | Residual risk, stated |
| T6 | A keyper is offline at the bell | Any *t* of *n* open it | `ZeroHourExam.isUnlocked` | Live (2 of 3) |
| T7 | The paper leaks before sealing (setting room) | Only the master copy has the canonical order. The Leak Hunter traces against it and every centre; a master match accuses no centre and recommends the switch. The board moves every centre to backup B (sealed to a later round) in one ML-DSA-87 signed call; the reason on chain is the hash of the published evidence | `apps/demo/src/hunter.ts`, `ZeroHourExam.switchToBackup` | Live: 20 Nov, tx `0x2c4e1503…8d40`, 13 min before the bell |
| T8 | A centre leaks after opening (or before, via T5) | Every centre's copy has its own question and option order. A few questions from a photo name the centre at ≥ 99% posterior; the Leak Hunter files an ML-DSA-87 signed report with sealed evidence | `hunter.ts`, `ZeroHourExam.reportLeak` | Live: real phone photo → Pune-17, tx `0xf9ffec97…d95f` |
| T9 | The board seals a centre something other than the committed paper | Each v2 receipt signs keccak256 of the exact plaintext the centre decrypted. After the reveal anyone rebuilds that copy and compares | `ZeroHourExam.receiptOf`, `apps/web/src/lib/exam.ts verifyFairness` | Live: exam `0x53cf9dc2`, 3/3 receipts match |
| T10 | A ciphertext file is swapped | Each copy's hash is on chain before the exam; console and demo refuse a mismatch | `addCentre`, `sealedFor` | Live |
| T11 | The board seals to an attacker's key | Centre keys are read from QoreChain's KEM registry and bound to the account by a hybrid-signed recipient card | `@qorechain/qoreseal resolveRecipient` | Live |
| T12 | Harvest now, decrypt later | Locks are ML-KEM-1024 (and QoreSeal's ML-KEM-1024 + X25519 hybrid), symmetric layers AES-256-GCM, authority ML-DSA-87. EVM transactions are still ECDSA-signed but carry no authority | All contracts | Live |
| T13 | A seed leaks to the RPC operator before its time (eth_call, gas estimation, a reverted tx) | The daemon gates on the latest block's timestamp, rechecks on a fresh block, verifies the seed locally and never estimates gas with a seed | `apps/keyper/src/schedule.ts`, `daemon.ts` | Live |
| T14 | A keyper's ECDSA key is stolen | ECDSA has no authority: register, exit and withdraw need ML-DSA-87, release needs the seed, and the withdraw recipient is inside the signature. Windows are scoped to the registry | `HourglassRegistry`; test `test_qdayDrill_classicalKeyAloneCannotDrain` | Live: Q-Day Drill 18 Nov, nothing taken from the account that runs keyper #1 |
| T15 | Someone squats an exam id or fakes the threshold with a duplicated keyper | v2 derives the id from (board, label) and rejects duplicate, unregistered, slashed or off-clock keypers | `createExam`, `_checkKeypers`; v2 regression tests | Live |
| T16 | An exited keyper re-registers to replay old signatures | v2 retires a keyper for good on withdrawal | `HourglassRegistry.retired`; v2 regression tests | Live |
| T17 | Prompt injection in a leaked photo steers the Leak Hunter | The model only transcribes; it never sees centres or variants. Matching, tracing and the filing rule are code; framing a centre needs its secret order | `hunter.ts` | Live |
| T19 | A centre operator exposes the account while opening the paper | The console accepts only the centre's decryption key (QoreSeal seed, HKDF-derived and one-way); pasted recovery phrases are refused | `apps/web/src/app/(site)/open/page.tsx`, `npm run demo -- decryption-key` | Live |
| T18 | The exam board leaks the paper itself | Not prevented: the board writes it. Detected if the leak is in the master order (T7); unequal papers are caught by T9 | — | Next: multi-setter sealing |
| T20 | The exam board renders a centre's copy and leaks it to frame that centre | Not prevented: until the fairness reveal the board holds every centre's permutation seed, so it can produce any centre's order. A leak in a centre's order therefore points at that centre **or** the board. The Leak Hunter states the match, never the motive, and filing a report is the operator's decision | — | Next: multi-setter sealing, where no single party holds all the orders |
| T21 | An attacker takes over the always-on keyper server | Keyper #1 runs in agent mode: the server holds a linked ed25519 agent key whose QoreChain spending rule allows only `HourglassRegistry.release` and at most 1 uqor per transaction and per day, plus a low-value relayer. The recovery phrase (funds, ML-DSA-87 exit and withdraw signatures) is offline. The chain refused the agent's `requestExit`, a 1 QOR transfer and a call to another contract: each transaction is recorded with code 0 but did not execute, and its `abstractaccount_execution_failed` event gives the reason | `apps/keyper/src/agent.ts`, `test/agent.test.ts` | Agent release `9D15C69E…88EA`; refusals `7E430816…E6A8`, `BEFCD8B0…AB12`, `01F3A795…5186` |
| T22 | A keyper exits, withdraws its bond, then sells a seed for an exam that still lists it | **Not prevented by the v2 contract:** after `withdraw` the keyper is no longer registered, so a report reverts `NotRegistered`. The board guards it instead: it refuses keypers that have requested exit, and keeps the last bell inside the registry's 1-day exit delay, so a keyper that requests exit after the exam is created cannot withdraw before the bell. The proper fix (a keyper listed in a pending exam cannot complete its exit) needs a v3 registry | `apps/demo/src/e2e.ts` (exam creation) | Found in our 30 Nov audit with a Foundry proof test |
| T23 | Anyone replays a keyper's `requestExit` signature to delay its withdrawal | **Not prevented by the v2 contract:** the exit signature has no nonce, so re-submitting it restarts the 1-day delay. It cannot move funds or slash anyone. It only delays an honest keyper's exit. v3: bind a nonce or refuse a second request | `contracts/src/HourglassRegistry.sol` `requestExit` | Found in our 30 Nov audit with a Foundry proof test |

## 4. Residual risks we accept today

1. **The board can read the paper** (T18). Next step: split authorship so no single setter holds a whole paper.
2. **Piece-trading keypers are not slashable** (T5). Defence is lock 2 plus keyper independence.
3. **All keypers are run by us, and the server holds their seed chains.** A server takeover cannot steal funds or the bond from keyper #1 (T21), but it could leak future seeds: that is what the bond and slashing deter, and why keypers should be independent machines. Keypers #2 and #3 still run in window mode with their phrases on the server, because an agent release costs about 0.065 test QOR (more for a long catch-up) against about 0.007 on a shared window and they release every 15 minutes.
   Independence is the point of a keyper set. The outside-keyper path works end to end
   (exam 0x7bc70985: the board sealed to a keyper from its public key file alone), but that keyper is a test account we
   operate; recruiting keypers from other teams is in progress. Running them on one machine also hurts liveness: in exam
   0x74c361d3 the shared laptop slept and every keyper released 6 minutes after the bell (the lock held; the paper was late).
   Since 25 Nov all three run as separate systemd services on one always-on cloud VM (Azure, India South Central;
   restart on failure, start at boot, secrets in root-only files), so 2-of-3 bells open without the laptop. That
   trades the laptop's liveness problem for a single host and a single operator: still all ours.
4. **Testnet economics.** Bonds are 1 test QOR; a real exam would set bond and threshold far higher.
5. **The beacon is ours.** Since 25 Nov our keypers also release every third round (every 15 minutes) so that
   messages sealed in the browser (/seal) open on time. A message sealed to a round is as safe as that round:
   readable before its time only if a threshold of keypers colludes, and (by design) by anyone holding the
   recipient key after it. The demo recipient is the judges' centre, whose key is public on purpose.
6. **Block time.** Validators collectively choose timestamps; a skew of seconds moves the bell by seconds.
7. **A centre's decryption key is a file on a computer.** The console takes only that key (the 32-byte QoreSeal
   seed), never the account's recovery phrase, and refuses a pasted phrase; the key cannot sign or move funds.
   A real centre would keep it on a hardware device.
8. **Leak tracing is closed-world.** The posterior ranks the candidate set; 998 of the 1,000 traced centres are simulated. A leaker who re-orders questions evades attribution. Only someone holding the permutation seeds before the reveal (the board) could produce another centre's order, so a match names that centre or the board (T20).
9. **Both RPC nodes are QoreChain's.** Until 28 Nov the testnet had one EVM endpoint browsers could use. Since then
   QoreChain has run a second diana node (`evm-testnet-2.qore.host`) with the same state, full log history and CORS.
   The site now falls back to it when the first fails (tested with the first endpoint unreachable). If both are
   down, the site says so and retries. Both nodes are still run by one operator. The keyper daemons use the first
   node: on an RPC error they log it and retry with backoff (up to a minute), so they release as soon as it answers.
   Every check can be re-run from the repo against any node.

## 5. Audit log

| Date | Finding | Result |
|---|---|---|
| 15 Nov | `isUnlocked` ignored seeds revealed by a later release, locking an exam forever | Fixed, redeployed as v1 |
| 20 Nov | Release gas formula too low for long chain walks; daemon retried unchanged | Fixed, regression test from real receipts |
| 20 Nov | Self-audit: re-registration replay, duplicate keypers, squattable ids, one receipt per centre (each proved with a test); overclaims on fairness and collusion | v2 contracts deployed; site wording corrected |
| 30 Nov | Judge-style audit: a keyper cache file stored a live seed while labelled public (never published; now keyed by the anchor, mode 0600); agent-mode native failures retried forever instead of stopping; one bad share blocked opening; agent releases missing from the ledger; exit-then-sell (T22) and exit replay (T23) gaps | Code fixed with tests; T22 guarded by the board; T22 and T23 documented for v3 |

Details: [AI_USAGE.md](AI_USAGE.md#the-self-audit-20-nov).

## 6. Static analysis (`forge build` lints, reviewed 25 Nov)

`forge build` prints 24 lint notes in 8 categories. We reviewed each instead of editing the deployed v2 sources
(any edit would no longer match the audited bytecode on chain).

| Lint | Where | Verdict |
|---|---|---|
| `block-timestamp` (6) | release, report window, exit delay, centre/switch deadlines | **By design.** The bell *is* block time; validators can skew it by seconds (residual risk 6). No value depends on a timestamp beyond that. |
| `unsafe-typecast` (5) | `uint64(block.timestamp …)`, `uint128(msg.value)` | **Safe.** `uint64` seconds overflow in ~585 billion years; a `msg.value` above 2^128 wei (3.4 × 10^20 QOR) cannot exist. |
| `reentrancy-events` (2) | `revealReport`, `withdraw` emit after paying | **Safe.** Both follow checks-effects-interactions: `slashed`/`bond = 0`/`retired` are written before any transfer. `test/Reentrancy.t.sol` re-enters `revealReport` from the reward payment: the second call reverts, the reporter is paid once. |
| `arbitrary-send-eth` (1) | `_send` | **Intended.** The recipient is either the reporter who proved the early seed, the burn address, or the `to` bound inside the keyper's own ML-DSA-87 withdraw signature (`test_withdraw_requiresPqcExitDelayAndBoundRecipient`). |
| `calls-loop`, `require-revert-in-loop` (2 + 2) | `ZeroHourExam` reading keyper records | **Bounded.** `MAX_KEYPERS = 32`, and the call target is the immutable registry. A long loop only costs the exam's own creator. |
| `unused-return` (3) | destructuring `hourglass.keypers(...)` | **Intended.** Only the needed fields of the record are read. |
| `uninitialized-local` (1) | loop counter | **Intended.** Solidity zero-initialises it. |

Dependencies: `npm audit --omit=dev` reports 0 vulnerabilities in all four TypeScript packages (25 Nov).
