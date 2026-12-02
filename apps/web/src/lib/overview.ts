/** Chain-wide views: every exam on ZeroHourExam, every keyper and every seed release on the registry. */
import { hexToBytes, verifySeedChain } from "@zerohour/hourglass";
import { decodeEventLog, decodeFunctionData, parseAbi, type Hex } from "viem";
import { DEPLOYMENTS, EV, blockTime, client, examAbi, keyperRecord, registryAbi, roundTime, scanLogs, type Deployment, type KeyperRecord } from "./chain";
import { bech32ToEvm } from "./capsule";
import { eq, examIndex } from "./exam";

export interface Release {
  keyper: Hex;
  registry: Hex;
  v: 1 | 2;
  round: number;
  seed: Hex;
  tx: Hex;
  block: bigint;
  time: number; // block timestamp
  unlockAt: number; // the round's unlock time on that keyper's clock
  verified: boolean; // keccak^(round+1)(seed) == anchor, recomputed here
  via?: "agent"; // sent through a smart-account agent key: `tx` is a native QoreChain hash (no EVM log exists)
}

const decode = (l: any) => decodeEventLog({ abi: Object.values(EV), data: l.data, topics: l.topics });

let keyperCache: Promise<{ keypers: KeyperRecord[]; releases: Release[]; slashes: Slash[] }> | null = null;

export interface Slash { keyper: Hex; registry: Hex; v: 1 | 2; round: number; tx: Hex; reporter: Hex; reward: bigint; block: bigint; time: number; unlockAt: number }

/** All keypers ever registered on every contract generation (newest first), with every release timing-checked. */
export function registryState(refresh = false) {
  if (!keyperCache || refresh) {
    keyperCache = (async () => {
      const per = await Promise.all(DEPLOYMENTS.map((d) => oneRegistry(d)));
      return {
        keypers: per.flatMap((p) => p.keypers),
        releases: per.flatMap((p) => p.releases).sort((a, b) => b.time - a.time),
        slashes: per.flatMap((p) => p.slashes),
      };
    })();
    keyperCache.catch(() => (keyperCache = null));
  }
  return keyperCache;
}

async function oneRegistry(dep: Deployment) {
  const logs = await scanLogs(dep.hourglass, dep.fromHourglass, [EV.registered, EV.released, EV.slashed]);
  const addrs = [...new Set(logs.map((l) => (decode(l).args as any).keyper as Hex))];
  const keypers = await Promise.all(addrs.map((a) => keyperRecord(a, dep.hourglass)));
  const byAddr = new Map(keypers.map((k) => [k.address.toLowerCase(), k]));
  const releases: Release[] = [];
  const slashes: Slash[] = [];
  for (const l of logs) {
    const d = decode(l);
    const a = d.args as any;
    const k = byAddr.get(a.keyper.toLowerCase())!;
    const base = { keyper: a.keyper as Hex, registry: dep.hourglass, v: dep.v, tx: l.transactionHash!, block: l.blockNumber!, time: 0 };
    if (d.eventName === "SeedReleased") {
      const round = Number(a.round);
      releases.push({ ...base, round, seed: a.seed, unlockAt: roundTime(k, round), verified: false });
    } else if (d.eventName === "KeyperSlashed") slashes.push({ ...base, round: Number(a.round), reporter: a.reporter, reward: a.reward, unlockAt: roundTime(k, Number(a.round)) });
  }
  // Releases sent through a QoreChain smart account leave no log that eth_getLogs returns; recover them from state.
  const head = await client.getBlockNumber();
  for (const k of keypers) {
    const logged = releases.filter((r) => eq(r.keyper, k.address)).reduce((m, r) => Math.max(m, r.round), -1);
    const viaRest = await agentReleasesViaRest(k, dep, logged).catch(() => null);
    releases.push(...(viaRest ?? (await agentReleases(k, dep, logged, head).catch(() => []))));
  }
  await verifyAll(keypers, releases);
  // An agent release is only counted once its seed is proven (it has no EVM log the contract emitted).
  for (let i = releases.length - 1; i >= 0; i--) if (releases[i].via === "agent" && !releases[i].verified) releases.splice(i, 1);
  await Promise.all([...releases, ...slashes].filter((r) => !r.time).map(async (r) => (r.time = await blockTime(r.block))));
  return { keypers, releases, slashes };
}

