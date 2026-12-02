import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { generateSealKeys, recipientOf } from "@qorechain/qoreseal";
import {
  anchorOf, merkleProof, merkleRoot, pkLeaf, roundKeypair, seedAt, verifyMerkle, verifySeed, verifySeedChain,
  openPaper, sealPaper, sealedHash,
  makeVariant, traceLeak, isFairVariant, k256, type Paper, type Observation,
} from "../src/index.ts";

const rand = (n: number) => crypto.getRandomValues(new Uint8Array(n));
// Fixed per-centre permutation seeds for the leak-tracing tests, so CI gives the same answer on every run.
const fixedSeed = (label: string) => new Uint8Array(createHash("sha256").update(`zerohour-test:${label}`).digest());

// ---------------------------------------------------------------- chain
test("seed chain: released seeds verify against the anchor; later seeds stay hidden", () => {
  const top = rand(32);
  const N = 50;
  const anchor = anchorOf(top, N);
  for (const r of [0, 7, 49, 50]) assert.ok(verifySeed(seedAt(top, N, r), r, anchor));
  assert.ok(!verifySeed(seedAt(top, N, 8), 7, anchor), "seed of round 8 must not pass as round 7");
  assert.ok(!verifySeed(rand(32), 7, anchor));
});

test("seed chain: verifying many releases at once agrees with verifySeed on each, in one walk", () => {
  const top = rand(32);
  const N = 60;
  const anchor = anchorOf(top, N);
  // unsorted, with a duplicate, a seed released under the wrong round, a forged seed, and a valid seed after the bad ones
  const items = [
    { round: 20, seed: seedAt(top, N, 20) },
    { round: 3, seed: seedAt(top, N, 3) },
    { round: 7, seed: seedAt(top, N, 8) }, // round 8's seed claimed as round 7
    { round: 20, seed: seedAt(top, N, 20) },
    { round: 31, seed: rand(32) },
    { round: 0, seed: seedAt(top, N, 0) },
    { round: 45, seed: seedAt(top, N, 45) },
    { round: 60, seed: seedAt(top, N, 60) },
  ];
  assert.deepEqual(verifySeedChain(anchor, items), items.map((x) => verifySeed(x.seed, x.round, anchor)));
  assert.deepEqual(verifySeedChain(anchor, items), [true, true, false, true, false, true, true, true]);
  assert.deepEqual(verifySeedChain(anchor, []), []);
  assert.deepEqual(verifySeedChain(rand(32), items.slice(0, 2)), [false, false], "wrong anchor verifies nothing");
  // resuming from a seed already proven at round 20 gives the same answers for the later rounds
  const later = items.filter((x) => x.round > 20);
  assert.deepEqual(verifySeedChain(seedAt(top, N, 20), later, 20), later.map((x) => verifySeed(x.seed, x.round, anchor)));
  assert.deepEqual(verifySeedChain(seedAt(top, N, 21), later.slice(0, 1), 20), [false], "a start that is not the real round-20 seed proves nothing");
});

test("seed chain: verifying 3,000 rounds of releases costs one walk, not one walk per release", () => {
  const top = rand(32);
  const N = 3000;
  const anchor = anchorOf(top, N);
  const items: { round: number; seed: Uint8Array }[] = [];
  let s: Uint8Array = top; // seed[N]; each hash steps one round down
  for (let r = N; r >= 0; r--, s = k256(s)) if (r % 3 === 0) items.push({ round: r, seed: s });
  const t = performance.now();
  const ok = verifySeedChain(anchor, items);
  const ms = performance.now() - t;
  assert.equal(ok.filter(Boolean).length, items.length);
  assert.ok(ms < 1500, `took ${ms.toFixed(0)} ms for ${items.length} releases`); // per-release verifySeed would take ~15 s
});

test("round public keys commit to a Merkle root with verifiable proofs", () => {
  const top = rand(32);
  const N = 12;
  const leaves = Array.from({ length: N + 1 }, (_, r) => pkLeaf(roundKeypair(seedAt(top, N, r)).publicKey));
  const root = merkleRoot(leaves);
  for (const i of [0, 5, 12]) assert.ok(verifyMerkle(leaves[i], i, merkleProof(leaves, i), root));
  assert.ok(!verifyMerkle(leaves[4], 5, merkleProof(leaves, 5), root));
});

// ---------------------------------------------------------------- sealing
async function sealedFixture() {
  const N = 20, ROUND = 9;
  const keypers = Array.from({ length: 5 }, (_, i) => ({ address: `0x${String(i + 1).padStart(40, "0")}`, top: rand(32) }));
  const centre = generateSealKeys();
  const paper = new TextEncoder().encode(JSON.stringify({ q1: "Which organelle is the powerhouse of the cell?" }));
  const sealed = await sealPaper({
    plaintext: paper,
    chainId: "qorechain-diana",
    round: ROUND,
    threshold: 3,
    keypers: keypers.map((k) => ({ keyper: k.address, publicKey: roundKeypair(seedAt(k.top, N, ROUND)).publicKey })),
    recipient: recipientOf(centre),
  });
  const seed = (i: number) => seedAt(keypers[i].top, N, ROUND);
  return { keypers, centre, paper, sealed, seed, N, ROUND };
}

test("opens with 3 of 5 released seeds + the centre's keys", async () => {
  const f = await sealedFixture();
  const out = await openPaper(f.sealed, { [f.keypers[0].address]: f.seed(0), [f.keypers[2].address]: f.seed(2), [f.keypers[4].address]: f.seed(4) }, f.centre);
  assert.deepEqual(out, f.paper);
  assert.match(sealedHash(f.sealed), /^0x[0-9a-f]{64}$/);
});

