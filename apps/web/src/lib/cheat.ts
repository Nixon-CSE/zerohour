/**
 * Try to cheat: ten attacks on the deployed v2 contracts, run as dry runs (eth_call), so nothing is signed, sent
 * or spent. Each must be refused by the contract rule named in `expect`. The arguments come from live chain state
 * (the keypers' next rounds, the chain clock), so the attacks stay meaningful every day. Used by /cheat and by
 * `npm run test:live`.
 */
import { BaseError, ContractFunctionRevertedError, parseAbi, toHex, type Hex } from "viem";
import { ADDR, chainHead, client, keyperRecord, roundTime } from "./chain";

const K1 = "0x104C6d4f856f0e3CbC5c92474BF18AE19b882bc1" as Hex;
const K2 = "0x17aB3569aF1136D8CF22Ccc83b22ec73a4FE5BbA" as Hex;
const K3 = "0x2E547cA9A3b7697b1fF8833c0D59D922dBCdab06" as Hex;
/** Our test outside keyper: registered and bonded, last released round 339, so a round is always past due. */
const K_OUT = "0xcbC4A6E43012C8e4f51512620A2fa8e5E97E3bF6" as Hex;
const PUBLIC_EXAM = "0x53cf9dc20c56b3abec5f0763981dab01f541fdb78cff5bc650c0c9d80e8670b0" as Hex;
const JUDGES_CENTRE = "0x42cAa5806f04b7AE51CFd4A0afB4dC08aeA0a303" as Hex;
/** An address with no keys anywhere: the attacker. */
const ATTACKER = "0x000000000000000000000000000000000000dEaD" as Hex;

const abi = parseAbi([
  "function release(address keyper, uint32 round, bytes32 seed)",
  "function revealReport(address keyper, uint32 round, bytes32 seed, bytes32 salt)",
  "function requestExit(address keyper, bytes pqcSignature)",
  "function reportLeak(bytes32 examId, address centre, bytes32 evidenceHash, uint16 confidenceBps, bytes32 sealedEvidenceRef, bytes hunterSig)",
  "function createExam(bytes32 label, address board, address leakHunter, address[] keypers, uint8 threshold, uint32 roundA, uint32 roundB, bytes32 paperCommitA, bytes32 paperCommitB, bytes32 manifestRoot, bytes boardSig)",
  "function recordOpening(bytes32 examId, address centre, bytes32 paperHash, bytes centreSig)",
  "function addCentre(bytes32 examId, address centre, bytes32 ctHashA, bytes32 ctHashB, bytes32 permCommit, bytes boardSig)",
  "function switchToBackup(bytes32 examId, bytes32 reasonHash, bytes boardSig)",
  "error TooEarly()", "error BadSeed()", "error AlreadyReleased()", "error NoCommitment()", "error BadPqcSignature()",
  "error BadKeyper(address keyper)", "error UnknownCentre()", "error TooLate()", "error NotRegistered()", "error KeyperSlashed_()",
  "error RoundOutOfRange()", "error TooManySteps()", "error NotEarly()", "error RevealWindowOver()", "error ExamExists()", "error NoExam()",
  "error BadParams()", "error CentreExists()", "error NotUnlocked()", "error AlreadyOpened()",
]);

const rand32 = () => toHex(crypto.getRandomValues(new Uint8Array(32)));
/** 4,627 bytes: the size of a real ML-DSA-87 signature, but not one. */
const forgedSig = () => toHex(new Uint8Array(4627).fill(0xab));

type Rec = Awaited<ReturnType<typeof keyperRecord>>;
interface Ctx { now: number; current: number; k1: Rec; k2: Rec; k3: Rec; kOut: Rec }
export interface Attack {
  id: string;
  title: string;
  holds: string;
  expect: string;
  why: string;
  honest: { label: string; tx: string; native?: boolean };
  call: (c: Ctx) => { address: Hex; functionName: string; args: readonly unknown[]; account: Hex };
}

