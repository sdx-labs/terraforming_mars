# UI/UX implementation evidence

November 30, 2026. This record follows the [UI/UX plan](UI_UX_IMPROVEMENT_PLAN.md). The complete program remains in progress; its first functional increment covers the table, reference, payments and recovery. This increment is live as **version 2**, from source `0373e780c7a02f93bd5020ab646092c16149e086`. Native deployment and source provenance are confirmed in [RELEASE.md](RELEASE.md); owner-only access is preserved.

## Implemented behavior

- `GameTable.tsx` keeps the desktop board, hand dock, six-seat roster, global tracks, own resources and decision region together. Long choices have their own scroll area and confirmation footer. Setup uses a wider comparison area. Phone views switch between decision, map, hand and players without replacing the draft state.
- There is one map during table placement. Nested space choices select their own response path on that map, with a text selector retained. Every public space can be inspected. Arrow keys, Home and End move a single focus stop through legal targets; Enter/Space selects and confirmation submits.
- `Card.tsx` supplies hand, offer, target and reference presentation. It retains original descriptions, requirements, repeated tags, effective costs, starting funds, numeric VP and card resource counts, including zero. Inspection is separate from selection. The public-player view exposes only the authorized public resources, tags and tableaux.
- The searchable reference includes all 268 existing card definitions, seven standard projects, 30 authored concept topics and all 13 existing clarification notes. Resources, tracks, milestones, awards and cards have contextual links. Closing the nonmodal panel restores focus. A change of actor or loaded room clears personalized reference state.
- Payment has an explicit M€ remainder mode. Editing metal/special-resource allocation balances M€ only; it never chooses to spend another resource. A manual M€ edit disables balancing. Selected payment value, shortfall/overpayment and resulting stock remain visible. The exact selected payment is submitted, including deliberate overpayment.
- Drafts survive compatible public updates and browsing action branches. Removed choices clear with a review notice. The service exposes only the requesting seat's accepted-input count as `decisionSequence`; a new accepted decision resets the draft, while another seat's update does not. Confirmation retains original protocol option indices and prompt IDs.
- Saving, pause, uncertain response, retry cooldown and catalog failure have separate messages. Pause is visible to a waiting player. A pending request names its affected table, keeps its original endpoint/body and permits read-only inspection of another table. Catalog retry runs in place. Access loss clears the private table and its contextual details; All tables remains available.
- Solo objectives and deadlines stay in the tracks. Results identify solo success/failure, multiplayer winners/shared ties and score components. Existing public readiness and Prelude consequence warnings remain intact. Site access versus reserved seats is explained before creation.

No card rules, RNG, accepted-input meanings, saved manifests or database schemas changed. Adapter version stays **2**. `decisionSequence` is computed from the existing journal when reading an authorized view; it requires no migration and reveals no other player's input. The pinned vendor tree is unchanged.

## Local interaction evidence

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

Remaining implementation includes complete structured card explanations and source reconciliation, safe authoritative eligibility reasons and parent-action context, grouped action choices, persisted table-list summaries, clipboard fallback, field-specific validation/focus, richer safe activity/return context and display preferences. The reference topics are a first authored set; the complete rule/exception coverage and edition review remain open.

Backlog statuses have deliberately narrow meanings: `planned` has no implementation claim; `in_progress` has partial implementation or outstanding acceptance criteria; `locally_verified` has implemented behavior and focused automated evidence but still participates in integrated visual/human acceptance. No package is marked fully accepted by this record. The overarching goal stays active.
