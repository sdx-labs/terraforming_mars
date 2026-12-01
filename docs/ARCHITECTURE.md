# Terraforming Mars application architecture

**Status:** Original design baseline with implemented-boundary updates, November 30, 2026. The Worker adapter, atomic persistence and private Site are implemented; remaining release acceptance is tracked in [the execution plan](../plan.md).

## Implemented boundary update

The first verified adapter and persistence implementation is described in [DECISIONS.md](DECISIONS.md) and [IMPLEMENTATION_EVIDENCE.md](IMPLEMENTATION_EVIDENCE.md). Recovery uses a private initial manifest plus accepted-input replay because upstream raw snapshots do not retain pending callbacks. D1 commits the full room recovery record and receipts in one revision-conditional statement. The logical records below describe responsibilities; they are not separate transactional writes in this implementation. The frontend and generated migration history are packaged into the deployed Sites Worker artifact; [RELEASE.md](RELEASE.md) preserves exact source and hosted evidence.

The version 7 implementation adds an optional, versioned public-progress cache to that same atomic record. Table lists retrieve selected metadata inside D1 without replaying or transferring recovery payloads to the Worker. Journal-length/engine/adapter checks reject stale or incompatible caches; older saves retain a neutral list entry and get a cache on their next accepted move. Full table reads still replay their original journal. [Operations](OPERATIONS.md) describes the compatibility and recovery boundaries.

## Runtime and component boundaries

```mermaid
flowchart TD
  A[Player browser] --> B[Sites access and ChatGPT identity]
  B --> C[Vinext routes and game authorization]
  C --> D[Command validation and rules adapter]
  D --> E[Pinned TypeScript rules engine]
  D --> F[D1 game storage]
  F --> G[Public and seat-specific projections]
  E --> G
  G --> A
```

Use the Sites Vinext starter, TypeScript, React, and the supplied build integration. The hosted entry point is a Worker ES module with a fetch handler. Sites documentation specifies a 128 MB isolate and HTTP-based external connections; raw TCP is unavailable. Native SQLite bindings, process-local durable state, or a persistent Node HTTP process cannot be assumed to work there. An optional dependency in the upstream package does not become Worker-compatible merely because it is omitted from installation.

D1 holds durable application records. R2 remains unused initially unless archive or asset requirements justify it. Browser storage holds preferences only; it is not the source of truth for games, membership, or hidden decisions. An in-memory cache can improve performance but must be disposable without changing correctness.

The browser handles display and unsubmitted input. It sends commands, not authoritative resource totals or board states. All legality, effective cost, card effects, randomness, scoring, and state changes are checked on the server. Keep server engine imports out of the client dependency graph when they expose state or unnecessary code.

## Engine adapter

Wrap the pinned engine with a small interface:

- `createGame(config, randomSource)` creates the initial authoritative state.
- `describeDecision(state, seat)` returns a typed pending prompt and permitted input bounds for that seat.
- `applyCommand(state, actor, command)` validates and returns the next state and visibility-tagged events.
- `serialize(state)` and `restore(snapshot, versions)` preserve all outstanding decisions, deck order, resources, randomness, and turn bookkeeping.
- `project(state, viewer)` produces a deliberately limited response model.

The adapter may use upstream's existing prompt and serialization types. Avoid replacing proven rules behavior just to make it look like a pure reducer. Isolate database, logging, time, random generation, and process environment access behind injected dependencies. Import only the selected card sets into the enabled configuration, even if the engine bundle contains additional modules.

