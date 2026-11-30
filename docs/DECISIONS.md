# Implementation decisions

## Six seats from the first multiplayer build

Sean explicitly changed the first implementation to six people. Use six independent accounts and six unique colors. Preserve standard mechanics and label the extra seat as an extended-table mode; this is not a claim that the printed rules support six players. Default Corporate Era plus Prelude provides enough corporation and Prelude offers without duplicating cards. Validate any smaller preset's deck capacity before dealing.

## Replay accepted inputs to restore unfinished decisions

Upstream `Game.serialize()` currently writes an empty deferred-actions array; `Game.deserialize()` regenerates a normal phase prompt rather than serializing every in-flight callback. A raw snapshot is therefore insufficient for the promised exact pending-choice recovery.

Store the initial game configuration, private strong random-generator state, fixed player identities, and every accepted input in revision order. Recreate the initial game and replay accepted inputs to reconstruct outstanding callbacks deterministically. Persistence acknowledges only committed inputs. Measure replay cost on long games before release; add verified safe checkpoints later if needed. A full snapshot can be diagnostic evidence, but it is not initially the recovery authority.

## Isolate Node integration instead of running a Node server on Sites

Bundle the shared TypeScript engine for Web APIs. Replace the upstream database and game-loader entry points with an explicit no-side-effect adapter; the application command store owns persistence. Import only base, Corporate Era, and Prelude manifests. Keep the upstream code and GPLv3 notices together.

The Sites image currently lacks the documented starter and source-workflow helper scripts. Engine adaptation and service tests can proceed independently. Resolve a supported publication build before deployment and record the actual path here; do not claim a local harness is a published Site.

## Commit the complete room recovery record with one conditional write

For the first private-table service, a D1 row contains the room membership, immutable start manifest, accepted engine journal, command receipts, and pause/archive state. A command reads revision N, computes a candidate in request-local memory, then uses one `UPDATE ... WHERE revision = N RETURNING revision` to commit the whole record and revision N+1. A zero-row result is a conflict. Exact retries find the stored actor-bound command ID and payload hash. No independent receipt or membership write can succeed without the corresponding state.

This deliberately avoids treating a multi-statement D1 batch as an application-level conditional transaction. Polling a known revision checks membership first and does not replay unchanged games. The initial document limit is 1.5 MB, leaving room under D1's row limit; validate realistic long games before release. No production schema has been deployed yet; `db/schema.sql` currently supplies the local test harness and needs a supported migration package.

## Treat generated table names and submitted draft picks explicitly

Upstream generates a random display name separately from its game RNG. Omit that name from the rules projection and use the persisted room title. A submitted research-draft pick is locked until the round advances. The upstream optional repick prompt is hidden from the client and rejected by the command adapter; the response explicitly reports that the pick is saved. The long-game investigation demonstrated that unlimited repicks otherwise grow the durable journal while the other five players are still waiting, eventually consuming the save-size budget. This release does not offer draft undo.

## Beginner setup and adapter compatibility

Beginner corporations are available for multiplayer tables with Prelude off, including a mix of beginner and regular corporations. Solo uses the regular corporation selection and Corporate Era. Six regular corporations require Corporate Era or Prelude so that twelve distinct corporation offers exist. Validate these constraints when creating or editing a lobby, before any cards are dealt.

The all-beginner setup already starts the first action before upstream unconditionally relabels the phase as research. Correct that label in the adapter; mixed tables remain in research until their regular selections finish. Test all six beginner hands and resources independently.

Persist `adapterVersion` as well as the engine revision in the start manifest. Rules corrections can change legal choices and serialized option indices without changing upstream source. Reject incompatible saved tables before reads, unchanged-revision shortcuts, or mutations; preserve the record. Retaining compatible adapters or a verified migration is a prerequisite for a future live upgrade, not something the version guard itself provides. See `OPERATIONS.md`.

## Preserve the scope of test evidence

Automated six-account tests use synthetic trusted-header identities. Complete engine simulations and replay comparisons are strong adapter evidence but are not human or hosted browser validation. Keep the exact Turmoil-only inherited-test exclusion visible and retain an all-contexts command that reproduces it. See `IMPLEMENTATION_EVIDENCE.md`.

## Keep UI progress independent of unavailable hosting tooling

The current React interface is bundled into the tested Worker as hashed JS/CSS, using the supplied Worker starter's documented minimum artifact shape. This makes the application HTTP surface testable without inventing hosted D1 metadata or replacing the planned Sites integration. Keep publication pending until the supported hosting/migration workflow is available. Local preview, when available, must be launched and owned by `sites-preview`; its relay failure is an environment limitation, not grounds to change working application code or bypass networking controls.

## Bound replay requests without changing game receipts

Use a separate D1 `replay_budgets` table to admit at most 60 potentially expensive requests per account per UTC calendar minute. A conditional UPSERT handles concurrent Worker instances. Its window never moves backward when an older request arrives late. This is a fixed-window request limit, not a measured hosted CPU guarantee; unchanged-revision polls avoid both replay and budget consumption after authorization.

Budget rejection precedes replay and does not modify the room, its revision, or its command receipts. The client honors the bounded retry interval and keeps the exact pending command on 429: an earlier attempt may already have committed. Do not replace that command with a newly generated ID. Account changes and authentication failures clear private state and pending recovery. The chosen initial limit and exempt routes are documented in `OPERATIONS.md`.
