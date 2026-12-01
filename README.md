# Terraforming Mars private game table

A persistent online table for Sean and friends, delivered through ChatGPT Sites. The first release covers the original game with Corporate Era and Prelude, private games for 2–6 players, and official solo play.

**Current stage:** [Private Site version 32 is live](https://mars-private-table.deep-boar-8280.chatgpt.site), supporting six-player tables, solo, base/Corporate Era/Prelude, resumable decisions, archive/delete at any phase, and resizable/movable panels. The application gate passes 371 checks, including an 80-case service matrix for two-to-six-seat presets. Six real client/Worker/D1 browser tests cover privacy/recovery, all four solo win/loss presets, both six-seat draft directions with saved-pick recovery, and a complete six-player game with final scoring/restart/rematch. The prior 14 rendered interface journeys remain recorded in the release evidence. Access remains owner-only. Draft-panel geometry and broader hosted/device/accessibility/human acceptance remain open. See [release evidence and next checks](docs/RELEASE.md).

The sixth seat is an extended-table variant; the printed base game supports two to five people. The first multiplayer implementation supports all six seats from the beginning.

During active desktop play, drag the dividers to resize the hand, players, board and action regions. Drag a panel's dotted handle onto another panel to swap their positions, or use its position menu. Keyboard users can focus a divider and use the arrow keys. The Layout menu restores the defaults; layout preferences stay on this device and changing them preserves the current choice. Narrow screens use the panel tabs.

Working documents: [current context](context.md), [execution checklist](plan.md), [project rules](agents.md), and [implementation evidence](docs/IMPLEMENTATION_EVIDENCE.md).

The next experience program is defined in the [UI/UX improvement plan](docs/UI_UX_IMPROVEMENT_PLAN.md): persistent desktop table, readable mobile turns, shared card details, contextual rules, and clear decision/recovery states. Its [28 work packages](docs/ui-ux-backlog.csv) now track the published table/reference, management, adjustable-panel, structured-card, grouped-action, follow-up-context, saved-table and field-validation increments. [Implementation evidence](docs/UI_UX_IMPLEMENTATION_EVIDENCE.md) separates local checks from visual and human acceptance.

Run `npm ci`, then `npm test` for the 371 application checks, including long engine journeys and actual Worker/D1 integration. Run `npm run test:rules` for the 969 selected inherited card checks; nine reviewed prompt assertions are updated during bundling for corrected resource-removal choices. `npm run test:rules:all-contexts` also runs the documented, currently failing Turmoil-only test. Builds use Node 24 or later.

Run `npm run test:browser` for rendered Chromium workspace checks. Run `npm run test:browser:integration` for the real-client/Worker/D1 multiplayer and solo loss/win journeys, using synthetic local dispatch identities. Hosted/device/human acceptance remains open. See [browser setup and evidence limits](docs/BROWSER_TESTING.md).

- [Development and implementation plan](docs/DEVELOPMENT_PLAN.md) — agreed scope, milestones, estimates, risks, and release criteria.
- [Architecture](docs/ARCHITECTURE.md) — Sites hosting, authentication, rules engine, persistence, and multiplayer protocol.
- [Implementation backlog](docs/implementation-backlog.csv) — ordered work packages, dependencies, owners, and acceptance evidence.
- [Validation plan](docs/VALIDATION.md) — rules, privacy, reliability, device, and release tests.
- [Card/rules review](docs/CARD_RULES_REVIEW.md) — independent references, corrections, exact inherited assertion updates, and remaining review limits.
- [Catalog reconciliation](docs/CARD_CATALOG_RECONCILIATION.md) — all 268 names/sets and 250 project/Prelude numbers corroborated, with edition and source-independence limits.
- [Multiplayer preset evidence](docs/MULTIPLAYER_PRESET_EVIDENCE.md) — two-to-six-seat service matrix, both draft directions and saved-pick browser recovery.
- [Long-game evidence](docs/LONG_GAME_EVIDENCE.md) — 727-decision six-player replay, actual Worker timings, and draft-growth protection.
- [Operations and recovery](docs/OPERATIONS.md) — persistence/version behavior and the hosted restore drill still required.
- [Card coverage register](docs/card-coverage.csv) — 268 in-scope definitions, source links, upstream IDs, and local test status. Independent rules and printed-ID review remain pending.
- [Upstream candidate](docs/upstream-baseline.json) — exact revision considered for reuse.
- [Original approved build plan](docs/reference/ORIGINAL_BUILD_PLAN.md) — historical source, preserved from the earlier project chat. Its open questions are resolved in the development plan.

Continue visual reload recovery, fresh sign-in, device checks, and invited-friend validation. Keep the selected game rules and source revision fixed for each saved game.

Project repository: [sdx-labs/terraforming_mars](https://github.com/sdx-labs/terraforming_mars).