Serialize typed decision data, never arbitrary functions or closures. The upstream save schema includes deferred actions and randomness, but compatibility must be tested through actual restore and continuation, not inferred from its type declarations. Pin engine, rule preset, content, and save-schema versions on every game. [Upstream serialized game](https://github.com/terraforming-mars/terraforming-mars/blob/ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e/src/server/SerializedGame.ts)

Production uses an unpredictable server-generated seed or recorded random outcomes. A test seed enables reproducible fixtures. Neither a production seed, RNG state, future deck order, nor full serialized state is included in any player projection. Replays for players reconstruct only their authorized view; a raw debugging replay is restricted administrative data.

## Identity and access

Sites owns hosted authentication. Use the starter’s server-only identity helpers and stable `oai-authenticated-user-id` identity. The email header is used to match an initial invitation; then bind the seat to the stable Site-local user ID. Treat display name and email as display/invitation fields, not interchangeable account IDs. Never trust an email, seat owner, or host flag sent by the browser.

Use two separate access checks: permission to visit the Site, then membership in the specific game. Every game read and mutation checks both identity and membership. A Site owner is not automatically entitled to see a friend’s private hand through the application. Operational access to server data is a separate trust boundary and is not claimed to be cryptographically hidden from the service operator.

Create new Sites owner-private. Inspect the returned Site configuration for supported external visitors before inviting friends. During the authorized playtest, configure only the intended invited audience. Do not switch to public access to get around an unavailable invitation path. A game invite link is a locator plus an expiring, single-use enrollment token; it grants no access without the matching verified identity. Hash invitation tokens at rest and redact them from logs.

Apply expiration and revocation to invitations. Once accepted, an invite cannot be claimed by another account. Revoking membership blocks later reads and commands. In-progress game handling is explicit: freeze the removed seat and let the group pause or abandon the table. Host ownership changes must be deliberate and audited; they must not implicitly transfer a playing seat or reveal hidden data.

The exact supported sign-in experience and friend-access method are M0/M1 findings. Do not add a separate OAuth or email magic-link stack unless the existing Sites integration cannot meet the requirement and a replacement has been designed.

## Durable records

| Record | Essential fields and purpose |
| --- | --- |
| User | Site user ID, chosen display name; minimal account metadata. |
| Game | Opaque game ID, host ID, immutable config/version identifiers, lifecycle status, current revision, timestamps. |
| Membership | Game ID, Site user ID, seat ID, role, active/revoked status; uniqueness prevents duplicate seat claims. |
| Invitation | Game ID, allowed email, token hash, expiry, redemption state; private server data. |
| Authoritative snapshot | Game ID/revision, serialized state, schema version, state checksum, engine version. Includes hands, decks, choices, and pending effects. |
| Command receipt | Game ID, actor ID, command ID, payload hash, accepted revision and outcome; durable deduplication. |
| Event | Game ID, revision, event order, type, audience, sanitized payload. Supports history, recap, and investigation. |
| Player cursor | Game ID, user ID, last-seen revision; personal recap position, not a game-state mutation. |

Use indexes for game membership, latest revisions, receipts, and ordered events. Use integer game quantities with validated bounds. Do not scatter authoritative state across many resource rows without a transactional reason; one complete game snapshot is a practical starting point for a small turn-based game.

Keep migrations schema-only, generate and review SQL before release, and use Sites’ supported migration workflow. Local and production databases are separate. Do not create or alter tables inside request handlers. Measure state size and serialization cost early, especially with long logs; store history separately and paginate it.

## Command commit protocol

Every gameplay command carries `commandId`, `expectedRevision`, `promptId` when applicable, a command type, and validated choice data. The server derives actor and game membership from authenticated state. A command ID is unique within its game and actor, and a repeated ID with different content is rejected.

1. Authenticate, authorize, and validate the input schema and size.
2. Look for a receipt. An already-accepted identical command returns its prior acknowledgement and a currently authorized projection.
3. Read a consistent current snapshot. Reject a stale expected revision or obsolete prompt with a conflict response; do not reinterpret the choice against a new state.
4. Run the engine against a request-local copy. Resolve automatic effects until completion or the next legitimate player decision.
5. Commit the new snapshot/revision, command receipt, and ordered events atomically, guarded by the expected revision and applicable membership state.
6. Return success only after persistence succeeds. Other clients learn of the new revision through their next poll.

A conditional update that affects zero rows is a conflict, not a successful move. D1 `batch()` alone does not guarantee correct application semantics: every dependent write must be tied to the successful revision claim, and partial state/receipt/event results must be impossible. M0-05 must demonstrate the chosen SQL protocol with real concurrent requests and injected failures before it is used for gameplay.

Do not hold a database transaction open while a person chooses a tile or card. Persist the completed part of the action together with its typed pending prompt; the next response is a new authorized command. Other gameplay waits when the rules require it. Simultaneous research or setup submissions are still serialized through the same revision protocol, with prompts tied to each seat. A conflicted client reloads and asks for a deliberate resubmission when needed.

After a timeout, the client first retries the same command ID or checks its receipt. It does not generate a new command ID and risk spending twice. Mark a submission as pending until acknowledgement. A lost response after a successful commit must be recoverable without repeating the effect.

## API and view models

| Endpoint family | Contract |
| --- | --- |
| Create/list games | Authenticated user sees only their eligible games; creation validates supported presets. |
| Invite/redeem | Host-only invite management and identity-bound redemption; no email-sending integration is assumed. |
| Read game | Authorized public view plus only the viewer’s private hand/decision; includes current revision and config. |
| Read events since revision | Paginated visible events; no deck contents or hidden card names in public draw events. |
| Submit command | Validated envelope and the atomic commit protocol; structured safe errors. |
| Read receipt | Limited to the authenticated actor’s relevant command; supports response-loss recovery. |
| Archive/rematch | Explicit lifecycle actions; finished results remain immutable. |

Projection code uses allowlists of fields. Never serialize the whole game and hide unwanted data with CSS. Inspect private choice options, error details, logs, rendered server payloads, route prefetches, and browser caches for leaks. Keep responses containing game data private/non-cacheable; any deliberate server cache is keyed by game, viewer, authorization, and revision. Clear user-specific browser state at sign-out or account change.

Apply same-origin/CSRF protections to cookie-authenticated writes, validate request origins, escape display names and text, and rate-limit abusive requests and repeated invite attempts. Errors describe the caller’s own invalid action without revealing another player’s cards or choices. No client-provided player identifier can substitute for server authorization.

Award comparison adds `game.awards[].scoreBasis` as presentation metadata on the authorized view. It labels the existing upstream award counts as current, after-production estimates, or final. It is not stored in the room or journal, invokes no action callback, and does not expose private VP totals. Milestone condition flags remain distinct from affordability and the actual offered command; clients compare public counts without calculating an authoritative result.

History projection retains only public and viewer-reserved records before assigning viewer-relative sequence numbers. Additive visibility and generation metadata never includes reserved identities, global log offsets or replay-generated timestamps. Generation follows explicit public markers. Activity filters/paging are client presentation only; the table response still contains complete authorized history, and no seen-event cursor or private search text is stored in browser preferences or the durable room.

Ordinary-turn project explanations observe the existing synchronous `Player.getActions`/`canPlay` payment and requirement checks. Delegates run exactly once with their original receiver, arguments, return and error behavior. Per-call traces are restored in `finally`, and a WeakMap binds the resulting failures to the exact returned menu. Projection reads these records only for the current normal-turn menu and filters to the viewer's own hand. It never calls an eligibility method or callback to explain a card. The additive `actionContext.unavailableProjects` distinguishes effective payment/reserved-resource failure, observed requirement failure (including modifiers), and an unspecified remaining play condition. Combined tag checks may retain a group-level explanation. No details are inferred for another player or a follow-up prompt. Existing prompt availability remains authoritative. Observer state is reconstructed through replay and never serialized; adapter 2, input order, vendor, catalog and schema stay unchanged. Future engine upgrades must re-audit the observed call boundaries and retain the comparison tests against an unobserved bundle.


Standard-project explanations add `actionContext.unavailableStandardProjects`, restricted to disabled entries in the viewer's actual normal-turn standard-project menu. The original `StandardProjectCard.canAct` result supplies payment failure; the pinned City/Greenery bespoke check supplies an empty-placement-list result. Per-space payment checks remain inside that placement check and cannot overwrite its reason with one rejected space's cost. No extra board scan or rule evaluation is performed. Existing warnings remain separate from eligibility: Asteroid/Aquifer can remain legal after temperature/oceans complete. All project-row warnings are linked to their choose/rules controls and displayed before selection; the selected details do not repeat them. Discounts are observed at their actual cost, and post-payment refunds are not treated as funds available to pay. Buffer Gas appears only when the selected solo preset offers it. Sell Patents and special standalone prompts retain existing behavior.


Reusable-action diagnostics add `actionContext.unavailableCardActions` for the viewer's unused, unoffered tableau actions in the exact ordinary-turn menu. Observers preserve the original data-defined and supported bespoke action gates. They capture failed payment/draw checks and UNMI's prerequisite, and diagnose literal mandatory stock shortfalls after an observed failed root behavior using own stock; heat comes from the existing heat query. Alternative branches and unsupported conditions retain a general explanation. Accepted offers and public used-state remain authoritative; another player's availability is never derived. The metadata is ephemeral and replay-derived. Card status text describes its rules/selection controls without storing private details in preferences.

The upstream `Server.getPlayer` already calls `getPlayableActionCards` when building each public-player model, for an available-action count that this adapter does not expose. Those pre-existing display-model checks are unchanged and outside diagnostic capture. The new explanation projection adds no eligibility, payment, draw, heat or RNG calls. Comparison against a bundle with the observers removed checks all 38 supported reusable actions under scarce, funded and empty-deck conditions, including original menus/warnings and gate counts. This distinguishes the metadata's read-only behavior from the pre-existing upstream model pass; earlier references to no extra projection checks concern the diagnostic additions.

## Synchronization and recovery

Poll a lightweight version or view endpoint while the table is visible. Begin around two seconds, back off when idle, stop while hidden, and refresh immediately on focus. Request only newer visible events where appropriate. Keep board changes revision-ordered and avoid applying an older response after a newer one.

If the browser goes offline, show the last confirmed state and a disconnected notice. Unsubmitted selections may remain local, but no gameplay is accepted offline. On return, refresh authoritative state and check any uncertain command before allowing a new one. Presence is informational and never controls turn legality.

An unfinished game has no automatic expiry. Production retention and backup policy is finalized in M5 using the platform’s actual capabilities. Before deleting or compacting data, preserve required receipts, current state, and the agreed recovery history. Private full-state exports must not be exposed as ordinary player downloads.

## Target module layout

These paths describe the future implementation; only documentation exists at this baseline.

```text
app/                       Sites routes, auth helpers, UI pages
components/game/           Board, cards, resource panel, prompt controls
src/server/auth/            Membership and invitation authorization
src/server/game/            Command service, views, event filtering
src/engine/                Pinned engine adapter and isolated dependencies
src/rules/                 Supported presets and content manifest
db/                        D1 schema and generated migrations
tests/                     Rules, adapter, persistence, privacy, UI checks
docs/                      Plan, coverage register, decisions, runbook
.openai/hosting.json        Site identity and supported bindings after creation
```

Use inherited Mocha tests where preserving them avoids migration work, a focused application test runner for new code, and approved browser QA for user flows. Do not add several redundant test frameworks to the runtime bundle. CI should validate types, relevant tests, deck completeness, and the production build. Linting can be added if the repository adopts it; it is not a substitute for behavioral checks.

## Deployment contract

Use a separate checkout for publishing through the Sites source helper. Preserve the project’s GitHub origin. Track the development commit, Sites source commit, engine revision, migration version, artifact, Site version, and deployment ID together.

Inspect the audience before publishing; preserve the intended private/invited audience. Build with the supplied Sites integration, package the exact verified source, and use native publishing tools. Follow the deployment until terminal success or an actionable failure. An old build is not a database rollback: migrations must remain compatible with the chosen rollback path.

Before adopting a hosted engine, finish M0 evidence for Worker imports, startup/CPU/memory behavior, snapshot restore, concurrency, and actual sign-in/access. The 128 MB memory ceiling is documented; the Site’s effective CPU, request, database, and audience limits must be checked in the selected account.