test("stays locked with only 2 of 5 seeds", async () => {
  const f = await sealedFixture();
  await assert.rejects(openPaper(f.sealed, { [f.keypers[0].address]: f.seed(0), [f.keypers[1].address]: f.seed(1) }, f.centre), /locked: 2\/3/);
});

test("one keyper's bad seed does not block the others: 3 good of 5 still open it", async () => {
  const f = await sealedFixture();
  // Keyper 0's released seed does not open its share (as if its committed round keys did not match its seeds).
  const seeds = { [f.keypers[0].address]: rand(32), ...Object.fromEntries([1, 2, 3].map((i) => [f.keypers[i].address, f.seed(i)])) };
  assert.deepEqual(await openPaper(f.sealed, seeds, f.centre), f.paper);
  // With only 2 good seeds it stays locked, and says one released seed did not open its share.
  const two = { [f.keypers[0].address]: rand(32), [f.keypers[1].address]: f.seed(1), [f.keypers[2].address]: f.seed(2) };
  await assert.rejects(openPaper(f.sealed, two, f.centre), /locked: 2\/3 .*1 released seed did not open its share/);
});

test("a different centre cannot open it even after the bell", async () => {
  const f = await sealedFixture();
  const seeds = Object.fromEntries([0, 1, 2].map((i) => [f.keypers[i].address, f.seed(i)]));
  await assert.rejects(openPaper(f.sealed, seeds, generateSealKeys()));
});

test("seeds of a different round do not open it", async () => {
  const f = await sealedFixture();
  const seeds = Object.fromEntries([0, 1, 2].map((i) => [f.keypers[i].address, seedAt(f.keypers[i].top, f.N, f.ROUND - 1)]));
  await assert.rejects(openPaper(f.sealed, seeds, f.centre));
});

test("tampering with the header (round) breaks authentication", async () => {
  const f = await sealedFixture();
  const seeds = Object.fromEntries([0, 1, 2].map((i) => [f.keypers[i].address, f.seed(i)]));
  await assert.rejects(openPaper({ ...f.sealed, round: f.ROUND + 1 }, seeds, f.centre));
});

// ---------------------------------------------------------------- variants & leak tracing
function demoPaper(n = 30): Paper {
  return {
    title: "Mock NEET — Biology",
    questions: Array.from({ length: n }, (_, i) => ({
      id: `Q${i + 1}`,
      text: `Question ${i + 1}`,
      options: [`A${i}`, `B${i}`, `C${i}`, `D${i}`],
      answer: i % 4,
    })),
  };
}

test("variants are deterministic, distinct per centre, and provably fair", () => {
  const paper = demoPaper();
  const seed = rand(32);
  const v1 = makeVariant(paper, "C1", seed);
  const v1again = makeVariant(paper, "C1", seed);
  const v2 = makeVariant(paper, "C2", rand(32));
  assert.deepEqual(v1.order, v1again.order);
  assert.notDeepEqual(v1.order, v2.order);
  assert.ok(isFairVariant(paper, v1) && isFairVariant(paper, v2));
  const tampered = structuredClone(v1);
  tampered.paper.questions[0].answer = (tampered.paper.questions[0].answer + 1) % 4;
  assert.ok(!isFairVariant(paper, tampered));
});

// With fresh random seeds this result is statistical. Measured over 150 random draws of 1000 centres, the
// culprit ranked first every time, and its posterior was above 0.99 in 146 draws (lowest 0.982). Random seeds
// made CI fail about 1 run in 40, so the seeds are fixed here.
test("a leaked 12-letter answer key (with one typo) identifies 1 centre out of 1000", () => {
  const paper = demoPaper(180);
  const variants = Array.from({ length: 1000 }, (_, i) => makeVariant(paper, `centre-${i}`, fixedSeed(`centre-${i}`)));
  const culprit = variants[417];
  const obs: Observation[] = Array.from({ length: 12 }, (_, p) => ({ position: p, answerLetter: culprit.answerKey[p] }));
  obs[3].answerLetter = culprit.answerKey[3] === "A" ? "B" : "A"; // OCR/typo noise
  const [top] = traceLeak(variants, obs);
  assert.equal(top.centre, "centre-417");
  assert.ok(top.posterior > 0.99, `posterior ${top.posterior}`);
});

test("a leaked photo of 4 questions (order + first option) identifies the centre", () => {
  const paper = demoPaper(180);
  const variants = Array.from({ length: 1000 }, (_, i) => makeVariant(paper, `centre-${i}`, fixedSeed(`centre-${i}`)));
  const culprit = variants[17];
  const obs: Observation[] = [0, 1, 2, 3].map((p) => ({
    position: p,
    questionId: culprit.paper.questions[p].id,
    firstOption: culprit.paper.questions[p].options[0],
  }));
  const [top] = traceLeak(variants, obs);
  assert.equal(top.centre, "centre-17");
  assert.ok(top.posterior > 0.999);
});

test("merkleLevels + proofFromLevels give exactly merkleProof's proofs and root", async () => {
  const { merkleLevels, proofFromLevels, merkleProof, merkleRoot, verifyMerkle, k256 } = await import("../src/chain.ts");
  for (const n of [1, 2, 7, 33]) {
    const leaves = Array.from({ length: n }, (_, i) => k256(new Uint8Array([i, n])));
    const levels = merkleLevels(leaves);
    const root = merkleRoot(leaves);
    assert.deepEqual(levels.at(-1)![0], root);
    for (let i = 0; i < n; i++) {
      assert.deepEqual(proofFromLevels(levels, i), merkleProof(leaves, i));
      assert.ok(verifyMerkle(leaves[i], i, proofFromLevels(levels, i), root));
    }
  }
});

