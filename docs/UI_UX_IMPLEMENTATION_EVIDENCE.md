# UI/UX implementation evidence

November 30, 2026 (America/New_York). This record follows the [UI/UX plan](UI_UX_IMPROVEMENT_PLAN.md). Versions 2–4 delivered the first table/reference/recovery, game-management, adjustable-panel and structured-card increments. **Version 5** adds grouped turn choices and current card-action state from source `545f0061a9c52c94e94d675a3e29d51aec2e2be0`. Native deployment and exact source provenance are confirmed in [RELEASE.md](RELEASE.md), with owner-only access preserved. The complete program remains in progress.

## Version 5: grouped turn choices and card-action state

Ordinary turn menus now group cards, standard projects/resource conversion, milestones/awards and ending the turn. The authorized projection adds `actionContext` with group IDs and original option indices. It inspects the existing input classes and the pinned normal-turn titles; it never calls an action, recreates the legal menu or reorders its actual options. Unknown options have an Other actions group. Setup, waiting and follow-up decisions do not receive ordinary-turn grouping. The client validates complete index coverage and falls back to the full original menu if metadata is missing or incompatible.

Played action cards show public **Used this generation** or **Not used this generation** labels. Only the requesting player's tableau can show current availability, using the actual `selectBlueCardAction` prompt and its enabled cards. Unused own actions missing from a complete normal-turn menu show **Action unavailable now**; no resource/requirement reason is invented. Other players never receive inferred availability. Paused, archived or pending-request states disable selection and replace the available label with the current blocking message.

An offered own tableau action has a **Choose action** control. It selects the original nested response and moves focus to the decision region; a separate **Use [card] action** confirmation submits. Hand selection now moves focus there too. Ordinary target, sell/purchase and multi-part choices cannot be mistaken for card-action shortcuts. Branch drafts are cached as edited, so selecting from the tableau and then returning to a project retains its payment. Existing card inspection, panel relocation and reset remain separate from game commands.

The focused action/interaction run passes **24 checks**, followed by **153/153** passing application checks after the final focus change. A real six-seat beginner fixture plays and uses Tardigrades, confirms its public used marker and resource, compares all six views with replay, passes into production, and verifies the action is available again in generation two. The last remaining player is offered no invented End Turn action or universal two-action limit. Further checks cover all normal-menu groups, unchanged decision identity/order, setup/follow-up exclusion, malformed metadata fallback, original nested indices, disabled/ordinary-card rejection, exact UI submission, ownership, pause, usage updates, focus and retained payment.

The view field is additive. Saved-input meanings, engine rules, vendor code, adapter 2, catalog format 2 and the database schema are unchanged. The prior 969-check selected inherited rules result remains the baseline and was not rerun. Detailed eligibility reasons, parent-effect/chained-action context and rendered/human acceptance remain open. No browser was opened or production game mutated.

## Version 4: structured card explanations

All 268 card definitions and seven standard projects now contain explicitly authored sections. The 473 sections distinguish requirements, starting setup, first actions, effects when played, reusable actions, ongoing effects and scoring. Shared card content renders those labels in offers, expanded hands, public tableaux, targets and reference detail. Compact cards retain the short requirement line. Full detail avoids repeating requirements, starting money and numeric VP when the section already explains them; stored resource counts, including zero, remain visible.

The build validates the section vocabulary, nonempty text, unique kinds, exact inventory, all 38 action cards, all 18 corporation setups and every scoring-bearing definition. It generates the searchable full description from the ordered sections, so search and detail cannot drift into separate copies. Static catalog format becomes version 2; the description field remains compatible with the previous client. No runtime sentence classifier decides timing or availability. The source metadata and private-state exclusions remain enforced.

The editorial migration retains every previous explanation; only seven descriptions change sentence boundaries or equivalent requirement phrasing to separate their clauses. [Catalog reconciliation](CARD_CATALOG_RECONCILIATION.md) names those edits and records the scope. This is presentation/content organization, not a completed independent edition review. The existing review status is retained. Requirements are reference text; this increment does not claim authoritative availability, used-action status or a predicted result.

