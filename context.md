# Project context

Last updated: November 30, 2026 (UTC).

## Objective and latest decisions

Implement and privately publish a complete Terraforming Mars game through ChatGPT Sites. Scope includes base game, Corporate Era, Prelude, optional research drafting, official solo modes, mixed live/asynchronous play, and invited-email access.

Sean's latest instruction: **the first multiplayer implementation must support six people**, not only a two-player milestone. Six seats must have independent identities, private hands, synchronized public state, legal turns, and persistent resume. Six-player play is an extended-table variant beyond the printed base game's player range; retain standard mechanics and explicitly test the extra seat.

## Current implementation

- Project: `/workspace/terraforming_mars`; GitHub origin `https://github.com/sdx-labs/terraforming_mars.git`, development branch `work`.
- Upstream source/tests vendored from exact commit `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e`. GPLv3 retained; no original artwork or upstream client UI imported. Research checkout: `/workspace/terraforming-mars-upstream`.
- `src/engine/` bundles the engine for Web APIs, replaces Node database/loader effects, enables only base/Corporate Era/Prelude manifests, and produces explicit private/public view models.
- Recovery authority is a strong-random initial manifest plus ordered accepted typed inputs. Replaying reconstructs in-flight callbacks, including Great Aquifer's second ocean. Upstream raw snapshots discard deferred actions; do not substitute them for the journal.
- `src/server/` binds seats to Sites-provided user IDs after invitation-email matching. Six seats join independently. The host starts the table; decisions, pause/resume, and completed-game archive use revision checks and receipts.
- One D1 row holds the complete room recovery record. A single conditional SQL update commits state, membership, receipts, and revision together. No runtime schema creation. `db/schema.sql` currently supplies tests only and needs a supported hosted migration package.
- `src/client/` now implements the React table: six-seat lobby and solo creation, original SVG Tharsis board, private card choices/hand, all 13 supported prompt types, payments/targets, public players, history, scoring, pause/archive/rematch, polling, and actor-bound lost-response retry. Browser QA remains unverified.
- The same Worker now serves hashed embedded JS/CSS, HTML, and an authenticated immutable catalog containing 268 original functional summaries plus seven standard projects. Public source metadata is stripped. `scripts/build.mjs` copies the hosting manifest to `dist/.openai/hosting.json`; hosted D1 configuration is still unresolved.
- Lobby settings, invitations, and seat profiles now have working editors with explicit Apply/Discard and revision guards. Joined seats cannot be reassigned. Multiplayer beginner corporations are supported with Prelude off, including mixed beginner/regular tables; solo retains normal corporation selection.
- Adapter version 2 corrects optional partial/self resource-removal choices without editing the pinned vendor tree. It fixes the all-beginner starting-phase label and locks submitted research-draft picks until the next round. Incompatible saved adapters return a preservation error instead of silently replaying changed rules.
- Private-state clearing now also handles HTML 401/403 responses from the hosting access layer. Pending draft selections have a dedicated saved/waiting state.
- A separate D1 `replay_budgets` table atomically limits each account to 60 potentially expensive requests per UTC calendar minute. Unchanged-revision polls remain exempt after authorization. HTTP 429 supplies a bounded retry interval; the client backs off while preserving the exact uncertain command. Production migrations must create both tables; no hosted schema is deployed.
- Known terminal capacity/version errors now release the local retry and return to the table list with the server explanation; uncertain network/server failures remain retry-safe. Simultaneous setup/research/drafting displays actual public readiness, not the stale turn marker. Card and input warnings explain consequences, including a currently unplayable Prelude being discarded for 15 M€.

## Sites state

- Registered private, unpublished Site: `appgprj_6b0d9e90cdfc819189d70e26ce2587ce`. Exact identity persisted in `.openai/hosting.json`; reuse it, never create another Site for this project.
- Expected origin (not live): `https://mars-private-table.deep-boar-8280.chatgpt.site`.
- `get_site` confirmed owner-only custom access and `external_visitor_invites_enabled: true`. No invitations sent; no sharing changes.
- Source credentials were kept in tool-session memory only. Refresh them with the existing Site ID when needed. Preserve the GitHub remote and use a separate Sites deployment checkout.
- Documented Sites setup/build/source helpers were not found. Attempts to read executable Vinext template files through cloud skill resources also failed; README/capability resources are accessible. The managed preview relay timed out. After the cloud browser workspace successfully initialized, one further `sites-preview start` attempt still failed with `relay could not open browser port 4173: timed out waiting for relay readiness`; status reported stopped. No browser page was opened. Do not replace preview infrastructure or retry without new evidence of recovery. `scripts/dev.mjs` runs the built Worker with local D1 when launched by the preview daemon, with no mock identity injection. See `docs/HOSTING_SETUP.md` for the supported-format evidence and remaining gaps.
- Latest native inspection still reports owner-only access, version 0, and no live URL. A refreshed source credential is `http_extra_header`, not the documented ordinary-Git `work_proxy` mode. No supported header construction was found outside the missing helper. Exact plugin-root helper resource paths also fail, and the starter supplies its Sites build integration as local `scripts/vite/` source rather than a named public package. No source read/push or publication occurred. Remote-build fallback exists but still requires pushed source and valid D1/migration declarations; details and failed paths are recorded to avoid repeating the same probes.

