# Implementation evidence

November 30, 2026 (Eastern Time). These are local automated results, not a published release or a six-person human playtest.

## Runtime and source

The imported source matches upstream revision `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e`. GPLv3 is retained. No upstream artwork, fonts, audio, card scans, or client UI are imported. The production adapter replaces upstream Node database and loader effects and restricts card manifests to base, Corporate Era, and Prelude. The Worker bundle runs in Miniflare/workerd without Node compatibility.

## Engine checks

`npm test` builds fresh engine and Worker artifacts and runs the application tests. The engine checks verify:

- Six unique seats receive 60 distinct project offers, 12 corporation offers, and 24 Prelude offers from the expected 215/17/35 decks.
- Each seat's response excludes the other five seats' offers, deck order, random-generator state, and command history.
- All six seats take turns; production and the first-player marker advance correctly into the next generation.
- Great Aquifer resumes at the second ocean choice after the first choice is journaled and replayed.
- An illegal input cannot mutate the saved history; invalid seat counts, duplicate colors/IDs, and impossible six-seat deals are rejected.
- A complete six-player Prelude simulation reaches nine oceans, 14% oxygen, +8°C, final greenery, and final scoring. Every seat's resulting view equals a fresh replay.
- Research drafting also completes through final scoring with six seats. The test harness distinguishes required draft picks from optional repicks while waiting for other people.
- Base and Prelude solo, with terraform and TR objectives, end at generation 14 or 12 respectively and record the expected loss for pass-only strategies.

The fixed six-seat fixture finishes in 120 accepted decisions over four generations; its journal is 17,058 bytes. The drafting fixture uses 174 decisions. Observed complete replays on this host were approximately 25–50 ms. These deliberately simple strategies are useful functional checks, not realistic play balance, long-game load results, or hosted CPU guarantees.

## Worker and D1 checks

Six synthetic Sites identities use HTTP requests against the real Worker bundle and local D1 in Miniflare. Tests cover joining distinct seats, host start, private offers, unauthenticated/uninvited denial, membership checks before unchanged-revision responses, and stable user-ID binding after a seat is claimed.

Concurrent different decisions at the same revision yield one commit and one conflict. Concurrent copies of one command yield one commit and matching receipts. An exact retry after a lost response returns its existing receipt; reusing the same command ID with a changed payload fails. The persisted view and receipt survive disposal and recreation of the Worker using the same disk-backed D1 data.

Wrong-seat prompt IDs, non-host pause attempts, cross-origin writes, oversized requests, and illegal decisions are rejected. Paused games reject decisions until resumed. Private responses are marked `no-store`.

These checks simulate trusted identity headers at the Worker boundary. Real Sites dispatch sign-in, an invited friend's browser, network interruptions in the UI, and the deployed database still require verification.

## Card tests and known exclusion

The runner bundles all 268 registered upstream card test files against the production adapters. The first complete run produced **969 passing checks and one failing check**.

The failure is `RegolithEaters Can act with reds, 3MC`. It explicitly enables the out-of-scope Turmoil expansion and sets the Reds ruling party. Its test helper installs a second pending action without clearing the first; the adapter's strict state check reports `Overwriting waitingFor or with or`. The base Regolith Eaters behavior test passes.

`npm run test:rules` excludes that exact test title and executes the remaining 969 checks. `npm run test:rules:all-contexts` retains the failing case for investigation; upstream source/tests are unchanged. Do not describe the full inherited suite as passing or Turmoil as supported. Some other passing inherited tests include cross-expansion interactions; their results do not enable those expansions.

The coverage register marks source imported and inherited tests run. Its new `upstream_card_id` field is extracted from pinned metadata, including upstream corporation identifiers such as `R00`. These are not independently verified printed IDs, so `printed_card_id` and the independent rules-review gate remain open.

## Sites state and remaining work

Private Site identity is persisted in `.openai/hosting.json`. `get_site` confirms owner-only access and that external-viewer invitations are available. No audience was broadened and no invitations were sent. The expected origin is not a live deployment.

The documented Sites setup/build/source helpers and executable Vinext template files are unavailable in this environment and through attempted skill-resource reads. The README and capability references are available. Worker unit/integration work proceeds independently; supported frontend setup, migrations, source synchronization, packaging, and publication remain open. `sites-preview` is present, but no preview has been started because there is no playable interface yet.

Release gates still include complete prompt/UI coverage, original readable card presentation, independent rule/score checks, realistic longer-game replay budgets, complete human/browser journeys, accessibility and device checks, hosted auth/D1 verification, backup/restore procedures, and invited-friend access. The current Worker root route intentionally returns an under-construction response and must not be presented as the completed game.
