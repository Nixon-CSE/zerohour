/**
 * Keyper seed chains and round keys.
 *
 *   seed[N] = random 32 bytes (the keyper's only long-term secret)
 *   seed[r-1] = keccak256(seed[r])            (backward hash chain)
 *   anchor  = keccak256(seed[0])              (committed on chain in HourglassRegistry)
 *   round key r = ML-KEM-1024.keygen(SHAKE256(seed[r], 64))
 *
 * Publishing seed[r] reveals every earlier round's seed and key, but nothing about later
 * rounds — so a release is final, compact (32 bytes) and verifiable by anyone.
 */
import { mlkem1024, shake256 } from "@qorechain/pqc";
import { bytesToHex as vBytesToHex, hexToBytes as vHexToBytes, keccak256 } from "viem";

// Browser-safe (no Buffer): the same code runs in the keyper daemon and in the centre console.
export const hexToBytes = (h: string): Uint8Array => vHexToBytes((h.startsWith("0x") ? h : `0x${h}`) as `0x${string}`);
export const bytesToHex = (b: Uint8Array): `0x${string}` => vBytesToHex(b);
export const bytesEqual = (a: Uint8Array, b: Uint8Array): boolean => a.length === b.length && a.every((x, i) => x === b[i]);
export const k256 = (b: Uint8Array): Uint8Array => hexToBytes(keccak256(b));

/** Seed for round `r` from the chain top (walks maxRound - r steps). */
export function seedAt(top: Uint8Array, maxRound: number, r: number): Uint8Array {
  if (r < 0 || r > maxRound) throw new RangeError(`round ${r} outside 0..${maxRound}`);
  let s = top;
  for (let i = maxRound; i > r; i--) s = k256(s);
  return s;
}

export function anchorOf(top: Uint8Array, maxRound: number): Uint8Array {
  return k256(seedAt(top, maxRound, 0));
}

/** Same check the contract runs: keccak^(round+1)(seed) == anchor. */
export function verifySeed(seed: Uint8Array, round: number, anchor: Uint8Array): boolean {
  let h = seed;
  for (let i = 0; i <= round; i++) h = k256(h);
  return bytesEqual(h, anchor);
}

/**
 * verifySeed for many releases of one keyper, in a single walk of the chain. Same answer for every item, but the
 * cost is the highest round instead of the sum of all rounds: sorted by round, each seed only has to hash down to
 * the last seed already proven (the anchor acts as round -1). With 15-minute beacon rounds a keyper has thousands
 * of releases, and checking each one against the anchor separately took ~40 s of CPU in the browser.
 *
 * To resume (and verify in slices), pass a seed already proven by this function as `anchor` with its round as
 * `anchorRound`; only releases after that round can then be proven.
 */
export function verifySeedChain(anchor: Uint8Array, releases: readonly { round: number; seed: Uint8Array }[], anchorRound = -1): boolean[] {
  const ok = releases.map(() => false);
  const order = releases.map((_, i) => i).sort((a, b) => releases[a].round - releases[b].round);
  let provenRound = anchorRound;
  let proven = anchor;
  for (const i of order) {
    const { round, seed } = releases[i];
    if (!Number.isSafeInteger(round) || round < 0 || round < provenRound) continue;
    let h = seed;
    for (let r = round; r > provenRound; r--) h = k256(h);
    if (bytesEqual(h, proven)) {
      ok[i] = true;
      provenRound = round;
      proven = seed;
    }
  }
  return ok;
}

export function roundKeypair(seed: Uint8Array): { publicKey: Uint8Array; secretKey: Uint8Array } {
  return mlkem1024.keygen(shake256(seed, 64));
}

/** Binary keccak Merkle tree over keccak256(publicKey) leaves (odd node paired with itself). */
export function merkleRoot(leaves: Uint8Array[]): Uint8Array {
  if (leaves.length === 0) throw new Error("no leaves");
  let level = leaves;
  while (level.length > 1) {
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) next.push(k256(new Uint8Array([...level[i], ...(level[i + 1] ?? level[i])])));
    level = next;
  }
  return level[0];
}

export function merkleProof(leaves: Uint8Array[], index: number): Uint8Array[] {
  const proof: Uint8Array[] = [];
  let level = leaves;
  let i = index;
  while (level.length > 1) {
    proof.push(level[i ^ 1] ?? level[i]);
    const next: Uint8Array[] = [];
    for (let j = 0; j < level.length; j += 2) next.push(k256(new Uint8Array([...level[j], ...(level[j + 1] ?? level[j])])));
    level = next;
    i >>= 1;
  }
  return proof;
}

/** Every level of the tree, built once (leaves first, root last). */
export function merkleLevels(leaves: Uint8Array[]): Uint8Array[][] {
  if (leaves.length === 0) throw new Error("no leaves");
  const levels = [leaves];
  while (levels[levels.length - 1].length > 1) {
    const level = levels[levels.length - 1];
    const next: Uint8Array[] = [];
    for (let i = 0; i < level.length; i += 2) {
      const l = level[i], r = level[i + 1] ?? level[i];
      const both = new Uint8Array(l.length + r.length);
      both.set(l); both.set(r, l.length);
      next.push(k256(both));
    }
    levels.push(next);
  }
  return levels;
}

/** Same proof as merkleProof(), read from prebuilt levels: O(log n) instead of rebuilding the tree. */
export function proofFromLevels(levels: Uint8Array[][], index: number): Uint8Array[] {
  const proof: Uint8Array[] = [];
  let i = index;
  for (let d = 0; d < levels.length - 1; d++) {
    proof.push(levels[d][i ^ 1] ?? levels[d][i]);
    i >>= 1;
  }
  return proof;
}

export function verifyMerkle(leaf: Uint8Array, index: number, proof: Uint8Array[], root: Uint8Array): boolean {
  let h = leaf;
  let i = index;
  for (const sib of proof) {
    h = i & 1 ? k256(new Uint8Array([...sib, ...h])) : k256(new Uint8Array([...h, ...sib]));
    i >>= 1;
  }
  return bytesEqual(h, root);
}

export const pkLeaf = (publicKey: Uint8Array): Uint8Array => k256(publicKey);