The focused catalog/render/interaction run passes **29 checks**. The complete `npm test` gate passes **147/147**, including the unchanged six-seat, solo, replay, privacy, Worker/D1 and management/layout checks. New assertions protect timing and exceptions for Fish, Search For Life, Psychrophiles, Pets, Media Group, Robotic Workforce, Mining Area, corporations, order-sensitive Preludes and wild tags. The DOM interaction check confirms the same sections appear in a choice and its reference, zero stored resources remain visible, starting funds are not duplicated, and inspection preserves the selection/focus without sending a game command.

The rules engine, saved-input semantics, adapter 2, database schema and pinned vendor tree are unchanged. The inherited selected rules baseline remains the previously recorded 969 checks; that separate suite was not rerun. Rendered geometry, devices, assistive technology and six-human acceptance remain open. No browser was opened or production game mutated for this increment.

## Version 3: game management and adjustable panels

The deployed increment implements Sean's additional requests. Hosts can archive or delete a table before it starts, while playing/paused, or after completion. Archive moves it to a separate list and blocks moves; restore preserves every saved input and the previous pause state. Delete requires typing the exact table name and confirming the revision shown when the review opened. A later table change disables confirmation. The host controls are under Manage game in both the lobby and game view. No production game was removed to test these features.

Deletion replaces the live recovery record with a minimal hash-only retry receipt and clears its audience. All seats lose the table; only the identical authenticated delete retry succeeds again. The receipt uses format version 2 so older servers reject it before treating it as a game. This does not change a surviving game's rules adapter, accepted inputs or database schema. Deleted games are not restorable from the app. [Operations](OPERATIONS.md) explains the receipt and backup/restore implications.

Desktop workspaces have three dividers: left width, right width and bottom height. Pointer dragging and arrow keys resize within usable bounds. Drag a dotted panel handle onto another panel to swap positions; the per-panel position menu provides the same keyboard operation. Hand cards show their full summaries when the hand occupies a main slot. DOM order follows the panel positions, keyed panel identity preserves drafts and filters, and keyboard relocation returns focus to the moved selector. Layout → Reset layout restores defaults. Setup/results use dedicated layouts; phones retain their focused view tabs.

Only four panel IDs and three dimensions are stored under `mars-table-layout:v1` in device local storage. The preference contains no game ID, account, card, resource or decision data. Invalid preferences are discarded or bounded. Changing viewport size fits the configured dimensions to the available desktop area.

New local checks cover unfinished lobby/active-game archive/restore, pause preservation, host-only mutation, exact-title and stale-delete rejection, duplicate deletion after Worker restart, removal of game payload/audience, prevention of old-request resurrection, concurrent delete/decision races, and independence of rematches. UI checks cover archive/delete review, HTTP 404 private-state clearing, separate lists, retry after a lost delete response, pointer/keyboard resizing without changing a payment, drag/menu relocation without losing selections, preference reload, reset, and corrupted/bounded layout values. The complete application run passes **145 tests**. The final 20-case layout/interaction subset also passed before the integrated run.

These are Worker/D1 and DOM/event assertions. They do not establish rendered divider hit areas, drag ergonomics, phone reflow, contrast, screen-reader experience or a six-human playtest. The existing preview/network limitations remain; no browser was opened. Structured card content is now published in version 4 above; authoritative action context remains on the original plan.

## Version 2 implemented behavior

- `GameTable.tsx` keeps the desktop board, hand dock, six-seat roster, global tracks, own resources and decision region together. Long choices have their own scroll area and confirmation footer. Setup uses a wider comparison area. Phone views switch between decision, map, hand and players without replacing the draft state.
- There is one map during table placement. Nested space choices select their own response path on that map, with a text selector retained. Every public space can be inspected. Arrow keys, Home and End move a single focus stop through legal targets; Enter/Space selects and confirmation submits.
- `Card.tsx` supplies hand, offer, target and reference presentation. It retains original descriptions, requirements, repeated tags, effective costs, starting funds, numeric VP and card resource counts, including zero. Inspection is separate from selection. The public-player view exposes only the authorized public resources, tags and tableaux.
- The searchable reference includes all 268 existing card definitions, seven standard projects, 30 authored concept topics and all 13 existing clarification notes. Resources, tracks, milestones, awards and cards have contextual links. Closing the nonmodal panel restores focus. A change of actor or loaded room clears personalized reference state.
- Payment has an explicit M€ remainder mode. Editing metal/special-resource allocation balances M€ only; it never chooses to spend another resource. A manual M€ edit disables balancing. Selected payment value, shortfall/overpayment and resulting stock remain visible. The exact selected payment is submitted, including deliberate overpayment.
- Drafts survive compatible public updates and browsing action branches. Removed choices clear with a review notice. The service exposes only the requesting seat's accepted-input count as `decisionSequence`; a new accepted decision resets the draft, while another seat's update does not. Confirmation retains original protocol option indices and prompt IDs.
- Saving, pause, uncertain response, retry cooldown and catalog failure have separate messages. Pause is visible to a waiting player. A pending request names its affected table, keeps its original endpoint/body and permits read-only inspection of another table. Catalog retry runs in place. Access loss clears the private table and its contextual details; All tables remains available.
- Solo objectives and deadlines stay in the tracks. Results identify solo success/failure, multiplayer winners/shared ties and score components. Existing public readiness and Prelude consequence warnings remain intact. Site access versus reserved seats is explained before creation.

