# Implementation evidence

November 30, 2026 (America/New_York). Local automated results and native release evidence are distinguished below. They do not establish a six-person human playtest.

## Current verified increment

The current application suite passes 121 checks. The selected inherited gate's last run passed 969 checks; subsequent increments change no saved-input or rules behavior. The application build uses the same corrected adapter as the Worker and inherited suite. The earlier 56-test interface milestone below is historical evidence, superseded by the current implementation.

- Lobby rule, invitation, and profile editors enforce occupied-seat ownership and stale-edit protection. Beginner tables support all six independent ten-card hands and mixed beginner/regular selection; incompatible Prelude/solo settings are rejected.
- A targeted rules review found that inherited attack prompts omitted legal partial and own-resource choices. The adapter now exposes them, with 17 independent attack checks for actual stock changes, protected targets, valid amounts, solo effects, and mandatory-cost preservation. The catalog wording was corrected alongside the behavior. See [card/rules review](CARD_RULES_REVIEW.md).
- Submitted research-draft picks lock until the next round. Thirty-two fresh HTTP repick attempts leave the row byte-for-byte unchanged; the remaining five players can finish their picks and unlock the next round. The UI displays a saved/waiting state without resubmission controls.
- A 727-decision, 11-generation six-player game plays 130 project cards and exactly replays all six final views. Its 600-decision Worker/D1 checkpoint covers six concurrent private reads, invalid inputs, commits, and retries. See [measured results and limits](LONG_GAME_EVIDENCE.md).
- Incompatible rules-adapter saves return a preservation error before unchanged-revision responses or mutations. A successful rematch can be recovered after a lost response even if another tab subsequently archives the old table; changed command payloads and unaccepted stale requests remain rejected.
- HTML 401/403 hosting responses retain their HTTP status so the client clears private state. Real hosted identity switching still requires browser verification.
- An atomic D1 replay budget limits potentially expensive requests to 60 per account per UTC calendar minute. Concurrent callers cannot overspend the last token; a delayed prior-window request cannot roll the window backward. Tests preserve byte-identical game records through 429, restart, and exact retry, while other accounts and unchanged-revision polls continue. Client checks cover bounded backoff, retained command IDs, and authentication clearing.
- Seven additional history/privacy tests cover actual six-seat setup, non-draft research, all draft rounds, and replay checkpoints, plus ordinary draws, Inventors Guild, Mars University, Sell Patents, Valley Trust, Search for Life, and Acquired Space Agency. Private identities stay out of opponents' projections; legitimately public reveals remain visible. No concrete leak was found in these paths. This is targeted runtime evidence, not exhaustive per-card or browser validation.
- All 268 card names/sets and 250 project/Prelude numbers agree with a separate physical-card index after documented capitalization/padding normalization. That source does not establish printing provenance or corporation numbers. Separate cost/tag encodings agree but do not establish independent edition-specific verification. See [catalog reconciliation](CARD_CATALOG_RECONCILIATION.md); the register records the bounded result without closing the full review gate.
- Four readiness tests reproduce the stale active-player marker during simultaneous research and verify that all six public projections identify only the players with required decisions. Submitted draft picks are ready, hidden choices remain private, and replay preserves the status. The UI no longer tells a submitted player to wait for themselves.
- A real six-seat setup from seed 401 deals PhoboLog, Business Empire, and Donation. Buying seven projects leaves 2 M€. Choosing Business Empire first discards it for 15 M€ with no production increase; Donation first permits Business Empire and its six-step M€ production increase. The rendered warning predicts the first outcome and disappears after Donation. Other known card/input warnings also render as plain consequences before confirmation.
- Exact terminal capacity/version status/code pairs clear only the actor's persisted retry, preserve the server explanation, and leave the authoritative save intact. The interface returns to other tables instead of remaining stuck on Retry. Unknown 5xx, storage outages, network failures, and 429 remain retryable with the same command; authentication failures clear recovery state.

Version 1 is deployed privately with its exact source and live D1 schema verified. A started solo Prelude table has at least one accepted game decision saved at revision 12. Reopening its supported table link through the Codex browser panel produced a later authenticated GET without a revision (1:35:55.242 p.m. EST), then repeated `revision=12` polls returning 204. The fresh GET reads D1 and replays the started game's journal; the subsequent polls show the client accepted the stored revision. An independent native read confirms the same revision and earlier saved-update time. This verifies the initial hosted create/action/resume flow at the service and client-state level. Visual pending-choice comparison, fresh interactive sign-in, device layouts, cold-start recovery, and six-person acceptance remain open. Cloud Browser still lacks the already-approved hostname grant; the separately authorized panel and native tools completed the resume check without changing that policy. See [release evidence](RELEASE.md) for timestamps and truncation limits and [operations](OPERATIONS.md) for the separate hosted restore drill.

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

These local checks simulate trusted identity headers at the Worker boundary. Separate native production evidence now establishes real authenticated requests and accepted gameplay persisted on hosted D1. Fresh interactive sign-in, an invited friend's browser, network interruptions in the UI, and visual reload continuity still require verification.

## Card tests and known exclusion

The runner bundles all 268 registered upstream card test files against the production adapters. The first complete run produced **969 passing checks and one failing check**.

