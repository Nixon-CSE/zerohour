// Build-time snapshot of every ZeroHourExam + HourglassRegistry event, plus the timestamps of
// the blocks they sit in. The browser trusts nothing here blindly: it uses the snapshot to skip
// re-scanning old blocks, then reads everything newer than `head` straight from the chain.
// Contract state (bonds, nextRound, isUnlocked, ...) is always read live.
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { createPublicClient, fallback, http } from "viem";

const RPC = "https://evm-testnet.qore.host";
const SOURCES = [
  { address: "0xAF59A5e81c0F5D85ec79f3fE6F33Bd8A923fD834", from: 10_434_412n }, // v2 registry
  { address: "0x358545bc6d0321705f8944e32560681e788949ad", from: 10_434_414n }, // v2 exam
  { address: "0x5CF8c43C52483bF09F9a32D07a614250bd60f1AA", from: 10_136_128n },
  { address: "0x3494389A2C3BC5ea6cc0749F23C6a864aEE9c250", from: 10_140_062n },
];
const client = createPublicClient({
  transport: fallback([http(RPC, { retryCount: 3 }), http("https://evm-testnet-2.qore.host", { retryCount: 3 })]),
});

/** Run `jobs` with at most `n` in flight (the RPC rate-limits bursts; one at a time took ~9 minutes). */
async function pool(jobs, n = 8) {
  const out = new Array(jobs.length);
  let i = 0;
  await Promise.all(Array.from({ length: n }, async () => {
    while (i < jobs.length) { const k = i++; out[k] = await jobs[k](); }
  }));
  return out;
}

export async function snapshot(outDir) {
  const head = await client.getBlockNumber();
  const ranges = [];
  for (const s of SOURCES) {
    for (let a = s.from; a <= head; a += 10_000n) ranges.push({ address: s.address, fromBlock: a, toBlock: a + 9_999n > head ? head : a + 9_999n });
  }
  const chunks = await pool(ranges.map((r) => () => client.getLogs(r)));
  const logs = chunks.flat().map((l) => ({ address: l.address, topics: l.topics, data: l.data, blockNumber: l.blockNumber.toString(), transactionHash: l.transactionHash, logIndex: l.logIndex }));
  const nums = [...new Set(logs.map((l) => l.blockNumber))];
  const times = await pool(nums.map((n) => async () => Number((await client.getBlock({ blockNumber: BigInt(n) })).timestamp)));
  const blocks = Object.fromEntries(nums.map((n, k) => [n, times[k]]));
  writeFileSync(resolve(outDir, "logs.json"), JSON.stringify({ head: head.toString(), takenAt: new Date().toISOString(), logs, blocks }));
  return { head, logs: logs.length };
}
