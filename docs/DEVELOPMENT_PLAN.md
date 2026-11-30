# Terraforming Mars development and implementation plan

**Owner:** Sean · **Baseline:** November 30, 2026 · **Stage:** Owner-private version 1 deployed; initial hosted create/action/resume verified. Broader visual and six-person acceptance remains open. The next experience program is specified in [UI_UX_IMPROVEMENT_PLAN.md](UI_UX_IMPROVEMENT_PLAN.md), with its own planned backlog. This document retains the original development approach; current implementation and validation status are tracked in `../plan.md` and `../context.md`.

Build a private, persistent Terraforming Mars table in ChatGPT Sites. Friends should be able to play together on game night, leave the table, and finish later from another device. The first release includes the base game, Corporate Era, Prelude, optional research drafting, and official solo modes. A complete game must work from corporation selection through final scoring without manual resource corrections.

This continues the [original approved build plan](reference/ORIGINAL_BUILD_PLAN.md) from the project chat **Create Game Table Plan**, including its join/move/resume milestone, expanded to six players by Sean’s latest instruction. It incorporates Sean’s subsequent choices of private multiplayer plus solo and base game plus Prelude. The earlier plan’s recommendations for mixed live/asynchronous play and invited-email access are carried forward; those design questions do not need to be asked again.

Six-player games use an explicit extended-table mode with standard card, turn, milestone, award, and scoring rules. The first build must support six independent people. Standard non-Corporate-Era games cannot deal two distinct corporations to six experienced players from a ten-corporation deck; that preset will be limited accordingly rather than duplicating cards.

## Agreed product scope

| Area | First release decision |
| --- | --- |
| Audience | Sean and invited friends; private tables, no public game directory. |
| Players | 2–6 people in multiplayer; one player in official solo modes. |
| Default rules | Original Tharsis map, Corporate Era enabled, Prelude enabled. |
| Other supported presets | Base game without Prelude; standard base setup without Corporate Era; beginner corporation setup. Each preset has explicit eligibility rules. |
| Drafting | Optional official research drafting, off by default. Initial-hand and Prelude drafting are outside the initial scope. |
| Solo | Complete-terraforming objective, plus Prelude’s optional TR solo objective. This does not require a computer opponent. |
| Play pattern | Live and asynchronous in the same saved game, with no turn clock. |
| Devices | Laptop and tablet game board; complete phone turns through focused views. |
| Access | One table URL plus invited-email sign-in, then a stable account-to-seat binding. A forwarded link alone gives no game access. |
| Information | Shared board and public player information; private hands, offers, selections, and pending private decisions. Hosts receive no extra view of hidden cards. |
| Persistence | Save every accepted choice, including intermediate decisions; resume the same seat on another device. |
| Visuals | Original board and card presentation, independently written effect explanations, and assets with recorded reuse permission. |
| Hosting | ChatGPT Sites is the delivery target. The Cloud workspace is the development environment, not the production game server. |

Later releases may add other maps, expansions, computer opponents, spectators, public matchmaking, ratings, chat, and optional notifications. No external email service, model API, payment service, or separate production server is needed for the planned first release. If the engine compatibility test shows a separate server is necessary, present that concrete architecture and operating cost before adopting it, as the original plan requires.

## What counts as a complete first release

An invited friend opens the shared URL, signs in, returns to the correct seat, and can make every legal in-scope decision. The board, resource changes, turn status, and public history agree across players. Private information is absent from other players’ network responses, cached data, logs, and rendered pages. Losing a connection or restarting the server does not lose an acknowledged move.