export const ATTACKS: Attack[] = [
  {
    id: "early", title: "Open the next bell early",
    holds: "A guess at the seed for the next round", expect: "TooEarly",
    why: "The registry refuses any seed until chain time passes that round's bell, whoever sends it.",
    honest: { label: "Release at the bell, 20 Nov", tx: "0x5928a65dff0f6724c01c29959139fbba5df098c159f7181d8d0aa8a1b0376e0c" },
    call: (c) => ({ address: ADDR.hourglass, functionName: "release", args: [K2, c.current + 1, rand32()], account: ATTACKER }),
  },
  {
    id: "guess", title: "Guess a seed whose bell has passed",
    holds: "A random 32-byte seed", expect: "BadSeed",
    why: "A seed must hash down to the keyper's committed chain. Without the keyper's secret there are 2^256 guesses.",
    honest: { label: "Keyper #1's real release, 30 Nov", tx: "41F30239C2A179E5C71FDBB706CB12614A7E8C816BDD1DF49F6E5058B5495EC8", native: true },
    call: (c) => {
      const k = [c.k1, c.k2, c.k3, c.kOut].find((x) => x.registered && !x.slashed && roundTime(x, x.nextRound) <= c.now) ?? c.kOut;
      return { address: ADDR.hourglass, functionName: "release", args: [k.address, k.nextRound, rand32()], account: ATTACKER };
    },
  },
  {
    id: "rewrite", title: "Rewrite a seed already published",
    holds: "A different seed for a released round", expect: "AlreadyReleased",
    why: "Released rounds are final. Nobody can swap the key that opened a paper.",
    honest: { label: "Second keyper's release, 20 Nov", tx: "0x6ba7d7b52004115bdc07d82db56b6fac9f96f9b6c07bfb1d235d1724bfd66f2c" },
    call: (c) => ({ address: ADDR.hourglass, functionName: "release", args: [K2, c.k2.nextRound - 1, rand32()], account: ATTACKER }),
  },
  {
    id: "slash", title: "Slash an honest keyper to take its bond",
    holds: "A seed published at the bell", expect: "NoCommitment",
    why: "A report must be committed before the round's bell, so a seed everyone saw at the bell is no evidence.",
    honest: { label: "Real slash of a bribed keyper, 21 Nov", tx: "0xc5ff84e707208048f4f585a7bcfc22cb71895454b1edfdf727e2c4a815576308" },
    call: (c) => ({ address: ADDR.hourglass, functionName: "revealReport", args: [K2, c.k2.nextRound - 1, rand32(), rand32()], account: ATTACKER }),
  },
  {
    id: "exit", title: "Use a stolen classical key to take a keyper's bond",
    holds: "Keyper #1's ECDSA key (handed to the Q-Day Drill bot)", expect: "BadPqcSignature",
    why: "Exit needs an ML-DSA-87 signature, checked by the pqcVerify precompile. A classical key alone cannot produce one.",
    honest: { label: "Keyper #1 still released on drill day", tx: "0xa57f4aa7d22d82254f94de31473e1d31c33cd64193c87708d3cf655d88550799" },
    call: () => ({ address: ADDR.hourglass, functionName: "requestExit", args: [K1, forgedSig()], account: K1 }),
  },
  {
    id: "frame", title: "Frame an exam centre for a leak",
    holds: "A forged Leak Hunter report", expect: "BadPqcSignature",
    why: "Leak reports must carry the Leak Hunter's ML-DSA-87 signature over the exam, the centre and the evidence.",
    honest: { label: "Real signed leak report, 16 Nov", tx: "0xf9ffec970b797e001be19f2a34cefec4cde4b373c07576f575cc2ae09af2d95f" },
    call: () => ({ address: ADDR.exam, functionName: "reportLeak", args: [PUBLIC_EXAM, JUDGES_CENTRE, rand32(), 9999, rand32(), forgedSig()], account: ATTACKER }),
  },
  {
    id: "dup", title: "Fake a 2-of-2 lock with one keyper listed twice",
    holds: "An exam that names keyper #2 twice", expect: "BadKeyper",
    why: "The exam contract checks the keyper set on chain: distinct, registered, not slashed, covering the exam's rounds.",
    honest: { label: "Public exam created, 20 Nov", tx: "0xfc74539776aea4096a77769070516ef1b29bb36cb76f8e529cb9f29c66852ad6" },
    call: (c) => ({
      address: ADDR.exam, functionName: "createExam",
      args: [rand32(), ATTACKER, ATTACKER, [K2, K2], 2, c.current + 20, c.current + 23, rand32(), rand32(), rand32(), forgedSig()], account: ATTACKER,
    }),
  },
  {
    id: "receipt", title: "File an opening receipt for a centre that isn't one",
    holds: "Any address and any paper hash", expect: "UnknownCentre",
    why: "Only centres the board registered for this exam can file receipts, each signed with the centre's ML-DSA-87 key.",
    honest: { label: "Judges' centre receipt, 20 Nov", tx: "0x1f8485a7d93b3a6d25af66fa271a7f547926df5f40b1b4a0bae89f2472234103" },
    call: () => ({ address: ADDR.exam, functionName: "recordOpening", args: [PUBLIC_EXAM, ATTACKER, rand32(), forgedSig()], account: ATTACKER }),
  },
  {
    id: "late-centre", title: "Add a centre after the bell",
    holds: "A centre and ciphertext hashes", expect: "TooLate",
    why: "Centres and their ciphertext hashes are fixed before the bell, so no copy can be swapped in afterwards.",
    honest: { label: "Centre added before the bell, 20 Nov", tx: "0x469107ae5edf60867fb5d5c73b7f176dcadc33f85733a09ec4bc3cb1281176ff" },
    call: () => ({ address: ADDR.exam, functionName: "addCentre", args: [PUBLIC_EXAM, ATTACKER, rand32(), rand32(), rand32(), forgedSig()], account: ATTACKER }),
  },
  {
    id: "swap", title: "Swap in the backup paper after the bell",
    holds: "A switch request", expect: "TooLate",
    why: "The board can retire a leaked paper only before the backup's bell, and only with its ML-DSA-87 signature.",
    honest: { label: "Real switch 14 min before the bell, 21 Nov", tx: "0x40f311b9c1e920d6f0e4f01b2738be6c017935ee8bf254443e99eab3b894cd01" },
    call: () => ({ address: ADDR.exam, functionName: "switchToBackup", args: [PUBLIC_EXAM, rand32(), forgedSig()], account: ATTACKER }),
  },
];

