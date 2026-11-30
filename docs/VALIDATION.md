# Terraforming Mars validation plan

**Status:** Validation requirements, with local automated evidence recorded in [implementation evidence](IMPLEMENTATION_EVIDENCE.md). Hosted, browser, device, and human playtest gates remain open. Release scope is defined in [development plan](DEVELOPMENT_PLAN.md). All enabled card definitions are tracked in [card-coverage.csv](card-coverage.csv).

## Evidence format

For each completed check record the source commit, engine revision, preset, fixture/seed, identities used, expected result, observed result, and test output or screenshot where relevant. Use synthetic accounts and fixtures without personal information in committed evidence. Never commit live hands, invite tokens, credentials, or complete production saves as debugging artifacts.

Tests must exercise meaningful behavior. Existing upstream test paths are starting points, not passing results. Keep a small set of independent rule fixtures so adapter tests do not simply compare one version of the implementation to itself. Preserve official-rule citations and the reasoning for any divergence from upstream.

## M0 feasibility checks

| Check | Passing evidence |
| --- | --- |
| Worker execution | Production-format build runs representative engine commands without native SQLite, raw TCP, or a persistent Node server. Measure startup, request time, and memory. |
| Serialization boundary | Restart after a payment-triggered decision and after a chained tile choice; resumed legal choices and resulting state match uninterrupted execution. |
| Randomness | Seeded fixtures replay deterministically; production RNG/deck state never appears in client responses. |
| Atomic commit | Concurrent commands with the same expected revision cannot overwrite each other; only one commits where appropriate. Snapshot, receipt, and events agree. |
| Response-loss recovery | Commit a command, drop the response, retry the same ID, and observe one effect with a recoverable receipt. |
| Hosting access | Record the selected Site’s supported friend-access path. Distinguish capability inspection from an actual two-account hosted test. |

## Rules and content matrix

| Area | Required scenarios |
| --- | --- |
| Presets and decks | Correct set membership and unique cards; Corporate Era on/off; Prelude on/off; beginner setup; no unwanted upstream modules. |
| Setup | Private offers, opening affordability, ordered corporation/Prelude effects, and corporation-specific first decisions. |
| Research and drafting | Independent player submissions, round barriers, correct draft direction, private picks, and rejoin during an unfinished selection. |
| Actions | One-action and two-action turns, End turn, Pass, skipped passed players, pending choices, and once-per-generation action reset. |
| Payments | Eligible material use, overpayment behavior, stacked discounts, corporation payment exceptions, and insufficient funds. |
| Production | Conversion/income ordering, production bounds, and exactly one production resolution when the final player passes. |
| Placement | Reserved hexes, adjacency, special-card restrictions, ownership, bonuses, multi-tile effects, and an exhausted placement set. |
| Triggers and card resources | Trigger ordering, optional/mandatory effects, resource target types, protections, repeated actions, and nested decisions. |
| Milestones and awards | Eligibility, funding/claim limits, competing claims, tied results, and player-count-dependent scoring. |
| Endgame | Parameter limits, the final generation, final greenery prompts, triggered effects, score components, and overall ties. |
| Solo | Neutral setup and effects, base and Prelude generation boundaries, terraform and TR objectives, win/loss cases, and final scoring. |

