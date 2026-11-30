// Live check against QoreChain testnet (needs the network, so it is not part of `npm test`):
//   npm run test:live
// Every attack on /cheat must be refused by exactly the contract rule it names.
import { test } from "node:test";
import assert from "node:assert/strict";
import { ATTACKS, attempt, context } from "../src/lib/cheat.ts";

test("all ten attacks on the live v2 contracts are refused by the expected rule", async () => {
  const c = await context();
  for (const a of ATTACKS) {
    const r = await attempt(a, c);
    console.log(`${a.id.padEnd(12)} ${r.state === "refused" ? r.error : r.state}`);
    assert.equal(r.state, "refused", `${a.title}: ${JSON.stringify(r)}`);
    if (r.state === "refused") assert.equal(r.error, a.expect, a.title);
  }
});