## Verification and limits

Commands: `npm test` (builds both artifacts before tests), `npm run test:rules`, and `npm run test:rules:all-contexts`.

Application checks cover six-seat privacy and turns, pending-choice recovery, complete game/drafting replay, Worker/D1 concurrency and restart, all 2–6-player seat counts, independently calculated scoring and award ties, solo win/loss boundaries, catalog completeness, prompt/payment validation, client revision guards, real starting-card rendering, and accessible board target markup. The full application run passed 113 tests. Targeted history/privacy checks cover actual six-seat setup, research, and every draft round, plus private draws/discards and intentionally public reveals. Budget checks cover concurrent admission, delayed older requests, restart, per-account isolation, no save mutation, and exact retry after throttling. The latest seven checks cover terminal retry cleanup, public readiness/replay, and a naturally dealt PhoboLog/Business Empire/Donation setup with both Prelude play orders. These projection/UI fixes do not change saved-input semantics; adapter version remains 2.

A longer six-player fixture completes 727 accepted decisions over 11 generations with 130 project cards played. All six final views exactly match fresh replay. Actual Worker/D1 checks cover the 600-decision checkpoint, six concurrent readers, rejected input, retries, and draft-pick locking. The persisted checkpoint with receipts is 171,697 bytes. Local wall timings and their limits are in `docs/LONG_GAME_EVIDENCE.md`; hosted CPU and memory remain unmeasured.

The root Worker no longer returns a placeholder. HTTP tests verify the HTML, hashed JS/CSS, security headers, and authenticated catalog. Full browser interaction, actual hosted sign-in, and six human sessions are still unverified.

Inherited cards: all 268 registered test files are bundled and the selected gate passes 969 checks. Nine exact prompt assertions are updated in memory during bundling to cover the newly legal removal choices; every selected test and its original resource/terraforming checks remains. `--raw` reproduces the nine obsolete-assertion failures. The exact `RegolithEaters Can act with reds, 3MC` case enables unsupported Turmoil and overwrites a pending prompt in its helper. `test:rules` excludes that case; `test:rules:all-contexts` preserves it and currently fails. Do not claim every inherited context passes. No upstream source/test was edited. See `docs/CARD_RULES_REVIEW.md`.

The 268-entry register records imported engine status, inherited test status, and upstream metadata IDs. Original functional summaries are authored for all 268 definitions, checked against pinned behavior and metadata. A targeted independent rules/FAQ review corrected resource-removal wording, tag interactions, and specific card summaries. A separate physical-card index corroborates all 268 names/sets and 250 project/Prelude numbers; its printing is unidentified and corporation numbers are absent. Costs and tags match other static encodings whose independence or edition provenance is unverified. Keep full card/edition review open; see `docs/CARD_CATALOG_RECONCILIATION.md`. `docs/OPERATIONS.md` records the recovery model, upgrade guard, request budget, and hosted restore drill still required.

## Next working steps

1. Resolve supported Sites/Vinext setup and D1 migration packaging without disturbing the verified engine/service boundary. The custom Worker bundle is an integration harness, not a decision to discard the planned Sites frontend integration.
2. Browser-test the implemented UI once the managed preview relay recovers. Verify complete nested choices, stale-tab conflicts, identity switching, phone/tablet layouts, and six authenticated seats; do not treat server-rendered markup tests as browser QA.
3. Finish comprehensive per-card/edition review using a source with adequate provenance. The metadata comparison and seven targeted history/privacy checks are complete within their stated scopes. Lobby editors, beginner presets, history, rematch, solo/results, and original card summaries are implemented and locally checked.
4. Establish hosted CPU/memory budgets and a verified backup/restore drill; validate/tune the implemented request budget under hosted load. Retain adapter compatibility for future live upgrades. Local replay measurements and request throttling do not establish hosted capacity.
5. Complete browser/device/accessibility checks, hosted identity/D1 checks, private publication, and an actual invited-friend join/resume flow before completing the goal.

## Blocked release continuation

The last implementation commit is `9a73136`; its 113 application checks passed and the working tree was clean when this continuation began. The resumed executor is ready, but its skill catalog is still empty and a bounded search of `/workspace`, `/opt`, and `/usr/local/lib` found none of `site-workflow.mjs`, `project-setup.mjs`, or `build-site.mjs`. No new runtime recovery evidence justifies repeating the preview or failed resource probes.

Three consecutive continuations have now produced no further independent implementation progress after the readiness fixes. The executor resumed successfully each time, but its skill catalog remains empty and tool discovery exposes no new setup/build/source-helper capability. The goal is blocked pending external restoration of the supplied Sites helpers/starter and authoritative D1 packaging contract. This count excludes the earlier turns that still produced substantive implementation fixes. Do not create extra features or rerun unchanged passing suites merely to keep working. The exact restoration and resumption sequence is in `docs/HOSTING_SETUP.md`.

The objective remains implementation and private publication, not a completed local demo. It is paused as blocked, not marked complete. Resume from the committed build when the integration becomes available or the user supplies a supported environment change, resetting the blocked-continuation count when the user resumes the goal. Preserve the existing Site identity and private audience. Continue maintaining this file, `plan.md`, and `agents.md`; inspect interrupted operation results before retrying them and keep the goal active whenever meaningful progress is possible.