The full selected deck must be available. The initial coverage register contains **215 project cards, 17 distinct non-beginner corporations, one beginner corporation definition, and 35 Prelude cards: 268 definitions in total**. This was reconciled against the pinned community manifests: 137 base projects plus 71 Corporate Era projects plus seven Prelude projects. The original box’s five physical beginner corporation copies represent one digital behavior, not five distinct corporations. [Base and Corporate Era manifest](https://github.com/terraforming-mars/terraforming-mars/blob/ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e/src/server/cards/StandardCardManifests.ts) · [Prelude manifest](https://github.com/terraforming-mars/terraforming-mars/blob/ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e/src/server/cards/prelude/PreludeCardManifest.ts)

The game must correctly handle setup, research, drafting, action turns, production, map restrictions, standard projects, card payments and effects, milestones, awards, endgame, and scoring. Keep **End turn** separate from **Pass for this generation**. Complete the current generation and production before multiplayer final greenery and scoring. Maintain an explicit rules reference for each implementation decision. [Publisher rulebook](https://fryxgames.se/wp-content/uploads/2023/04/TMRULESFINAL.pdf)

Prelude adds a private choice of two of four Prelude cards and a setup resolution step. Its solo terraform objective has a 12-generation limit; base solo has 14. TR solo uses the separate 63-TR objective and Buffer Gas standard project, with the correct generation limit for the selected preset. Keep these win conditions separate in both engine and results screen. [Prelude rulebook](https://fryxgames.se/wp-content/uploads/2023/07/TM_PRELUDE_ENG_RULESi.pdf)

Release requires all coverage entries reviewed, all supported prompt types usable, no unresolved critical rules or privacy defects, complete multiplayer and solo playthrough evidence, and a verified deployed invitation/rejoin flow. A subset of cards is acceptable for an internal milestone, but does not satisfy this release definition.

## Development approach

**Evaluate and adapt the existing TypeScript rules engine first.** Keep the engine behind an adapter, build the private table experience around it, and preserve relevant upstream tests. Pin the candidate to `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e`; record changes separately so future upstream fixes can be reviewed without silently changing saved games.

This is a reuse candidate, not a verified deployment. The upstream application starts a Node server, has a Vue client, and declares SQLite/Postgres dependencies. Its `Game` class also imports database and loading code. Consequently it is not a drop-in Sites application. Sites server code runs as a Cloudflare Worker with D1 persistence; the first milestone must prove a working boundary around the rules logic. [Upstream package](https://github.com/terraforming-mars/terraforming-mars/blob/ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e/package.json) · [Game imports](https://github.com/terraforming-mars/terraforming-mars/blob/ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e/src/server/Game.ts)

| Approach | Decision |
| --- | --- |
| Adapt engine into Sites Worker | Preferred if M0 proves bundling, pending-choice serialization, persistence, and acceptable request cost. |
| Sites frontend with separate game service | Fallback only after a concrete service, security boundary, cost, and maintenance proposal. Preserve the Site as the user’s entry point. |
| Write a new engine | Last resort if reuse fails technically or cannot meet the selected licensing approach; re-estimate before committing. |

Use the Sites Vinext starter with TypeScript and React for the application and keep its hosting/auth integration. Use a responsive SVG hex board and ordinary accessible controls for the first UI. Use D1 for games and membership. Use R2 only if private archives or approved assets require it. Start live updates with short polling; WebSockets, Durable Objects, background jobs, and email delivery are not assumed to be available through Sites.

The app’s rules are deterministic code. ChatGPT can help develop the application; no model call decides legality, modifies game state, or reads players’ hands during normal play. An optional rules assistant or computer opponent would be a separate feature with its own permissions and evaluation.

Implementation contracts are in [Architecture](ARCHITECTURE.md). The ordered work packages are in [implementation-backlog.csv](implementation-backlog.csv).

## Card and rules completion workflow

The [coverage register](card-coverage.csv) has one row per in-scope definition, its upstream source, and a matching existing upstream test path. All 268 source paths and test paths were found at the candidate revision. Finding a test file does not establish correctness. Subsequent implementation passed 121 application checks and 969 selected inherited checks within the limits recorded in [IMPLEMENTATION_EVIDENCE.md](IMPLEMENTATION_EVIDENCE.md). Independent edition/card review remains incomplete; see [CARD_CATALOG_RECONCILIATION.md](CARD_CATALOG_RECONCILIATION.md).

For each entry, reconcile its printed ID, set eligibility, requirements, effective payment, effect choices, triggers, resource storage, and score behavior where applicable. Check the official rulebook and any applicable publisher clarification before accepting an upstream interpretation. Record a rules reference and a local regression case for disputed or adapted behavior. The community project describes its official-card compatibility as best effort, so its implementation is evidence rather than the final rules authority. [Maintainers’ correctness policy](https://github.com/terraforming-mars/terraforming-mars/wiki/About-game-correctness)

Organize work by effect family: resource changes; payments and discounts; placement; card selection and draws; recurring actions; conditional triggers; opponent interactions; and scoring. Build each family’s prompt and renderer once. Audit cards against those shared behaviors, then add specific tests for exceptional interactions. Do not introduce a new card scripting language unless the adapter demonstrably needs one.

The release validator must compare the enabled deck to the approved manifest, reject duplicates or out-of-scope cards, and fail on any entry still marked unreviewed or untested. Preserve base, Corporate Era, Prelude, beginner, and standard-project distinctions. Avoid accidentally enabling promos, fan cards, Prelude 2, or Automa through upstream defaults.

## Player experience

**Create and join.** The host selects a supported preset, drafting preference, and seat count. Invitees sign in, choose a name and color, and ready their seats. The host starts after the required players are ready. Game settings are locked once dealing starts. Empty seats can be adjusted before start; an occupied active-game seat cannot be silently reassigned.

**Choose the opening.** Corporation offers, initial projects, and Prelude offers stay private. Show the opening budget before purchase confirmation. Persist submitted choices independently, then resolve setup in rule order. Players can leave while the table waits for others. A corporation-specific follow-up returns to the responsible player.

**Play a turn.** Desktop shows the board, resources, hand, and decision panel together. Show legal actions and concise reasons for unavailable ones. A payment preview includes discounts and eligible alternative resources. A placement preview shows eligible hexes and bonuses. Commit only after the complete current choice is valid; retain intermediate game decisions on the server when a later choice is required.

**Return later.** Reopen to the pending decision with a concise “Since your last turn” recap built only from visible events. Show whether the table is waiting for you, another player, or several simultaneous choices. A failed submission retains the local selection where safe and makes the authoritative state easy to reload. Do not automatically pass, choose cards, or spend resources when a player disconnects.

**Use a phone.** Board, Hand, Tableau, and History have dedicated views. Keep the current decision and resource cost easy to reach. Provide tap-to-select hexes plus a clear confirmation, readable card details, keyboard navigation, visible focus, and color-plus-symbol ownership markers. Use at least 16px body text and generous touch targets. Respect reduced motion.

**Finish.** Resolve all final choices and show a score breakdown with the victory condition and tiebreak result. Archive the game as read-only for its members. Rematch creates a new game with the same preset and newly dealt cards; it does not mutate the finished game. A host can manage invitations and pause a table, but cannot secretly inspect hands or edit resource totals.

## Milestones and estimates

These are planning ranges for one full-time experienced engineer with AI assistance and Sean/friends available for weekly playtests. They include development and focused verification; they are not measured delivery commitments. Re-estimate after M0 using observed adapter effort and card-review throughput.

| Milestone | Effort | Deliverable and exit evidence |
| --- | --- | --- |
| M0 Engine and Sites feasibility | 3–5 engineering days | Pin and audit source; exercise representative engine actions in a Worker; restore a pending choice after restart; prove durable atomic writes; verify the account’s supported invitation path. Record the architecture decision. |
| M1 Six-player persistent table | 5–7 days | Six separately signed-in players join private seats, see one shared board and different hands, make moves, reject duplicate/stale requests, close the browser, and resume. This expands the original plan’s first playable milestone to six people. |
| M2 Complete game flow and interface | 6–9 days | All base lifecycle phases, payment/target prompts, board restrictions, public history, research and optional drafting work in a controlled game. Automated state and privacy checks cover the flows. |
| M3 Full base and Prelude coverage | 8–12 days | All 268 definitions reconciled; exceptional interactions and Prelude setup work; all enabled effects have a usable UI and local verification. |
| M4 Solo and device completion | 4–6 days | All supported solo objectives, base-only presets, phone turns, accessibility checks, and cross-device recovery work. |
| M5 Playtest and private release | 6–9 days | Independent full games, scoring reconciliation, recovery/load tests, deployment runbook, invited-friend smoke test, and approved private release evidence. |

The sequential baseline is **32–48 engineering days**. A 25% contingency makes the planning envelope **40–60 days, approximately 8–12 working weeks**. The six-player milestone is approximately 8–12 engineering days from implementation start, contingent on M0 succeeding. The 268-entry audit is the largest estimate uncertainty; time a representative sample during M0/M2 and revise M3 accordingly. A separate service or a new engine changes this estimate materially.

The critical path is engine/hosting fit, durable private game state, complete prompt coverage, card/interaction audit, and full-game validation. Visual polish and ancillary features must not displace that path.

## First implementation sprint

Execute M0 and begin M1 in this order:

1. Establish the TypeScript project, Sites starter, dependency lockfile, checks, and deployment staging directory. Keep the GitHub project remote intact.
2. Review the candidate’s license and asset notices, isolate the engine dependency graph, and choose the smallest maintainable adapter.
3. Run inherited tests for a representative sample: mixed payment, repeated action, chained placement, card choice, and a Prelude-specific setup effect.
4. Build a Worker harness that creates a seeded test game, executes a command, serializes all pending work, restarts, restores, and completes the choice.
5. Prove D1 revision conflict handling and duplicate-request recovery under concurrent requests and dropped responses.
6. Create an owner-private test Site when there is an implementation to deploy. Inspect that Site’s actual access settings and external-visitor capability before configuring the friend playtest.
7. Implement membership and seat-specific projections, then build the minimal shared board/hand/decision UI.
8. Run the two-account join/move/resume demonstration, including an unrelated signed-in visitor and a forwarded URL.

M0 can proceed without collecting friends’ email addresses. Actual invitees and their account access are needed when arranging the hosted playtest. Those are operational inputs, not a reason to reopen the agreed product design.

## Validation and release gates

Use the detailed [validation plan](VALIDATION.md). Require evidence at each milestone rather than a general “looks playable” judgment.

- Rules: relevant inherited tests plus local adapter tests, a reviewed complete card register, and independently calculated endgame fixtures.
- Privacy: two or more genuinely separate identities; inspect network payloads, caches, event history, errors, exports, and host permissions.
- Durability: duplicate requests, stale tabs, simultaneous submissions, interrupted responses, pending-choice restarts, and cross-device recovery.
- Usability: complete turns on the target desktop and phone widths, keyboard operation, long cards, and interrupted multi-step choices.
- End-to-end: complete two- and six-player games; three- and four-player lifecycle smoke tests; solo win/loss boundaries; both drafting settings.
- Deployment: same source and build archive recorded, schema migration inspected, restore procedure exercised, and real invitee access verified.

Freeze rules and content versions per game. Deployments must either continue loading existing games with the same semantics or include a tested migration. Use a backward-compatible database migration strategy. Redeploying an old application build does not undo a database migration.

## Operations and cost planning

Initial capacity is a small private group, with a test target of three concurrent six-seat tables. Use a wider ten-table synthetic run to find bottlenecks; it is a diagnostic target, not a published capacity claim. Aim for accepted action responses within one second at p95 under the target load and other active players seeing changes within three seconds. Record both network and server timings.

Begin polling at about two seconds while a table is visible, back off when idle, and suspend while hidden; refresh immediately on focus and after your own command. Six players continuously polling every two seconds for three hours generate approximately **32,400 read requests**, before writes and other traffic. Use that workload, measured D1 operations, snapshot sizes, and active-table hours to evaluate the actual Sites allowance and any cost. No dollar estimate is claimed until the account’s current quotas and billing terms are checked.

Operational logs should contain request IDs, game revision numbers, latency, and error classes, with private cards and invite details excluded. Track rejected stale requests, duplicate retries, restore failures, and abandoned prompts. Keep unfinished games until the group explicitly archives or abandons them. Establish backup/export and retention behavior before deleting any saved games; verify the platform’s available restore support rather than assuming it exists.

Store secrets through Sites runtime settings, keep development and production data separate, and keep a tested release/restore runbook in the repository. The GitHub repository remains the development source; use a separate deployment checkout for the Sites-managed source workflow, and record both source revisions. Do not replace the project’s origin with the Sites source remote.

## Risks and decisions to resolve through implementation

| Risk or open technical item | Resolution and responsible role |
| --- | --- |
| Node-oriented engine does not fit Worker execution | Engineering owner proves adapter and request budgets in M0. If unsuccessful, produce the separate-service tradeoff or new-engine estimate. |
| Save/load loses a deferred choice or changes randomness | Engine owner proves restore equivalence at every representative decision boundary before M1 exits. |
| Concurrent clients commit twice or overwrite state | Backend owner implements an atomic revision protocol and fault-injection tests before expanding game features. |
| Friends cannot use the selected Site’s access model | Engineering owner inspects actual external-visitor support and tests an invitee account in M0/M1. Do not expose the Site publicly as a workaround. |
| License metadata is inconsistent | The upstream README/LICENSE identify GPLv3, while package.json says ISC. Review exact files and dependencies, retain applicable notices/source obligations, and do not infer permission from that package field alone. Resolve before importing or distributing code. |
| Copied assets have different rights from code | Design owner inventories each asset’s provenance; use original visuals and reviewed text as agreed. Record any licensed exceptions. |
| Upstream rules behavior differs from the selected edition | Rules reviewer records discrepancies and fixture-backed resolutions. Do not silently substitute community variants. |
| Card audit or phone prompts take longer than expected | Measure a representative difficult sample early and revise the estimate; maintain full release scope while keeping intermediate builds clearly limited. |
| Update breaks an existing long game | Pin per-game versions and test older saves before each release; preserve a recovery path. |

Sean owns product scope and playtest acceptance. Engineering owns architecture, code, deployment, and technical evidence. A rules reviewer verifies the card and scoring register; a playtest reviewer checks independent accounts and device behavior. These are responsibilities, not assumptions that additional staff or agents have already been assigned.

## Current evidence and next step

Completed planning work: recovered the original approved plan, fixed the release scope, reviewed Sites storage and identity constraints, identified a pinned reuse candidate, and created a 268-definition coverage register with verified source/test paths. The project checkout started empty. It now includes a pinned engine adapter and the six-seat Worker/D1 service; current evidence is recorded in [IMPLEMENTATION_EVIDENCE.md](IMPLEMENTATION_EVIDENCE.md).

Engine bundling, pending-choice replay, six-seat turn flow, complete automated game journeys, private account-bound views, and D1 conditional writes are now tested. Sites confirms external invitations are available. The React interface, official Sites migration package, source upload, and private version 1 publication are complete. Native logs verify authenticated initial page/API loading and live database reads. Next work is hosted game creation/action/resume, device interaction, recovery/capacity checks, and actual invited-friend acceptance. The current environment connection restriction is being addressed through a narrow owner-approved hostname grant. See [../plan.md](../plan.md) for the execution checklist.