The failure is `RegolithEaters Can act with reds, 3MC`. It explicitly enables the out-of-scope Turmoil expansion and sets the Reds ruling party. Its test helper installs a second pending action without clearing the first; the adapter's strict state check reports `Overwriting waitingFor or with or`. The base Regolith Eaters behavior test passes.

`npm run test:rules` excludes that exact test title and executes the remaining 969 checks. After the optional-removal corrections, nine inherited assertions still described the old prompt shape. The build updates those exact assertions in memory, retaining all selected tests and their stock/terraforming checks; `--raw` reproduces the original 960-pass/9-failure result. Each overlay and its rationale is recorded in `CARD_RULES_REVIEW.md`. `npm run test:rules:all-contexts` retains the Turmoil case for investigation; upstream source/tests are unchanged. Do not describe the full inherited suite as passing or Turmoil as supported. Some other passing inherited tests include cross-expansion interactions; their results do not enable those expansions.

The coverage register marks source imported and inherited tests run. Its new `upstream_card_id` field is extracted from pinned metadata, including upstream corporation identifiers such as `R00`. These are not independently verified printed IDs, so `printed_card_id` and the independent rules-review gate remain open.

## Sites state and remaining work

Owner-private Site version 1 is live at https://mars-private-table.deep-boar-8280.chatgpt.site. The native saved version records source commit `91bb462887578fa1b1679034ae43cfd9f0d33460` and successful deployment `appgdep_6b0db2d729a88191ba548120cb2cd58f`. Native database inspection confirms `DB`, `rooms`, and `replay_budgets`. No audience was broadened and no invitations were sent.

The official public Sites source resolved the build/migration contract. A narrow reviewed source helper authenticated and uploaded the exact commit; remote `main` was verified before saving. The installed helper remains absent, but no longer blocks deployment. `RELEASE.md` records accepted archive layout, version identifiers, and remaining browser limits.

Release gates still include real prompt/UI interaction coverage, complete independent card/printed-ID checks, hosted replay CPU/memory and load budgets, complete human/browser journeys, accessibility and device checks, hosted identity switching and six-seat acceptance, a backup/restore drill, and invited-friend access. Initial hosted authenticated gameplay persistence is verified within the scope recorded in `RELEASE.md`.

## Earlier interface and coverage increment

The Worker now serves the React interface, hashed embedded JS/CSS, and the immutable catalog. The catalog contains all 268 in-scope card definitions with original functional summaries, plus seven standard projects. Summaries are checked against pinned engine behavior/metadata; independent rulebook review is still pending. No original card scans or assets were used.

This earlier interface milestone added a six-default invitation lobby, solo presets, SVG Tharsis board, six player summaries, private hands, all 13 selected prompt types, payments, legal tile targets, public/private-filtered history, scoring, pause, archive, rematch, exact lost-response retry, and revision polling. Account changes and authorization failures clear private views. Settings/invitation-edit controls were pending at that milestone and are completed in the current increment above.

The full application run passed **56 tests**. Two additional real-model React render tests passed afterward, and the final build succeeded. The new evidence includes all seat counts 2–6, an independently calculated 52-point score, first/second-place award ties and a sixth-seat award win, solo 63-vs-62 TR boundaries and exact generation deadlines, catalog completeness, payment/prompt validation, client revision handling, private history filtering, immutable finished-game rematches, and HTTP asset/catalog serving. The render tests use six actual engine starting-choice models and the actual Tharsis board geometry, including keyboard-selectable targets. They do not establish visual quality or browser interaction correctness.

The actual managed preview command failed with `relay could not open browser port 4173: timed out waiting for relay readiness`; `sites-preview status` reported stopped. No browser page was opened, and no alternate browser infrastructure was created. Browser/device QA is unverified. The new `scripts/dev.mjs` is a daemon-owned local Worker/D1 development command, with no mock auth in the application. That earlier failure is historical; source, D1 packaging, and publication were subsequently resolved as recorded in `RELEASE.md`.

## Official Sites D1 integration

The full application suite passed 115 tests after adding generated Drizzle migrations and the official Sites artifact layout. Two new checks compare the generated schema with the existing fixture and exercise six-seat join/start, an accepted decision, migration rerun, persistent restart, and exact retry against actual local D1. `npm run db:generate` reports no pending schema changes. The pinned official contract is in `SITES_BUILD_INTEGRATION.md`; these checks do not claim hosted execution.

## Solo final production and final greenery

`tests/solo-final-greenery.test.mjs` adds six production-adapter checks independent of the card-only inherited gate. For both base and Prelude, plants cannot rescue a failed oxygen objective or a TR62 result after the deadline. An existing TR63 winner can convert plants supplied by the last production, receive the greenery point, and retain unchanged oxygen/TR. The base fixture also checks Ecoline’s seven-plant threshold against its authored summary. Expectations follow the already reviewed base game-end/solo and publisher Prelude solo rules. The tests do not assert that suppressing all post-loss greenery prompts is the only permissible UI policy.

The six targeted checks passed, followed by a full `npm test` run with **121 passing, zero failing** checks. No production code, adapter semantics, catalog content, or pinned vendor source changed. Later native evidence confirms persisted hosted gameplay and successful command handling; visual reload continuity remains separate acceptance work.