/**
 * Re-check every release against its keyper's on-chain anchor, as the contract does: keccak^(round+1)(seed) == anchor.
 * One walk down each keyper's chain (verifySeedChain), cut into slices of ~400 rounds of hashing with a yield to the
 * browser between slices, so scrolling and the hourglass stay smooth even on a phone.
 */
const SLICE = 400;
async function verifyAll(keypers: KeyperRecord[], releases: Release[]) {
  for (const k of keypers) {
    const mine = releases.filter((r) => eq(r.keyper, k.address) && eq(r.registry, k.registry)).sort((a, b) => a.round - b.round);
    let at = { round: -1, seed: hexToBytes(k.anchor) };
    for (let i = 0; i < mine.length; ) {
      let j = i;
      while (j < mine.length && (j === i || mine[j].round - at.round <= SLICE)) j++;
      const slice = mine.slice(i, j);
      const ok = verifySeedChain(at.seed, slice.map((r) => ({ round: r.round, seed: hexToBytes(r.seed) })), at.round);
      slice.forEach((r, n) => {
        r.verified = ok[n];
        if (ok[n]) at = { round: r.round, seed: hexToBytes(r.seed) };
      });
      i = j;
      await new Promise((res) => setTimeout(res, 0));
    }
  }
}

const REST = "https://api-testnet.qore.host";
/** Keypers that release through a smart-account agent key, and the relayer account that submits for them. */
const AGENT_RELAYERS: Record<string, string> = {
  "0x104c6d4f856f0e3cbc5c92474bf18ae19b882bc1": "qor1xmvmg6lsyv9umazuxs89kv7t9ddx685hgj59hq",
};
const releaseAbi = parseAbi(["function release(address keyper, uint32 round, bytes32 seed)"]);
const b64hex = (b: string) => `0x${Array.from(atob(b), (c) => c.charCodeAt(0).toString(16).padStart(2, "0")).join("")}` as Hex;

/**
 * Fast path: one REST query for the relayer's transactions. A release counts only if the transaction succeeded
 * (code 0, no abstractaccount_execution_failed event), called `release` on this registry from this keyper's account,
 * and its seed hashes down to the keyper's on-chain anchor. Returns null if REST is unreachable (use the slow path).
 */
async function agentReleasesViaRest(k: KeyperRecord, dep: Deployment, lastLogged: number): Promise<Release[] | null> {
  const relayer = AGENT_RELAYERS[k.address.toLowerCase()];
  if (!relayer) return k.nextRound - 1 > lastLogged ? null : [];
  const q = encodeURIComponent(`message.sender='${relayer}'`);
  const r = await fetch(`${REST}/cosmos/tx/v1beta1/txs?query=${q}&order_by=ORDER_BY_DESC&pagination.limit=100`).then((x) => x.json());
  if (!Array.isArray(r?.tx_responses)) return null;
  const out: Release[] = [];
  for (const t of r.tx_responses) {
    if (t.code !== 0 || (t.events ?? []).some((e: { type: string }) => e.type === "abstractaccount_execution_failed")) continue;
    for (const m of t.tx?.body?.messages ?? []) {
      if (!m["@type"]?.endsWith("MsgExecuteEVM") || !eq(m.to ?? "", k.registry) || !m.account || !eq(bech32ToEvm(m.account), k.address) || !m.data) continue;
      const { functionName, args } = decodeFunctionData({ abi: releaseAbi, data: b64hex(m.data) });
      if (functionName !== "release" || !eq(args[0], k.address) || args[1] <= lastLogged) continue;
      const round = args[1];
      out.push({ keyper: k.address, registry: k.registry, v: dep.v, round, seed: args[2], block: BigInt(t.height), time: Math.floor(Date.parse(t.timestamp) / 1000), via: "agent", tx: t.txhash as Hex, unlockAt: roundTime(k, round), verified: false });
    }
  }
  return out;
}
const nextRoundAt = async (k: KeyperRecord, block: bigint) =>
  (await client.readContract({ address: k.registry, abi: registryAbi, functionName: "keypers", args: [k.address], blockNumber: block }))[5];

