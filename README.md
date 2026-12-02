# ZeroHour

[![CI](https://github.com/Nixon-CSE/zerohour/actions/workflows/ci.yml/badge.svg)](https://github.com/Nixon-CSE/zerohour/actions/workflows/ci.yml)
[![Keyper liveness](https://github.com/Nixon-CSE/zerohour/actions/workflows/liveness.yml/badge.svg)](https://github.com/Nixon-CSE/zerohour/actions/workflows/liveness.yml)
[![Built on QoreChain](https://build.qorechain.io/badge/zerohour.svg)](https://build.qorechain.io/p/zerohour)

**Exam papers that no printer, courier or exam centre can open before the bell.**
A post-quantum time lock on QoreChain, built for *Build Before Q-Day* (Encrypted Apps).

Live: **https://zerohour-exam.vercel.app** · every number on the site is read from QoreChain testnet and re-checked in your browser.

Demo video (2:30): **https://youtu.be/e4qmHy7fy3g** · every step in it is a real transaction on QoreChain testnet.

---

## Try it in two minutes

1. Open the [Public exam of 20 Nov](https://zerohour-exam.vercel.app/exam/?id=0x53cf9dc20c56b3abec5f0763981dab01f541fdb78cff5bc650c0c9d80e8670b0).
   The bell was at 17:50 UTC; three bonded keypers posted their seeds 12–13 s later.
2. On the **Judges' centre** card press **Open it yourself**, then **Use the judges' key**, then **Open paper**.
   That centre's decryption key is public on purpose ([`deployments/demo/judge-centre.json`](deployments/demo/judge-centre.json)).
   Your browser fetches the public ciphertext, checks it against the hash on chain, rebuilds the time key
   from the keypers' public seeds, and decrypts with the centre's ML-KEM-1024 key. Nothing is sent anywhere.
3. Under the paper it confirms two things: this is **the copy that centre signed for on chain**, and it is
   **exactly the copy rebuilt from the board's public fairness reveal**.
4. Then lock something yourself: [**Seal a message to the next bell**](https://zerohour-exam.vercel.app/seal/).
   Your browser checks each keyper's round key against the root it committed on chain, checks the recipient's
   card against the ML-DSA-87 key the chain holds for it, and seals with ML-KEM-1024, Shamir 2-of-3 and QoreSeal.
   Our keypers release a round every 15 minutes from an always-on server, so the message opens at its bell (and
   "Try to open now" before it shows the lock holding).

## The problem

Paper leaks cancel national exams: millions of students re-sit, months are lost. The leak is rarely the
exam board; it is someone among the thousands who handle the paper between the printer and the hall.
ZeroHour removes the readable paper from all of them until the bell.

## How it works

```
 board ──seals──▶ each centre's copy (its own question + option order)
                   lock 1: time key, Shamir 2-of-3 to the keypers' round-r ML-KEM-1024 keys
                   lock 2: QoreSeal (ML-KEM-1024 + X25519) to that centre's on-chain key
 ciphertexts public weeks ahead ─────────────────────────────────────────────▶ anyone mirrors them
 bell (round r, judged by block time) ──▶ keypers post 32-byte seeds ──▶ lock 1 opens for everyone
 each centre opens lock 2 with its own key ──▶ signs a receipt naming the paper's hash (ML-DSA-87)
 after the exam ──▶ board reveals paper + orders ──▶ anyone rebuilds every copy and checks the receipts
```

| Piece | What it is |
|---|---|
| [`contracts/`](contracts) | `HourglassRegistry` (bonded keypers, hash-chain seeds, commit-reveal slashing) and `ZeroHourExam` (exams, per-centre ciphertext hashes, backup switch, receipts, leak reports, fairness reveal). Every board, centre, keyper and Leak Hunter action is authorised by **ML-DSA-87** through QoreChain's `pqcVerify` precompile; classical keys carry no authority. No owner, no admin. |
| [`packages/hourglass`](packages/hourglass) | The crypto: seed chains, ML-KEM-1024 round keys with Merkle commitments, two-lock sealing, per-centre variants, leak tracing. Runs unchanged in Node and the browser. |
| [`apps/keyper`](apps/keyper) | The keyper daemon. Releases a round only once **chain** time passes it, never leaks a seed through gas estimation, and refuses to run on a chain that does not match its registry record. |
| [`apps/demo`](apps/demo) | Drives every real run below: board, centres, keypers, Leak Hunter, whistleblower. |
| [`apps/web`](apps/web) | The static site and the centre console. No backend. |

### The Leak Hunter (AI)

A leaked paper usually surfaces as a phone photo. Claude Opus 5.5 reads the photo (transcription only, strict
JSON schema; it never sees the centre list). Deterministic code then matches the questions and traces their
order against every centre's copy, and against the setters' master copy. A centre is accused only at ≥ 99%
posterior; a match on the master copy accuses no centre and recommends switching to the backup paper.
Details: [`apps/demo/README.md`](apps/demo/README.md).

## Encrypted Apps requirements, mapped to the code

| Requirement | Where it is met | See it live |
|---|---|---|
| **ML-KEM-1024 encryption** | Each keyper share is encapsulated to that keyper's ML-KEM-1024 round key, and the centre lock is QoreSeal's hybrid ML-KEM-1024 + X25519 ([`packages/hourglass/src/seal.ts`](packages/hourglass/src/seal.ts)) | Every exam ciphertext in `deployments/demo/*/sealed/` |
| **Registered recipient keys** | Centres publish their ML-KEM-1024 key with `MsgRegisterKEMKey`; the board seals only after `resolveRecipient` checks it on chain ([`apps/demo/src/actors.ts`](apps/demo/src/actors.ts), [`e2e.ts`](apps/demo/src/e2e.ts)) | Recipient cards in [`deployments/demo/cards/`](deployments/demo/cards) |
| **ML-DSA key binding** | Recipient cards are hybrid-signed (ECDSA + ML-DSA-87); the seal page verifies the card against the ML-DSA-87 key read live from the `pqcKeyStatus` precompile ([`seal/page.tsx`](apps/web/src/app/(site)/seal/page.tsx)). Every board, centre, keyper and Leak Hunter action on chain is ML-DSA-87 signed and checked by `pqcVerify` ([`contracts/src`](contracts/src)) | [/seal](https://zerohour-exam.vercel.app/seal/) shows the check passing |
| **Client-side encryption and decryption** | Sealing and opening run in the browser: [/seal](https://zerohour-exam.vercel.app/seal/) seals with ML-KEM-1024 + Shamir 2-of-3 + QoreSeal, and both /seal and the centre console decrypt locally; nothing is sent to a server (the site is static) | [/seal](https://zerohour-exam.vercel.app/seal/), [Public exam → Open it yourself](https://zerohour-exam.vercel.app/exam/?id=0x53cf9dc20c56b3abec5f0763981dab01f541fdb78cff5bc650c0c9d80e8670b0) |
| Smart accounts and spending rules | Keyper #1's always-on server holds no recovery phrase. Its owner linked an ed25519 agent key with one spending rule: call only `HourglassRegistry.release` (`0x020908fe`) and move at most 1 uqor, a millionth of a test QOR ([`apps/keyper/src/agent.ts`](apps/keyper/src/agent.ts)) | Agent release [`9D15C69E…`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/9D15C69ED6D69130E04BC24A26BFB0C5BE107E54B2D5A8F9320DFD94DE7588EA); refused by the chain (each is recorded with code 0 but did not execute: the chain's `abstractaccount_execution_failed` event gives the reason): `requestExit` [`7E430816…`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/7E4308166D58B6E4D982B43F21FD4EBB2A5E8A943D61DC5F2C17B0DA7D95E6A8), 1 QOR transfer [`BEFCD8B0…`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/BEFCD8B03CE3C22BE3848E449A2374A0B88BEAC81E7A4B46C7AA2748E1DCAB12), another contract [`01F3A795…`](https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/01F3A795810353CF37C16287E19F625AED1BE7031FE400016E595A031CEC5186) |
| QoreChain platform features | Hybrid-signed native transactions, EVM windows scoped to one contract, `pqcVerify` and `pqcKeyStatus` precompiles, QoreSeal, the Q-Day Drill | [Security page](https://zerohour-exam.vercel.app/security/) |

## Real runs on testnet

| Exam | What it shows |
|---|---|
| [Demo, 15 Nov](https://zerohour-exam.vercel.app/exam/?id=0xe54bb5d08c756ff06bdeb69145566653781d71644beecc8c0c47e3abd6b2b1ed) | The full cycle. Later, a **real iPhone photo** of a leaked page was traced to Pune-17 at posterior 1.0 out of 1,000 centres, and the signed report filed on chain. |
| [Bribery, 21 Nov (v2)](https://zerohour-exam.vercel.app/exam/?id=0x6be0830d95f076da06e0294c2b22d40e86879fe8bbb82c2cccdb1bef970325ae) | A keyper sold its seed 16 min early. One seed opened nothing (locked 1/2); a whistleblower proved it on chain and the keyper's bond was **slashed** (half to the whistleblower, half burned). Its daemon then refused to run, and the exam opened on time without it. First run on v1: [16 Nov](https://zerohour-exam.vercel.app/exam/?id=0x2db24058ffccbd8251cc5cf93396a5d0c4c9dd0a8b6a2379bdfc7b064399c716). |
| [Backup, 21 Nov (v2)](https://zerohour-exam.vercel.app/exam/?id=0x4da31f8134603dfccaaa4fa59a19c4d7f501a47acfd20f407260e476803ed94f) | A page of paper A leaked **before** its bell in the setters' own order. The Leak Hunter accused no centre; the board moved every centre to backup paper B in one signed transaction, 14 min before A's bell; B opened at its own bell for all three centres. First run on v1: [20 Nov](https://zerohour-exam.vercel.app/exam/?id=0x4c518322756d385729bea2e801f332b1b2aba2a7e100d7bc65f71585faae889a). |
| [Public, 20 Nov](https://zerohour-exam.vercel.app/exam/?id=0x53cf9dc20c56b3abec5f0763981dab01f541fdb78cff5bc650c0c9d80e8670b0) | First exam on the audited **v2** contracts, with the judges' centre. Every receipt matches the reveal. |
| [Outside keyper, 21 Nov](https://zerohour-exam.vercel.app/exam/?id=0x7bc70985a00c7ee5e22f067b1bec43162eeb73f6c16be0afa3eaf6542790658b) | 3 of 3, and the third keyper only ever sent the board its **public** round keys with Merkle proofs, each checked against its on-chain root. All three released 7-11 s after the bell. That keyper is a test account we run ourselves; no other team has joined yet. An [earlier attempt](https://zerohour-exam.vercel.app/exam/?id=0x74c361d34ccfddf0f48a4a810c27eaf5ebf10a98658c851b5fe5a84b30bfcfd5) released 6 min late because the one laptop running all three keypers fell asleep: the lock held, but liveness needs keypers on independent machines. |

Each run's transactions are in `deployments/demo/<id>/run.json`. Contract addresses: [`deployments/testnet.json`](deployments/testnet.json).

### Testnet addresses (qorechain-diana, EVM chain id 9800)

| Role | Address |
|---|---|
| HourglassRegistry v2 (keyper bonds, seeds, slashing) | `0xAF59A5e81c0F5D85ec79f3fE6F33Bd8A923fD834` |
| ZeroHourExam v2 (exams, centres, receipts, fairness) | `0x358545bc6d0321705f8944e32560681e788949ad` |
| Exam board (deployed both; no owner on either contract) | `0xe1FD768beFA0516Ef3dBf7bFc80aAC471298F9dA` / `qor1u87hdzl05pgkau7m77lusz4vguff37w66an0x4` |
| Keyper #1, also the Q-Day Drill account | `0x104C6d4f856f0e3CbC5c92474BF18AE19b882bc1` / `qor1zpxx6nu9du8re0zujfr5huv2uxdcs27pw5lyv8` |
| Judges' centre (its key is public on purpose) | `0x42cAa5806f04b7AE51CFd4A0afB4dC08aeA0a303` |

v1 contracts (`0x5CF8…f1AA`, `0x3494…c250`) stay readable with the first runs; why they were replaced is in `deployments/testnet.json`.

The explorer does not verify source, so the exact build is pinned in the repo: [`contracts/foundry.toml`](contracts/foundry.toml)
(solc 0.8.28, EVM `cancun`, `via_ir`, optimizer 200 runs), and every deploy transaction and block is in
[`deployments/testnet.json`](deployments/testnet.json). Check that the deployed contracts are this source:
`cd contracts && forge build && python3 verify-deployed.py` compares the on-chain bytecode with a local build
(identical for both, immutables masked).

## What it does not protect against

- **The exam board.** It writes the paper, so it can read it. ZeroHour removes the paper from everyone after the
  board. Splitting authorship across setters is the next step.
- **Keypers and a centre colluding.** A keyper can hand over its decrypted piece of one paper without leaving
  evidence the contract can check; the bond only catches leaked *seeds*. Reading early still needs the
  threshold of keypers **and** a centre's key, and a paper leaked through a centre carries that centre's order.
  Independent keypers are the real defence; today all three are run by us.
- **One host.** All three keypers run as separate systemd services on one cloud VM (Azure, India South Central). It
  restarts them on failure and at boot, and a scheduled job checks the chain every 30 minutes
  ([Keyper liveness](https://github.com/Nixon-CSE/zerohour/actions/workflows/liveness.yml)) and alerts the maintainer if a bell is missed.
  If that VM goes down, bells wait until it is back; nothing opens early.
- **Testnet scale.** Bonds are 1 test QOR; two real centres plus a judges' centre; 998 of the 1,000 traced
  centres are simulated.

The full threat model is in [THREAT_MODEL.md](THREAT_MODEL.md) and on the [Security page](https://zerohour-exam.vercel.app/security/).
On 20 Nov we audited our own code, proved four contract flaws with tests, and redeployed as v2
([AI_USAGE.md](AI_USAGE.md#the-self-audit-20-nov)).

## Verify and run

Each line starts from the repository root (CI runs the same steps on every push):

```bash
cd contracts && forge install foundry-rs/forge-std@v1.17.0 --no-git   # once: lib/ is not committed
cd contracts && forge test                 # 32 tests: fuzzing, the audit regressions, a re-entrancy attack
cd packages/hourglass && npm i && npm test # 12
cd apps/keyper && npm i && npm test        # 15
cd apps/demo && npm i && npm test          # 8 Leak Hunter tests, no API key needed
cd apps/web && npm i && npm test           # 4: the seal page's capsule and address checks
cd apps/web && npm run test:live           # the ten /cheat attacks against the live contracts (needs network)
cd apps/web && npm i && npm run dev        # the site against live testnet (first ~2 min: snapshot of chain events)
```

Run your own keyper on testnet in about five minutes: [`apps/keyper/README.md`](apps/keyper/README.md).

## Q-Day Drill

The drill account handed its ECDSA key to the organisers' attacker bot on 18 Nov. Nothing was taken:
every action that matters needs its ML-DSA-87 key, and its EVM windows are scoped to the registry.
That account still runs keyper #1.

## Credits

Everything in this repository was written during the fest (from 4 Nov 2026). It builds on these open-source
libraries, kits and templates:

- **QoreChain:** `@qorechain/sdk`, `@qorechain/evm`, `@qorechain/pqc` (ML-DSA-87, ML-KEM-1024) and
  `@qorechain/qoreseal`. The EVM-window helper follows the pattern of the `create-qorechain-dapp` Foundry
  template's `scripts/window.ts`. The `pqcVerify` and `pqcKeyStatus` precompiles are QoreChain's.
- **Contracts:** [Foundry](https://github.com/foundry-rs/foundry) and `forge-std`.
- **Crypto and chain clients:** [`shamir-secret-sharing`](https://github.com/privy-io/shamir-secret-sharing),
  [viem](https://viem.sh), [CosmJS](https://github.com/cosmos/cosmjs) (`@cosmjs/stargate`).
- **Website:** [Next.js](https://nextjs.org), React, Tailwind CSS, [shadcn/ui](https://ui.shadcn.com) on
  Radix UI, lucide-react, three.js with React Three Fiber and drei.
- **Leak Hunter:** Claude (Anthropic) reads the photo through Claude Code or `@anthropic-ai/sdk`; `zod` for the
  output schema.
- **Also:** [@noble/curves](https://github.com/paulmillr/noble-curves) (the keyper's ed25519 agent key),
  class-variance-authority and tw-animate-css (with shadcn/ui), and the Archivo, IBM Plex Mono and Source Serif 4
  fonts (SIL Open Font License, via Google Fonts). QoreSeal uses
  [@qorechain/qoresign](https://www.npmjs.com/package/@qorechain/qoresign) for its recipient cards.

The exam papers in `apps/demo/papers` are original mock questions written for this demo.

## How it was built

One developer with Claude Code. The workflow, what the AI generated, what the human did, and the mistakes
the agent caught in its own work are in [AI_USAGE.md](AI_USAGE.md).

MIT licence.