export type Result = { state: "running" } | { state: "refused"; error: string; ms: number } | { state: "accepted"; ms: number } | { state: "failed"; message: string };

export async function context(): Promise<Ctx> {
  const [head, k1, k2, k3, kOut] = await Promise.all([chainHead(), keyperRecord(K1), keyperRecord(K2), keyperRecord(K3), keyperRecord(K_OUT)]);
  return { now: head.time, current: Math.floor((head.time - k2.genesis) / k2.roundSeconds), k1, k2, k3, kOut };
}

export async function attempt(a: Attack, c: Ctx): Promise<Result> {
  const t = performance.now();
  try {
    const { address, functionName, args, account } = a.call(c);
    await client.simulateContract({ address, abi, functionName: functionName as never, args: args as never, account });
    return { state: "accepted", ms: Math.round(performance.now() - t) };
  } catch (e) {
    const ms = Math.round(performance.now() - t);
    const reverted = e instanceof BaseError ? e.walk((x) => x instanceof ContractFunctionRevertedError) : null;
    if (reverted instanceof ContractFunctionRevertedError) {
      const name = reverted.data?.errorName ?? reverted.reason ?? "reverted";
      return { state: "refused", error: name, ms };
    }
    return { state: "failed", message: e instanceof Error ? e.message.split("\n")[0] : String(e) };
  }
}

export const REFUSED_FOR_REAL = [
  { what: "Agent key asks to start withdrawing keyper #1's bond", tx: "7E4308166D58B6E4D982B43F21FD4EBB2A5E8A943D61DC5F2C17B0DA7D95E6A8" },
  { what: "Agent key tries to move 1 QOR", tx: "BEFCD8B03CE3C22BE3848E449A2374A0B88BEAC81E7A4B46C7AA2748E1DCAB12" },
  { what: "Agent key calls a different contract", tx: "01F3A795810353CF37C16287E19F625AED1BE7031FE400016E595A031CEC5186" },
];
export const nativeUrl = (h: string) => `https://api-testnet.qore.host/cosmos/tx/v1beta1/txs/${h}`;
