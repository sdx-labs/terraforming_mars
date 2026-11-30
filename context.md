# Project context

Last updated: November 30, 2026 (Eastern Time).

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
- Backend lobby commands support profile, settings, and invitation edits before start, with occupied-seat protection. UI exposes profile changes; settings/invitation edit controls remain to be added.

## Sites state

- Registered private, unpublished Site: `appgprj_6b0d9e90cdfc819189d70e26ce2587ce`. Exact identity persisted in `.openai/hosting.json`; reuse it, never create another Site for this project.
- Expected origin (not live): `https://mars-private-table.deep-boar-8280.chatgpt.site`.
- `get_site` confirmed owner-only custom access and `external_visitor_invites_enabled: true`. No invitations sent; no sharing changes.
- Source credentials were kept in tool-session memory only. Refresh them with the existing Site ID when needed. Preserve the GitHub remote and use a separate Sites deployment checkout.
- Documented Sites setup/build/source helpers were not found. Attempts to read executable Vinext template files through cloud skill resources also failed; README/capability resources are accessible. The actual managed `sites-preview` launch failed with `relay could not open browser port 4173: timed out waiting for relay readiness`; status then reported stopped. No browser was opened. Do not replace preview infrastructure or retry without evidence of recovery. `scripts/dev.mjs` runs the built Worker with local D1 when launched by the preview daemon, with no mock identity injection. See `docs/HOSTING_SETUP.md` for the supported-format evidence and remaining gaps.

## Verification and limits

Commands: `npm test` (builds both artifacts before tests), `npm run test:rules`, and `npm run test:rules:all-contexts`.

Application checks: 56 checks passed in the full `npm test` run; two additional real-model React render checks then passed separately. Build passed after the final UI changes. These cover six-seat privacy and turns, pending-choice recovery, complete game/drafting replay, Worker/D1 concurrency and restart, all 2–6-player seat counts, independently calculated scoring and award ties, solo win/loss boundaries, card catalog completeness, prompt/payment validation, client revision guards, real starting-card rendering, and accessible board target markup. The six-player simulation uses 120 decisions (174 with drafting); these simple fixtures do not establish long-game or hosted limits.

The root Worker no longer returns a placeholder. HTTP tests verify the HTML, hashed JS/CSS, security headers, and authenticated catalog. Full browser interaction, actual hosted sign-in, and six human sessions are still unverified.

Inherited cards: all 268 registered test files are bundled; 969 checks passed and one failed in the first all-contexts run. The exact `RegolithEaters Can act with reds, 3MC` case enables unsupported Turmoil and overwrites a pending prompt in its helper. `test:rules` excludes that case; `test:rules:all-contexts` preserves it and currently fails. Do not claim every inherited context passes. No upstream source/test was edited.

The 268-entry register records imported engine status, inherited test status, and upstream metadata IDs. Original functional summaries are authored for all 268 definitions, checked against pinned behavior and metadata. Independent rulebook/printed-ID verification remains pending. See `docs/IMPLEMENTATION_EVIDENCE.md` for evidence and limitations.

## Next working steps

1. Resolve supported Sites/Vinext setup and D1 migration packaging without disturbing the verified engine/service boundary. The custom Worker bundle is an integration harness, not a decision to discard the planned Sites frontend integration.
2. Browser-test the implemented UI once the managed preview relay recovers. Verify complete nested choices, stale-tab conflicts, identity switching, phone/tablet layouts, and six authenticated seats; do not treat server-rendered markup tests as browser QA.
3. Expose the existing pre-start settings/invitation editing commands in the lobby; finish beginner-corporation preset handling, comprehensive per-card/printed-ID review, and long-game replay/load checks. History, rematch, solo/results, and original card summaries are now implemented.
4. Validate all supported prompt/card families, independent scoring and solo-win fixtures, realistic longer games, and all seat counts through six.
5. Complete browser/device/accessibility checks, hosted identity/D1 checks, private publication, and an actual invited-friend join/resume flow before completing the goal.

The active goal is to implement iteratively while maintaining this file, `plan.md`, and `agents.md`. Do not stop at the engine demo. After any interrupted operation, inspect its result before repeating it. Keep the goal active while meaningful progress remains possible; an unavailable helper alone is not a reason to stop independent work.
