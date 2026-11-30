# Implementation plan

The detailed plan is [docs/DEVELOPMENT_PLAN.md](docs/DEVELOPMENT_PLAN.md). This checklist tracks execution and supersedes its original two-/five-player milestone limits with Sean's **six-player first implementation** requirement.

**Release status:** [Owner-private version 1 is deployed](https://mars-private-table.deep-boar-8280.chatgpt.site) from commit `91bb462`. Live D1 provisioning and both tables are verified, and all 121 current application checks pass. Native logs now confirm authenticated initial page/API loading and database-backed room-list reads. Direct Cloud Browser access remains blocked; fresh sign-in, game writes/resume, device, capacity, restore, and invited-friend acceptance remain open. The user resumed the goal. The exact Site hostname grant is approved. The environment tool failed to apply it and the enforced allowlist remains unchanged; manual application of that approved setting is pending. Automatic continuation is paused after three checks without further progress; existing authorization is retained. Friend emails are needed only for friend access, not independent work. The deployed Site remains online. See [release evidence](docs/RELEASE.md).

## M0 Prove engine and hosting

- [x] Recover and expand the approved project plan.
- [x] Establish `context.md`, `plan.md`, `agents.md`, and conventional `AGENTS.md`.
- [x] Verify the pinned upstream candidate and six-seat support.
- [x] Record code/asset reuse approach and isolate runtime dependencies.
- [x] Run a representative rules sample and six-player setup/turn test.
- [x] Run the engine in a Worker-compatible harness.
- [x] Prove serialization and continuation at a pending decision.
- [x] Prove atomic persistence, retry deduplication, and conflicts.
- [x] Establish the published Sites Worker/D1 build contract and inspect owner-private access capability (hosted deployment verification remains below).

## M1 Six-player persistent table

- [x] Create identity-bound rooms, invitations, and six distinct seats (Worker/D1 tests; hosted identity verification pending).
- [x] Implement public and per-seat view models without hidden-data leaks (setup and request-boundary tests; broader history audit pending).
- [x] Build a board, hand, prompt UI, and all six player summaries (bundle and real-model render checks pass; browser QA pending).
- [x] Implement legal command submission and synchronized revision updates (service/client logic tests pass; browser journeys pending).
- [ ] Persist and resume each player's pending decisions across devices.
- [ ] Verify six independently authenticated players and an unauthorized visitor.

## M2 Complete game flow

- [x] Implement and locally verify lobby rule/invitation/profile editors with stale-edit protection and beginner presets.
- [x] Prevent submitted draft picks from repeatedly growing the saved history while waiting for other seats.
- [x] Show actual public readiness during simultaneous choices and consequential Prelude warnings before confirmation, verified with real engine states.
- [ ] Lock supported presets and card eligibility.
- [ ] Complete corporations, starting projects, Prelude setup, research, and optional drafting.
- [ ] Complete one-/two-action turns, pass, production, and generation transitions.
- [ ] Render all selected input types, payments, targets, and chained effects.
- [ ] Complete board placement, standard projects, milestones, awards, and private-safe history.

## M3 Complete base and Prelude coverage

- [x] Review high-risk resource-removal rules, correct partial/self choices, and preserve all selected inherited tests with documented assertion updates.
- [x] Corroborate all 268 card names/sets and 250 project/Prelude numbers against a separate physical-card index; record edition and provenance limits.
- [ ] Reconcile all 268 card definitions and printed IDs.
- [ ] Validate card families and exceptional interactions using inherited and independent checks.
- [ ] Complete original readable card/board presentation and attribution.
- [ ] Complete final greenery and scoring; reconcile independent score fixtures.
- [ ] Enforce manifest and prompt coverage gates.

## M4 Solo and device completion

- [x] Independently verify base/Prelude final-production and final-greenery boundaries, including failed objectives, TR63 winners, and Ecoline’s conversion threshold.
- [ ] Complete base and Prelude solo, terraform and TR objectives through the browser.
- [ ] Complete phone/tablet turns and accessibility checks.
- [ ] Complete pause, archive, and rematch without leaking or rewriting history.
- [ ] Verify supported presets and all multiplayer seat counts through six.

## M5 Release

- [x] Complete a six-seat 727-decision local game and test its 600-decision record through Worker/D1, including concurrent private reads and retry integrity.
- [x] Add explicit rules-adapter compatibility checks that preserve incompatible saves.
- [x] Enforce an atomic per-account replay budget with retry-safe client backoff, unchanged-poll exemption, and restart/concurrency checks.
- [x] Allow recovery from terminal capacity/version errors without deleting the save or locking the player's other tables.
- [x] Audit and test private history across six-seat setup/research/drafting and selected hidden draws/discards versus public reveals.
- [ ] Run complete multiplayer games including six people, plus solo win/loss boundaries.
- [ ] Finish privacy, concurrency, restart, and load validation.
- [ ] Record measured limits, migrations, restore, and maintenance procedure.
- [x] Package and deploy through Sites with the agreed private audience (version 1; source provenance and live D1 tables verified).
- [x] Verify hosted authenticated initial page/API loading and database-backed table-list reads through native production logs (game writes/resume remain unverified).
- [ ] Verify an invited friend can use the deployed site and resume their seat.
- [x] Record released version, evidence, remaining issues, and next work in `context.md` and `docs/RELEASE.md`.

Do not mark an item complete based only on code existing. Record the validation evidence and its limits.

The current evidence is in [docs/IMPLEMENTATION_EVIDENCE.md](docs/IMPLEMENTATION_EVIDENCE.md). Completed engine simulations do not complete browser or human playtest gates.

Additional evidence: [targeted card/rules review](docs/CARD_RULES_REVIEW.md), [long-game measurements](docs/LONG_GAME_EVIDENCE.md), and [operations/restore requirements](docs/OPERATIONS.md).
