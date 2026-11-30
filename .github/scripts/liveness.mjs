// Keyper liveness check, run every 30 minutes by .github/workflows/liveness.yml (and by hand: node .github/scripts/liveness.mjs).
// Reads QoreChain testnet directly, with no dependencies and no secrets. It fails (and GitHub emails the maintainer) when:
//   - a beacon keyper (#2, #3) missed the latest 15-minute bell that is more than 3 minutes old,
//   - keyper #1 (heartbeat once a day, agent mode) is more than a day and an hour behind,
//   - any keyper is slashed or unregistered,
//   - a keyper or the agent's relayer is low on test QOR,
//   - the website does not answer.
import { appendFileSync } from "node:fs";

const RPCS = ["https://evm-testnet.qore.host", "https://evm-testnet-2.qore.host"];
const SITE = "https://zerohour-exam.vercel.app/";
const REGISTRY = "0xAF59A5e81c0F5D85ec79f3fE6F33Bd8A923fD834";
const KEYPERS = [
  { name: "Keyper #1 (agent key, daily heartbeat)", address: "0x104C6d4f856f0e3CbC5c92474BF18AE19b882bc1", beaconEvery: 0, minQor: 0.5 },
  { name: "Keyper #2 (15-minute beacon)", address: "0x17aB3569aF1136D8CF22Ccc83b22ec73a4FE5BbA", beaconEvery: 3, minQor: 3 },
  { name: "Keyper #3 (15-minute beacon)", address: "0x2E547cA9A3b7697b1fF8833c0D59D922dBCdab06", beaconEvery: 3, minQor: 3 },
];
const RELAYER = { name: "Keyper #1's fee relayer", address: "0x36d9b46bf0230bcdf45c340e5b33cb2b5a6d1e97", minQor: 0.3 };
const HEARTBEAT_ROUNDS = 288; // the daemon's default: one release a day
const GRACE_SECONDS = 180; // a release normally lands ~10 s after the bell

async function rpc(method, params) {
  let last;
  for (const url of RPCS) {
    try {
      const r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), signal: AbortSignal.timeout(15_000) });
      const j = await r.json();
      if (j.error) throw new Error(`${method}: ${j.error.message}`);
      return j.result;
    } catch (e) {
      last = e;
    }
  }
  throw last;
}

const word = (hex, i) => BigInt("0x" + hex.slice(2 + 64 * i, 2 + 64 * (i + 1)));
async function keyper(address) {
  // keypers(address) -> (anchor, pkRoot, genesis, roundSeconds, maxRound, nextRound, lastHash, bond, exitAt, slashed, registered)
  const out = await rpc("eth_call", [{ to: REGISTRY, data: "0x97652527" + address.slice(2).toLowerCase().padStart(64, "0") }, "latest"]);
  return { genesis: Number(word(out, 2)), roundSeconds: Number(word(out, 3)), nextRound: Number(word(out, 5)), exitAt: Number(word(out, 8)), slashed: word(out, 9) === 1n, registered: word(out, 10) === 1n };
}
const qor = async (address) => Number(BigInt(await rpc("eth_getBalance", [address, "latest"])) / 10n ** 12n) / 1e6;

const rows = [];
let failed = 0;
const check = (what, ok, detail) => { rows.push(`| ${ok ? "✅" : "❌"} | ${what} | ${detail} |`); if (!ok) failed++; };

const head = await rpc("eth_getBlockByNumber", ["latest", false]);
const now = Number(BigInt(head.timestamp));
check("QoreChain testnet answers", true, `block ${Number(BigInt(head.number)).toLocaleString("en")} at ${new Date(now * 1000).toISOString()}`);

for (const k of KEYPERS) {
  const r = await keyper(k.address);
  const current = Math.floor((now - r.genesis) / r.roundSeconds);
  const time = (round) => r.genesis + round * r.roundSeconds;
  check(`${k.name}: bonded`, r.registered && !r.slashed && r.exitAt === 0, r.slashed ? "SLASHED" : !r.registered ? "not registered" : r.exitAt ? "exit requested" : "registered, bond held");
  if (k.beaconEvery) {
    let due = current - (current % k.beaconEvery);
    if (time(due) > now - GRACE_SECONDS) due -= k.beaconEvery;
    check(`${k.name}: released the last bell`, r.nextRound > due, `bell round ${due} (${new Date(time(due) * 1000).toISOString().slice(11, 16)} UTC); released through round ${r.nextRound - 1}`);
  } else {
    const behind = current - (r.nextRound - 1);
    check(`${k.name}: heartbeat`, behind <= HEARTBEAT_ROUNDS + 12, `last released round ${r.nextRound - 1}, ${behind} rounds (${(behind * r.roundSeconds / 3600).toFixed(1)} h) ago`);
  }
  const bal = await qor(k.address);
  check(`${k.name}: funds`, bal >= k.minQor, `${bal.toFixed(2)} test QOR (floor ${k.minQor})`);
}
const rb = await qor(RELAYER.address);
check(`${RELAYER.name}: funds`, rb >= RELAYER.minQor, `${rb.toFixed(2)} test QOR (floor ${RELAYER.minQor})`);

const site = await fetch(SITE, { signal: AbortSignal.timeout(20_000) }).then((r) => r.status).catch((e) => String(e));
check("Website answers", site === 200, `${SITE} → ${site}`);

const report = [`### Keyper liveness, ${new Date().toISOString().slice(0, 16)} UTC`, "", "| | Check | Detail |", "|---|---|---|", ...rows, ""].join("\n");
console.log(report);
if (process.env.GITHUB_STEP_SUMMARY) appendFileSync(process.env.GITHUB_STEP_SUMMARY, report + "\n");
if (failed) {
  console.error(`${failed} check(s) failed`);
  process.exit(1);
}