/**
 * Keyper #1 releases through a smart-account agent key (MsgExecuteEVM). Those calls change the registry's state
 * (nextRound, seedOf) but QoreChain does not index their EVM logs, so a log scan misses them. For each gap between
 * the last logged release and the keyper's on-chain nextRound: binary-search the block where nextRound changed,
 * read the seed from seedOf (and re-check it against the anchor), and find the native transaction at that height.
 */
async function agentReleases(k: KeyperRecord, dep: Deployment, lastLogged: number, head: bigint): Promise<Release[]> {
  const out: Release[] = [];
  let next = k.nextRound;
  let hi = head;
  for (let n = 0; n < 8 && next - 1 > lastLogged; n++) {
    let lo = dep.fromHourglass;
    // Lowest block whose state has nextRound >= next (nextRound never decreases).
    while (lo < hi) {
      const mid = (lo + hi) / 2n;
      if ((await nextRoundAt(k, mid)) >= next) hi = mid;
      else lo = mid + 1n;
    }
    const block = hi;
    const round = next - 1;
    const seed = (await client.readContract({ address: k.registry, abi: registryAbi, functionName: "seedOf", args: [k.address, round] })) as Hex;
    out.push({
      keyper: k.address, registry: k.registry, v: dep.v, round, seed, block, time: 0, via: "agent",
      tx: ((await nativeTxAt(block, k)) ?? "") as Hex,
      unlockAt: roundTime(k, round),
      verified: false, // set by verifyAll
    });
    next = await nextRoundAt(k, block - 1n);
    hi = block - 1n;
  }
  return out;
}

/** The MsgExecuteEVM at `height` that called the registry from keyper `k`'s account (REST, CORS-enabled since 28 Nov). */
async function nativeTxAt(height: bigint, k: KeyperRecord): Promise<string | null> {
  const r = await fetch(`${REST}/cosmos/tx/v1beta1/txs?query=tx.height%3D${height}`).then((x) => x.json()).catch(() => null);
  for (const t of r?.tx_responses ?? []) {
    for (const m of t.tx?.body?.messages ?? []) {
      if (m["@type"]?.endsWith("MsgExecuteEVM") && eq(m.to ?? "", k.registry) && m.account && eq(bech32ToEvm(m.account), k.address)) return t.txhash;
    }
  }
  return null;
}

export interface ExamSummary {
  id: Hex;
  v: 1 | 2;
  name: string | null;
  board: Hex;
  round: number;
  usingBackup: boolean;
  threshold: number;
  keypers: KeyperRecord[];
  unlockAt: number;
  unlocked: boolean;
  revealed: boolean;
  centres: number;
  createdBlock: bigint;
}

export async function allExams(): Promise<ExamSummary[]> {
  const index = await examIndex();
  const per = await Promise.all(DEPLOYMENTS.map(async (dep) => {
    const logs = await scanLogs(dep.exam, dep.fromExam, [EV.examCreated]);
    return Promise.all(
      logs.map(async (l) => {
        const id = (decode(l).args as any).examId as Hex;
        const [e, unlocked, centres] = await Promise.all([
          client.readContract({ address: dep.exam, abi: examAbi, functionName: "getExam", args: [id] }),
          client.readContract({ address: dep.exam, abi: examAbi, functionName: "isUnlocked", args: [id] }),
          client.readContract({ address: dep.exam, abi: examAbi, functionName: "getCentres", args: [id] }),
        ]);
        const keypers = await Promise.all(e.keypers.map((k) => keyperRecord(k, dep.hourglass)));
        const round = e.usingBackup ? e.roundB : e.roundA;
        return {
          id, v: dep.v, name: index.find((x) => eq(x.examId, id))?.exam ?? null, board: e.board, round, usingBackup: e.usingBackup,
          threshold: e.threshold, keypers, unlockAt: roundTime(keypers[0], round), unlocked, revealed: e.revealed,
          centres: centres.length, createdBlock: l.blockNumber!,
        };
      }),
    );
  }));
  return per.flat().sort((a, b) => b.unlockAt - a.unlockAt);
}

/** First release that made round `r` public for keyper `k` (a later round reveals earlier ones). */
export const revealOf = (rel: Release[], k: string, r: number, registry?: string) =>
  rel.filter((x) => eq(x.keyper, k) && (!registry || eq(x.registry, registry)) && x.round >= r).sort((a, b) => a.time - b.time)[0];
