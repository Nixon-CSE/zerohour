/** Display names. On-chain and file identifiers stay as they are; people read these. */
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "ZEROHOUR-DEMO-2026-11-15T16:21" -> "Demo exam, 15 Nov 2026" */
export function examTitle(name: string | null | undefined, id?: string): string {
  if (!name) return id ? `Exam ${id.slice(0, 10)}` : "Exam";
  const m = /^ZEROHOUR-([A-Z]+)-(\d{4})-(\d{2})-(\d{2})/.exec(name);
  if (!m) return name;
  const kind = m[1] === "DEMO" ? "Demo exam" : `${m[1][0]}${m[1].slice(1).toLowerCase()} exam`;
  return `${kind}, ${Number(m[4])} ${MONTHS[Number(m[3]) - 1]} ${m[2]}`;
}

/** "centre-pune-17" -> "Pune-17" */
export function centreLabel(name: string): string {
  if (name === "centre-judges") return "Judges' centre";
  const m = /^centre-([a-z]+)-(\d+)$/.exec(name);
  return m ? `${m[1][0].toUpperCase()}${m[1].slice(1)}-${m[2]}` : name.startsWith("0x") ? `${name.slice(0, 8)}…` : name;
}

/**
 * One name per keyper account on every page: K1-K4 are ours (K4 was the bribery test keyper, slashed), OUT is our
 * test outside keyper. Any other account (a real outside keyper) shows the start of its address.
 */
const KEYPER_NAMES: Record<string, string> = {
  "0x104c6d4f856f0e3cbc5c92474bf18ae19b882bc1": "K1",
  "0x17ab3569af1136d8cf22ccc83b22ec73a4fe5bba": "K2",
  "0x2e547ca9a3b7697b1ff8833c0d59d922dbcdab06": "K3",
  "0xb58eb855484f0c347121391f8d92f376899b9a8b": "K4",
  "0xcbc4a6e43012c8e4f51512620a2fa8e5e97e3bf6": "OUT",
};
export const keyperLabel = (address: string): string => KEYPER_NAMES[address.toLowerCase()] ?? `${address.slice(0, 6)}…`;