No card rules, RNG, accepted-input meanings, saved manifests or database schemas changed. Adapter version stays **2**. `decisionSequence` is computed from the existing journal when reading an authorized view; it requires no migration and reveals no other player's input. The pinned vendor tree is unchanged.

## Version 2 local interaction evidence

The final `npm test` run rebuilt the engine and Site artifacts and passed **132 of 132 application tests**. Eleven are the new interaction cases below. The latest targeted interaction/long-game/Worker run also passed all 25 checks. No inherited engine source changed; the previously recorded 969-rule selected gate was not rerun for this UI increment.

`tests/table-interaction.test.mjs` uses React event handling in jsdom, bundled with shared module identity. Its fixtures combine real six-seat public/private engine projections with explicitly synthetic decision models. They contain no production game data. jsdom's visible-document setting allows the normal visibility-aware client polling to run; it supplies no browser renderer or layout measurement.

Eleven interaction cases verify:

1. Two nested ocean choices share one map and submit only after confirmation.
2. A 17 M€ project with two normal steel balances to 13 M€; manually choosing 14 M€ produces an explicit one-M€ overpayment and submits that exact mix.
3. Card inspection preserves a selected radio choice and returns keyboard focus on close.
4. Compatible table changes retain choices, removed offers clear visibly, and a new own decision resets the draft.
5. Browsing action branches retains unsent selections and original response indices; passing has a distinct confirmation label.
6. Selecting a hand card enters its original server-offered project branch without making a move.
7. Pause remains visible without a prompt, and unavailable reference never appears as Saving.
8. Existing rules notes are searchable and Research's repeated science tag remains visible.
9. The map has one roving target stop; keyboard navigation and selection update the same response as pointer selection.
10. Catalog failure/retry works through the actual App; subsequent access denial clears contextual card details and the private decision.
11. While a lost-response request belongs to table A, table B can be read but cannot submit; retry sends exactly A's stored endpoint/body and leaves B selected.

The Worker/D1 retry test also verifies own sequence 0→1, another seat remaining at 0 after that change, and no increment for a duplicate. The 600-decision restore test compares all six complete projections with independently counted per-seat journal lengths. Existing full replay, privacy, migration, payment and all-prompt checks continue to apply.

## Validation boundaries and remaining work

The managed preview relay and direct Cloud access to the Site were previously unavailable. No new browser/preview route was opened for this increment. The latest environment instruction requires offering previews after builds and opening only on request. Publication can proceed with the local checks, but it does not establish visual acceptance. Version 1's hosted create/action/resume evidence remains valid for that release and must not be relabeled as verification of this new interface.

Not yet established: rendered 1440×900/1366×768 fit, 320/390px reflow, contrast in all states, 200% zoom, screen-reader behavior, on-screen-keyboard usability, a visual comparison of the pre-redesign hosted save, six independently signed-in humans, or formative usability targets. The CSS defines those responsive regions; DOM assertions do not prove their geometry.

Remaining implementation includes complete source reconciliation, detailed authoritative eligibility reasons and parent-action context, persisted table-list summaries, clipboard fallback, field-specific validation/focus, richer safe activity/return context and display preferences. The reference topics are a first authored set; the complete rule/exception coverage and edition review remain open.

Backlog statuses have deliberately narrow meanings: `planned` has no implementation claim; `in_progress` has partial implementation or outstanding acceptance criteria; `locally_verified` has implemented behavior and focused automated evidence but still participates in integrated visual/human acceptance. No package is marked fully accepted by this record. The overarching goal stays active.
