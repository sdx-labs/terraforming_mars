# Persistence, upgrades, and recovery

Current status: the owner-private Site is live with D1 binding `DB`, `rooms`, and `replay_budgets`; the current version is recorded in `RELEASE.md`. Version 1's native production evidence confirms accepted gameplay saved at revision 12 and, afterward, a fresh saved-game read through the table link followed by client polls at the same revision. The initial create/action/resume flow is verified. Local persistence/migration/restart checks pass. Visual choice comparison, hosted cold-start recovery, backup/export commands, retention, and restoration/rollback behavior remain unverified. Do not promise recoverability from a production backup until the drill below passes.

## Recovery record

The `rooms` table stores `id`, `revision`, `document`, `audience`, and `updated_at`. Preserve all five fields together. The private document contains the immutable start manifest, generator state, seats and user-ID bindings, accepted input journal, actor-bound command receipts, and lobby/lifecycle flags. The audience column is the lookup index for those same memberships; it is not an independent grant of access.

The manifest identifies the pinned engine revision and local adapter version. A full replay reconstructs unfinished choices. Do not replace the journal with an upstream snapshot: that snapshot does not preserve deferred callbacks. Do not edit a saved input, seat ID, generator state, or adapter version to make a failed replay appear compatible.

Every accepted command commits its new document, audience, receipt, and revision in one conditional SQL update. Failed validation or a lost race leaves the previous row intact. A lost HTTP response can follow a successful commit; retry the exact command ID and payload, then use the returned receipt and latest view. Generating a different ID is a new command.

## Optional table-list progress cache

The version 7 implementation adds an optional `progress` object inside a surviving version-1 room document. Accepted starts/decisions populate `{version:1, decisionCount, generation, phase, requiredColors}` from the same authoritative game, before the same conditional save. This is a derived coordination cache, never a substitute for the manifest or accepted journal. No schema migration or adapter bump is needed. Host pause/archive/restore flags override its action indicator, and deletion removes it with the rest of the game.

The list accepts a cache only when its version, journal length, engine/adapter, phase, colors and completion state agree. Older/missing or incompatible caches fall back to basic status and an open-to-view hint. An individual read replays normally for its current view without backfilling the row or changing `updated_at`; the next accepted gameplay input fills the cache. An older compatible server may ignore or preserve the field; if it appends decisions without refreshing it, the journal-length check prevents a stale turn indicator. Do not rewrite or fabricate accepted inputs to populate a summary.

List requests select only metadata inside D1, with the existing authorization/archive filtering and 100-row limit. They do not load full journals/receipts/RNG into the Worker, invoke replay or consume replay budget. The public response maps pending colors to public names and a viewer-specific action flag. The list's last-saved timestamp is the row's `updated_at`, including lifecycle mutations; it is not a presence or last-seen signal.

## Archive, restore and deletion

A host can archive an unfinished lobby, active/paused game or finished game. Archiving sets a lifecycle flag, blocks new gameplay and removes the table from the default active list. The separate archived list is filtered in SQL before the 100-row limit. Restoring clears that flag and retains the manifest, accepted journal, seats and prior pause state. Only the host can archive or restore.

Deletion is an explicitly confirmed host command, allowed at any phase. It requires the exact table name and the reviewed revision. One conditional update replaces the live game document with a version-2 deletion receipt containing only an actor-and-command-bound SHA-256 hash; it clears the audience to `[]`. The row retains its opaque ID, incremented revision and update timestamp. No game title, invitations, players, manifest, cards, history or accepted inputs remain in that live record. The minimal receipt allows the same lost-response retry to succeed after restart and prevents an old create/decision request from recreating the game. Different callers or requests receive 404. An older server rejects the receipt's version before interpreting it as a game.

This is an exception to retaining an ordinary game's recovery journal, authorized only by the host's deliberate deletion. The deleted game cannot be restored through the application. No production game should be deleted for deployment verification. Platform backup retention is not defined by this feature; any future restore drill must reconcile later deletion receipts so it does not unintentionally restore a game the host deleted.

## Limits and monitoring

