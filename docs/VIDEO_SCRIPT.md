# ZeroHour demo video: script and shot list

**Length: 2:55 (hard limit 3:00).** Screen recording at 1920×1080, browser zoom 110%, light theme.
Every shot is the live site, a real testnet transaction or a real terminal run. No mock-ups.
The voice-over is about 350 words in plain sentences. At a calm 140 words per minute that is about 2:30 spoken,
which leaves room for the clicks.

## Before recording

- **Seal the capsule for shot 4 first.** Bells ring every 15 minutes, at :05, :20, :35 and :50 UTC. About
  10 minutes before a bell, open [/seal](https://zerohour-exam.vercel.app/seal/) and seal a message. Record the
  sealing, and the "Try to open now" refusal. After the bell, record the same capsule opening. Then cut the two
  halves together.
- Close other tabs and clear the browser cache once, so pages load fresh. Set the terminal font to 18 pt.
  Open every URL below in its own tab, in order.
- Keep the Mac on the charger and run `caffeinate -dimsu` for the whole session.

| # | Time | Shot (what is on screen) | Voice-over |
|---|---|---|---|
| 1 | 0:00–0:15 | Landing page hero: the 3D hourglass, with sand falling for the current round. Slow scroll to the tagline. | "In May, NEET was cancelled for more than twenty-two lakh students after its paper leaked. From 2027 the paper is a file. ZeroHour makes that file unreadable to everyone until the bell: the printer, the courier, the exam centre, and a quantum computer." |
| 2 | 0:15–0:40 | [How it works](https://zerohour-exam.vercel.app/how/): the two-lock diagram, then the party table. | "Each centre's copy is sealed twice. The time lock opens only when bonded keypers post their seeds on QoreChain at the bell. Any two of three are enough, and one seed opens nothing. The second lock is the centre's own key. Every lock is ML-KEM-1024, and every signature is ML-DSA-87." |
| 3 | 0:40–1:10 | [Public exam](https://zerohour-exam.vercel.app/exam/?id=0x53cf9dc20c56b3abec5f0763981dab01f541fdb78cff5bc650c0c9d80e8670b0): the bell, the K1–K3 bubbles (+12 s, +13 s), the centre cards. On the Judges' centre, click **Open it yourself** → **Use the judges' key** → **Open paper**. The paper appears; hover over the two green checks. | "This is a real exam on QoreChain testnet. Three keypers posted their seeds within thirteen seconds of the bell. You can open it yourself, because this judges' centre key is public on purpose. Your browser rebuilds the time key from public seeds and decrypts in milliseconds. Then it proves this is the copy the centre signed for on chain." |
| 4 | 1:10–1:40 | [/seal](https://zerohour-exam.vercel.app/seal/): type a message, choose the judges' recipient, and watch the checks go green. Click **Seal**, then **Try to open now** (refused: locked). Cut to after the bell: the same capsule opens. | "Now lock something yourself. Your browser checks every keyper's round key against the root it committed on chain, and the recipient against its post-quantum key. Then it seals locally; nothing goes to a server. Before the bell the lock holds. At the bell our always-on keypers release, and it opens." |
| 5 | 1:40–2:00 | [Bribery exam](https://zerohour-exam.vercel.app/exam/?id=0x6be0830d95f076da06e0294c2b22d40e86879fe8bbb82c2cccdb1bef970325ae): the red **slashed** bubble, then the [ledger](https://zerohour-exam.vercel.app/ledger/) "Slashed keypers" card. | "What if a keyper is bribed? We tried it. A keyper sold its seed sixteen minutes early. That one seed opened nothing. A whistleblower proved it on chain, the contract took the bond, and the exam still opened on time." |
| 6 | 2:00–2:25 | Terminal: `npm run demo -- hunt <photo> --reader claude-code` on the iPhone photo (pre-recorded, sped up 2×): Claude's transcription, `posterior 1.000000`, the `reportLeak` tx. Cut to the photo for one second, then the [backup exam](https://zerohour-exam.vercel.app/exam/?id=0x4da31f8134603dfccaaa4fa59a19c4d7f501a47acfd20f407260e476803ed94f)'s "Paper A retired" card. | "If a paper still leaks, it surfaces as a phone photo. Every centre's copy has its own question order. Claude reads the photo, and plain code traces it: this real photo named one centre out of a thousand. A leak in the setters' own order accuses no centre. Instead, every centre moves to a backup paper in one signed transaction." |
| 7 | 2:25–2:55 | [Try to cheat](https://zerohour-exam.vercel.app/cheat/): click **Run all ten attacks**; the ten red-team rows turn green with the contract's refusal (`TooEarly`, `BadSeed`, `BadPqcSignature`…), "10 of 10 refused". Scroll to "Refused for real, on chain". End on the GitHub README. | "Now try to cheat it yourself. Ten attacks on the live contracts, from your browser: open the bell early, guess a seed, forge a post-quantum signature, frame a centre. Each one is refused by the rule that stops it. On Q-Day Drill day we handed our keyper's classical key to the attack bot, and nothing was taken. ZeroHour: no one opens the paper before the bell." |

## Shots to capture separately (B-roll)

- The iPhone photo of the leaked page (`secrets/demo/leaks/phone/IMG_4323.jpg`), full screen for 1 s.
- Terminal Leak Hunter run: re-run the hunt live in a terminal and record it; cut the waiting time.
- Optional: a keyper log scrolling `"event":"released"` at a bell (`ssh … sudo journalctl -u zerohour-keyper@2 -f`).

## After recording

- Export at 1080p, under 3:00. Upload to YouTube as unlisted, then paste the link on the project page and in the README.
- Add captions: take YouTube's auto-captions, then fix "keyper", "QoreChain" and "ML-KEM".
- Every exam shown runs on the audited v2 contracts, except the Leak Hunter's photo run, which was on 16 Nov.