Derive expected rules outcomes from the [base rulebook](https://fryxgames.se/wp-content/uploads/2023/04/TMRULESFINAL.pdf), [Prelude rulebook](https://fryxgames.se/wp-content/uploads/2023/07/TM_PRELUDE_ENG_RULESi.pdf), and applicable clarifications. Use independently hand-scored fixtures for endgame and specific official examples where available.

For every card definition, review all applicable requirements, costs, choices, effects, and score calculations. Use explicit “not applicable” for irrelevant dimensions rather than claiming blanket coverage. At least one successful behavior case is required per definition, with boundary/failure cases for conditional or exceptional behavior. Shared primitive tests may cover simple effects when the mapping itself is verified. Prioritize difficult interaction pairs rather than trying every possible combination of the entire deck.

For Prelude, include meaningful setup interactions such as a project played during setup, a parameter/placement chain, a corporation-dependent follow-up, and wild-tag behavior. A passing normal card-play test does not prove that the same effect works before the first regular turn.

## Privacy and authorization

Use separate authenticated accounts for A, B, host, and an unrelated visitor. Browser profiles or sessions must not accidentally share identity. Check the raw server responses and caches in addition to the screen.

- A can see A’s current hand and offered choices. B and the host cannot obtain them by changing a seat/game ID, replaying a URL, or using a different endpoint.
- Public events report a hidden draw without disclosing its identity. Private draft and setup choices remain private until their legitimate reveal.
- No client receives the deck order, seed, full snapshot, discarded hidden choices, or an opponent’s private action menu.
- A forwarded link and an uninvited signed-in account do not grant access. An expired, revoked, or previously redeemed invitation cannot enroll a new user.
- Sign-out and switching accounts do not retain another player’s hand in browser state or cache.
- Membership revocation blocks later reads and mutations, including old tabs. Host controls do not bypass seat ownership.
- Error messages, telemetry, exports, and production logs preserve the same information boundary.

Any reproducible private-information leak or unauthorized mutation blocks release.

## Recovery and concurrency

Exercise refresh or restart during setup, research, drafting, payment choice, target choice, placement chain, final greenery, and score finalization. The exact pending decision must return, with already-applied effects preserved once.

Submit the same command twice; reuse a command ID with a changed payload; submit two different commands from duplicate tabs; race the last research submissions; and race two otherwise competing actions. Confirm conflicts are reported clearly, no resources are spent twice, and version order remains consistent. An error must not leave a hidden partial mutation.

Simulate connection loss before send, during processing, after commit but before acknowledgement, and during refresh. Reconnect from another device. Test delayed/out-of-order poll responses and make sure the UI does not regress to an older revision. No offline action is considered committed merely because the browser displayed it.

Load previous-version saves before deploying updated code. Exercise restore into an isolated database before relying on a backup. Document what a rollback preserves, which migrations are compatible, and who can perform recovery.

## User interface and accessibility

Test roughly 390px phone portrait, 768px tablet, and 1440px desktop layouts, plus browser zoom. Verify the board and long card details are usable without shrinking labels to unreadable sizes. A user must complete corporation selection, payment, tile placement, pass confirmation, and final scoring on a phone.

Test keyboard navigation, focus placement after a prompt changes, screen-reader labels for tiles/resources/actions, non-color ownership cues, reduced motion, touch targets, loading/error states, and reconnect messaging. Keep a user’s pending selection visible or explain when a state change invalidates it. Confirmation text must identify the actual action and cost.

Use the available Sites browser QA workflow and record its evidence. If browser infrastructure or independent sign-in sessions are unavailable, distinguish automated service checks from manual playtest requirements; those checks do not prove a live friend can join.

## Release acceptance

- Every in-scope card definition and supported preset is reviewed and verified locally; no unknown printed-ID mapping remains.
- All required prompt types work and no enabled effect requires a manual piece/resource edit.
- Two complete multiplayer games cover two and six players, with independent score reconciliation; three- and four-player starts, turn rotation, drafting, and end transitions also pass.
- Multiplayer tests cover drafting both on and off, Prelude and base-only configurations, and interrupted play.
- Solo fixtures cover success and failure at each supported generation/objective boundary.
- Privacy and concurrent-write checks pass, and no critical or high-severity gameplay, data-loss, or access defect remains.
- The target load meets the documented response/synchronization goals or the goals and supported capacity are revised with evidence.
- The build, migration, source provenance, deployed audience, and restore runbook are recorded.
- An invited friend uses the deployed URL, completes a turn, closes the browser, and returns to the same seat and state.

Sean and the playtest group accept the player experience after the technical gates pass. Preserve the resulting release evidence and unresolved low-priority issues with the version so future work can continue without repeating the whole evaluation.
