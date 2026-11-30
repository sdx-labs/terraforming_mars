# Terraforming Mars private game table

A persistent online table for Sean and friends, delivered through ChatGPT Sites. The first release covers the original game with Corporate Era and Prelude, private games for 2–6 players, and official solo play.

**Current stage:** Six-player engine, persistent service, and React interface implemented with automated checks. Browser QA and hosted integration remain pending. A private, unpublished Site is registered; no playable Site has been deployed.

The sixth seat is an extended-table variant; the printed base game supports two to five people. The first multiplayer implementation supports all six seats from the beginning.

Working documents: [current context](context.md), [execution checklist](plan.md), [project rules](agents.md), and [implementation evidence](docs/IMPLEMENTATION_EVIDENCE.md).

Run `npm ci`, then `npm test` for engine journeys and actual Worker/D1 integration tests. Run `npm run test:rules` for the 969 inherited card checks in the current test selection. `npm run test:rules:all-contexts` also runs the documented, currently failing Turmoil-only test. Builds use Node 24 or later.

- [Development and implementation plan](docs/DEVELOPMENT_PLAN.md) — agreed scope, milestones, estimates, risks, and release criteria.
- [Architecture](docs/ARCHITECTURE.md) — Sites hosting, authentication, rules engine, persistence, and multiplayer protocol.
- [Implementation backlog](docs/implementation-backlog.csv) — ordered work packages, dependencies, owners, and acceptance evidence.
- [Validation plan](docs/VALIDATION.md) — rules, privacy, reliability, device, and release tests.
- [Card coverage register](docs/card-coverage.csv) — 268 in-scope definitions, source links, upstream IDs, and local test status. Independent rules and printed-ID review remain pending.
- [Upstream candidate](docs/upstream-baseline.json) — exact revision considered for reuse.
- [Original approved build plan](docs/reference/ORIGINAL_BUILD_PLAN.md) — historical source, preserved from the earlier project chat. Its open questions are resolved in the development plan.

Continue M0's Sites integration check and M1's browser validation. Keep the selected game rules and source revision fixed for each saved game.

Project repository: [sdx-labs/terraforming_mars](https://github.com/sdx-labs/terraforming_mars).
