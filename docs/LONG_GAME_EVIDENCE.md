# Long-game replay and Worker evidence

November 30, 2026. Run with `node --test tests/long-game.test.mjs` after building the engine and Worker. These are deterministic local tests, not hosted CPU measurements or a human playtest.

## Game fixture

Six seats use Corporate Era, Prelude, and research drafting. The policy purchases six starting projects, buys up to two research cards per generation, plays affordable project cards and blue-card actions, and resolves the resulting placements, payments, targets, and other decisions. To guarantee a longer history, it deliberately postpones terraforming standard projects until decision 650. It then completes terraforming and final scoring.

The fixture accepts **727 decisions over 11 generations**, plays **130 project cards**, and exercises eight top-level prompt types: initial cards, card selection, space, project card, option groups, payment, player target, and amount. Its journal is **92,730 bytes**. No artificial repeated draft picks are used to inflate that main-game count.

Every final seat view, including its private information and visible history, equals a fresh replay of the complete accepted journal. The latest 106-test combined application run measured **200.9 ms** for Node replay; earlier runs observed approximately **125–167 ms**. Host load affects these measurements. The longer history takes materially more work than the earlier 120-decision fixture.

## Actual Worker and D1

A separate test seeds local D1 with the engine-validated 600-decision prefix, six bound synthetic accounts, and 600 command receipts. Seeding is test-only database setup, equivalent to restoring an existing record; no production test route or identity bypass was added.

The record occupies **171,697 bytes** in this fixture. This includes receipts, which substantially increase size beyond the journal alone. IDs, command payloads, and future features can change the byte cost; it is not a universal bytes-per-turn estimate.

Six account-specific reads return the expected own hand, six public player summaries, and only the viewer's unrevealed score breakdown. The response excludes random state, raw journal, receipts, full draw piles, and account bindings. Three bursts of six concurrent reads retain the correct seat and hand for every account. Uninvited access is denied before a known-revision shortcut can return an unchanged response.

An illegal decision at revision 600 leaves both the revision and complete stored document byte-for-byte unchanged. A valid next decision advances to revision 601 and matches an independently replayed expected view. An identical retry returns the same accepted revision without another journal entry or receipt. A different command carrying the old revision is rejected.

Last measured local end-to-end wall times:

| Operation | Measured wall time |
| --- | ---: |
| First account's full read | 221.8 ms |
| Remaining five full reads | 87.7–152.9 ms |
| Six concurrent full reads, burst one | 620.5 ms |
| Six concurrent full reads, burst two | 641.4 ms |
| Six concurrent full reads, burst three | 544.6 ms |
| Authorized unchanged-revision poll | 14.2 ms |
| Illegal decision, no commit | 117.9 ms |
| Accepted decision | 109.7 ms |
| Identical retry | 104.7 ms |

These timings include local dispatch, D1 access, replay, projection, and response transfer/parsing. They are **not Worker CPU time**, and do not establish compliance with the selected Site's effective CPU quota. Isolate memory and hosted behavior remain unmeasured. Timing is diagnostic rather than a brittle hard-coded test threshold.

## Draft-repick amplification found and prevented

The initial investigation located a real research-draft checkpoint after one player had selected a card while five players still needed to select. The raw upstream engine accepted **32 additional optional repicks** from the first player, growing the journal without advancing the generation or draft round. The resulting state replayed correctly, but correctness alone did not prevent capacity exhaustion.

The application adapter now makes submitted research-draft picks final until the next round. Its seat view reports `draftPickSaved: true`, suppresses the pending repick control and prompt ID, and its command boundary rejects repicks even when a caller manufactures a current prompt ID and a fresh command ID.

The regression test uses the actual Worker and D1 to submit **32 fresh HTTP commands** against that real checkpoint. All are rejected with status 422, and the revision and complete saved document remain byte-for-byte unchanged. The other five seats can submit their required picks, advancing the draft round. The previously locked seat then receives a legal new prompt and successfully submits its next pick. Exactly six legitimate decisions and six receipts are added; the 32 rejected repicks add none.

The 1.5 MB document limit remains a capacity backstop. The draft lock removes this no-progress save-growth path. A separate atomic D1 budget now limits potentially expensive requests to 60 per account per UTC calendar minute; the measurements above include that gate. Tests verify concurrent admission, window rollover, delayed older requests, account isolation, restart persistence, unchanged-poll exemption, and preserved exact retries after HTTP 429. The client honors retry delay without losing an uncertain command. This bounds request count, not CPU time or total traffic across accounts. Before release, validate the policy under hosted load and verify that normal long games stay comfortably below the save cap. Any journal coalescing or checkpoint optimization must preserve receipt semantics, hidden information, and exact pending-choice recovery and needs its own correctness tests.

## Limits of these checks

The strategy exercises actual card effects and long histories but deliberately delays terraforming, and does not represent expert play or game balance. It does not replace all-card rule review, exhaustive private-history auditing, device/browser testing, prolonged hosted load testing, migration/backup restoration, or real invited-user verification. All three long-game tests pass in the latest combined application run, including the draft-lock regression. Measurements come from `/tmp/mars-current-full.log` for that run; timings are not expected to reproduce exactly under different host load.