- One table supports one solo player or two through six human seats. Six is an extended-table variant.
- Writes reject bodies over 16 KB. Complete recovery documents reject growth beyond 1,500,000 bytes before the database update; the prior save remains intact.
- Changed-revision reads and decisions replay the accepted history. Unchanged-revision polls check membership and version compatibility, then return without replay. Measured local timings are evidence about this implementation, not a hosted CPU allowance.
- Native logs for one solo table show a full saved-table read at 66 ms CPU / 147 ms wall time and two successful commands at 15/14 ms CPU / 147 ms wall time. These isolated observations do not establish memory use, long-game capacity, or concurrent six-player limits. See `RELEASE.md` for timing and replay caveats.
- `replay_budgets` atomically limits each authenticated account to 60 potentially expensive requests per UTC calendar minute, shared across its tables. Changed started-game reads, start, replaying started-game commands, and their retry recovery are covered; deletion and its minimal receipt retry do not replay the game and are excluded; a request can perform more than one replay. The fixed window permits a burst across a minute boundary and is not a strict sliding-window or global CPU quota. Identity checks, catalogs, lobby reads, room lists, and authorized unchanged-revision polls do not consume this budget.
- A limited request returns HTTP 429 and `Retry-After` (1–60 seconds) before replay. The client backs off and retains the exact pending command, since an earlier response may have been lost after commit. Authentication failures clear that recovery state. This threshold is an initial private-table operating policy; tune it only with hosted measurements and multiplayer experience.
- Receipts grow the recovery record alongside accepted inputs. Submitted draft picks are locked to prevent repeated optional repicks from adding history without advancing play. Do not prune receipts or accepted history without a replacement deduplication/recovery design. See the long-game evidence for measured growth and remaining limits.
- Log request outcome, error code, revision, duration, and byte counts if operational telemetry is added. Do not log request bodies, private projections, manifests, journals, identity headers, email addresses, or full engine errors.

## Version rollout

1. Keep the source commit, engine revision, adapter version, dependency lock, build artifact, and generated migration history for every deployed version.
2. Run the application and selected inherited rules checks against that exact source. Recheck hosted identity and storage integration when either changes.
3. Inventory active saves by their recorded versions before deploying any rules or input-order change. An incompatible save currently returns `503 saved_version_unavailable` without modifying it; compatibility is not inferred from matching TypeScript types.
4. Before the first live rules upgrade, implement and verify routing to retained compatible adapters or a proven journal migration. The current single-adapter guard prevents silent reinterpretation but does not keep an older game playable on a newer adapter.
5. Keep database migrations additive and backward compatible for any supported rollback window. Never edit an applied migration or assume reverting code also reverts data.

No production games were created by the deployment workflow. Adapter version 2 introduces corrected optional resource-removal choices and the all-beginner starting-phase correction. Older local fixtures are intentionally rejected rather than relabeled.

## Hosted restore drill still required

Use the supported Sites database backup/export facility once available. Verify its actual consistency guarantees and restoration mechanism; no hosted facility is assumed here.

1. Obtain a consistent backup of complete room rows and the applied migration history. Keep it in a restricted location outside source control and application logs. A backup contains every player's hidden cards and account bindings.
2. Restore into an isolated database using the same schema and the exact recorded engine/adapter. Do not overwrite the live database during a drill.
3. Check row IDs, revisions, receipt sets, and audience membership against the backed-up source. Replay representative rooms in setup, drafting, payment, chained placement, and finished states.
4. Compare each seat's authorized view to the pre-backup fixture. Check an outsider is denied, a recorded exact retry has no second effect, and one next legal command commits once.
5. Record the backup time, restored revision range, source/build identifiers, checks, recovery duration, and any lost interval. Establish retention and acceptable recovery objectives from actual platform capabilities before claiming them.

The existing Worker restart test preserves a disk-backed local D1 database across Worker recreation. That proves process restart behavior; it does not prove restoration from a production backup.

The `replay_budgets` table is operational throttle state, separate from game recovery. Restore the schema as well as `rooms`; decide how to reset expired budgets during an operational restore. Never mix throttle counter changes into game revisions or truncate accepted decisions to reduce load. Production migrations must create both tables before the corresponding Worker is deployed.

## Failure response

For a rules-version mismatch, preserve the row and restore its compatible adapter. For a replay error, preserve the failing row and source version for restricted investigation; the public API intentionally suppresses raw engine exceptions. For a capacity error, preserve the save and investigate a compatible storage/replay change. Do not clear receipts or truncate the journal to resume play.

For stale revisions, refresh and let the player review the new choice. For authorization errors, clear private client state and re-establish the correct signed-in account. Application room invitations and Site sharing are separate access layers; granting one does not grant the other.

The client distinguishes terminal table failures from uncertain transport/server failures. Exact `507 table_capacity` and `503 saved_version_unavailable`/`version_unavailable` responses release the local pending retry and return to the table list with the explanation; the saved row is not deleted or changed. Unknown 5xx, storage outages, network failures, and 429 keep the original command for safe retry. This prevents a preserved but temporarily unusable table from locking the whole account interface.
