# Terraforming Mars UI/UX improvement plan

**Date:** December 1, 2026 · **Status:** Implementation in progress. Versions 2–11 publish the table/reference, management, adjustable-panel, structured-card, grouped-action, follow-up-context, saved-table, field-validation, keyboard-navigation, objective-comparison and activity increments; publication and acceptance evidence are tracked in [the implementation record](UI_UX_IMPLEMENTATION_EVIDENCE.md).

Create a coherent, readable game table that lets a player understand the situation, compare options, and take a turn with minimal navigation. Sean's priorities are a polished interface that feels intentionally designed, clear rules and descriptions, and the information needed for a decision visible together.

This plan applies to the existing [private Site](https://mars-private-table.deep-boar-8280.chatgpt.site). Preserve solo play, six independent multiplayer seats, base game/Corporate Era/Prelude, drafting, private hands, saved games, and owner-private access. The sixth seat remains identified as an extended-table variant. The initial hosted launch is complete; this is a separate experience-improvement program. The existing scope decisions do not need to be asked again.

The baseline audit below describes version 1 before the redesign. It is based on that implementation’s source and existing verification records. No new visual browser or human usability test was performed for this plan. Geometry, interaction patterns, and copy can be identified from code; judgments about rendered balance and ease of use must be checked with the planned prototype and playtests.

## Added user requirements

Sean requested two additions during implementation: games must be archivable or deletable before completion, and the hand, players, map and decision panels must be resizable and movable. Version 3 implements host-only archive/restore/delete controls at any phase, separate active/archive lists, and desktop dividers plus drag-to-swap panel positions. Keyboard position menus and resize controls provide equivalent actions; layout preferences contain no private game data. Deletion requires a typed table name and the revision reviewed by the host. These requirements extend UX-20 and add UX-28; visual/human acceptance remains separate from local checks.

## Current issues and intended changes

| Evidence in the current implementation | Player impact | Planned improvement |
| --- | --- | --- |
| Board, hand, tableaux, and history replace each other in `GameTable` ([App.tsx](../src/client/App.tsx)). | Comparing a card to the board or an opponent requires remembering information from another view. | Keep the board, resource ledger, hand dock, opponent summaries, and current decision together on desktop. |
| The main board is read-only; a `space` prompt renders a second board in the decision column ([Prompt.tsx](../src/client/Prompt.tsx), [Board.tsx](../src/client/Board.tsx)). | Placement is separated from the main table and competes with a narrow form. | Use the main board for legal-target selection, with one shared selection state and a text alternative. |
| The header is 92px tall, content has 32px padding, and several heading/panel layers precede the board; the decision panel becomes sticky only at 1600px ([styles.css](../src/client/styles.css)). | Valuable laptop space is spent on framing; the action and its context can separate during scrolling. | Compact game header, integrated tracks/resources, predictable panel bounds, and a persistent action footer. |
| Six player cards wrap into multiple rows at smaller widths. | Opponent status consumes much of the vertical space before the game itself. | Six compact public-player rows on desktop; a concise accessible strip on small screens. |
| Cards have separate renderers in `App.tsx` and `Prompt.tsx`. Descriptions are largely one paragraph. | Appearance and information vary between browsing and choosing; requirements and ongoing effects are harder to scan. | One card component family and structured card details shared by hand, offers, targets, and reference. |
| The catalog supplies 13 rules notes, but `catalogueLookup` drops them ([state.ts](../src/client/state.ts), [rules-notes.json](../src/catalog/rules-notes.json)). | Existing explanations are unavailable during play. | Retain a typed catalog/reference store and expose contextual explanations plus a searchable rulebook. |
| Action categories and projects use selects; unavailable choices mostly say “unavailable.” | Players cannot readily compare choices or understand what would make a card playable. | Grouped action list, selectable card rows, and exact reasons where supported by authoritative data. |
| Payment shows cost and selected value, but adding metals can leave the initial M€ allocation in place until “Fill remaining M€” is used. | Accidental overpayment is easy to overlook. | Explicit allocation mode, remaining-cost calculation, before/after resources, and a clear overpayment warning. |
| The primary decision button uses “Saving…” for every disabled condition. | Catalog loading, cooldown, pause, uncertain submission, and an actual save can appear identical. | Distinct state labels and actionable explanations. |
| `Decision` is keyed by the entire prompt; a changed prompt remounts its local draft. | A changed choice can discard selections without a specific explanation. | Explicit draft-validity handling keyed to decision identity; explain invalidated selections and never silently submit them. |
| There are useful consequence warnings, but chained choices lack a persistent parent-action summary. | A player may not know which effects are already saved or whether backing out is possible. | Show the current effect and committed-step boundary throughout resolution. |
| Public players primarily show TR, hand count, and M€. Detailed resources/tableaux require navigation. | Interaction targets and award competition are harder to compare. | Compact opponent rows with an expandable public resource/tag inspector and objective comparison. |
| An actor-wide uncertain request pauses polling, even when navigating toward another table; a waiting player may not see the host's pause notice. | Recovery can appear to concern the wrong table, and “waiting” can conceal a paused game. | Name the affected table/action, provide a return link, and show pause independently of whether the player has a prompt. |

Keep existing strengths: original board geometry, keyboard-selectable targets, non-color seat marks, all 13 prompt types, server legality, private projections, public readiness, consequence warnings, revision checks, and exact-request retry.

## Visual direction

Use a restrained, functional Mars tabletop: graphite surfaces, clear ivory text, mineral-orange emphasis for the primary action, and original line illustrations for map features. Give the map and physical game concepts visual character through terrain, tile shapes, resource symbols, and card types. Use consistent borders and spacing to organize information.

- Use one legible UI type family, with tabular numerals for resources, costs, TR, and scores. Body/card rules start at 16px; regularly used labels at 14px. Secondary metadata may be smaller only when it is not needed to act.
- Establish a small token system for text, surfaces, borders, spacing, focus, selection, warnings, and player colors. Validate actual combinations for contrast before acceptance.
- Use compact squared or lightly rounded surfaces, aligned numeric columns, and a clear hierarchy between the table, controls, and reference information.
- Reserve animation for a short, meaningful change: selected tile, resource delta, or confirmed action. Respect reduced motion and allow turn sounds only as an opt-in preference.
- Replace repeated decorative “mission,” “expedition,” and “crew” headings with precise game labels: “Your tables,” “Generation,” “Your turn,” “Starting cards,” and “Waiting for Alex.” Keep the product name and Mars identity consistent.
- Use one original icon family. Every unfamiliar icon has a visible label or accessible explanation. Player colors also have consistent seat marks; reconcile the current differing blue/black abbreviations between board and summaries.
- Hide account administration and credits in appropriate menus during a game; keep access to them obvious. A persistent full email address and large branding block should not compete with turn information.

Design review will check alignment, hierarchy, information density, distinct interaction states, and consistent language. Actual gameplay screenshots, including long names and late-game hands, are the evidence for visual acceptance.

## Information visible during play

| Region | Always available on desktop | Detail on demand |
| --- | --- | --- |
| Table bar | Table name, generation/phase, who must act, saving/connection state | Settings, sharing instructions, account, pause/leave controls |
| Global tracks | Oxygen, temperature, oceans, current values/maxima, and the next relevant threshold bonus | Full threshold explanations, completion/production sequence |
| Your ledger | Six resource stocks and production values, TR, corporation | Resource explanations, modifiers, public/own scoring breakdown |
| Mars | Full board, ownership, tile types, selected/legal placement state | Hex bonuses, adjacency income, named-space restrictions |
| Your hand | Card count, visible compact card summaries, current selection | Full card text, filters, expanded hand and comparisons |
| Current decision | Required choice, cost, chosen targets, relevant warning, primary action | Related rules, payment details, parent action and saved steps |
| Other players | All six seats, identity/color mark, TR, readiness/pass state, public key counts | Public resources, production, tags, tableau, relevant objectives |
| Activity/objectives | Last meaningful public event and claimed/funded state | Full safe history and objective comparison |

“All needed information at once” means these summaries and the selected choice coexist. Long collections and full reference text have expandable views; the selected card, cost, resources, and relevant board context stay available while acting.

### Desktop screen map

```text
┌─────────────────────────────────────────────────────────────────────────┐
│ Table · Generation / phase · Who acts        Connection · Help · Menu  │
├─────────────────────────────────────────────────────────────────────────┤
│ Oxygen / temperature / oceans       Your TR · Six stocks + production │
├──────────────┬──────────────────────────────────┬───────────────────────┤
│ Six public   │                                  │ Current action        │
│ player rows  │              MARS                │ Selected card / rule  │
│              │    Legal target and selection    │ Cost / payment        │
│ Objectives   │    Hex detail when inspected      │ Choices / consequences│
│ Activity     │                                  │ Confirm / save state  │
├──────────────┴──────────────────────────────────┴───────────────────────┤
│ Your hand · Search / filters       Compact cards · Selected / playable │
└─────────────────────────────────────────────────────────────────────────┘
```

At 1440×900 and 1366×768, target an approximately 48px table bar, 52–72px ledger/track band, 140–180px hand dock, and the remaining height for the central table. Start with a 160–190px player rail and 320–360px action region; adjust from rendered fixtures. The board offers readable detail with 80–200% zoom, scrolling in smaller panels and an explicit Fit map overview. Selected-hex information remains readable outside the SVG; Show selected space reveals the current choice without submitting it. Do not shrink all text to force an arbitrary screenshot fit.

For ordinary action turns, the primary action and six resource values must be visible without page scrolling. Long lists may scroll within clearly bounded panels; avoid nested scroll regions inside the same panel. A full-hand or reference expansion must preserve the pending selection and provide a clear return to the table.

### Tablet, phone, and zoom

- **Tablet landscape:** board plus action region, compact hand tray, and a collapsible public-player region. Collapse secondary history/objective detail first.
- **Tablet portrait:** persistent compact status/resources with Board, Hand, and Players views; retain a compact current-choice summary and confirmation area across views. Comparison should not discard selections.
- **Phone, starting at 390×844 and reflow down to 320 CSS px:** readable focused Board/Hand/Action views, persistent turn indicator and key resource summary, and a bottom current-choice bar that respects the safe area and on-screen keyboard. Tap a resource to expand the full ledger. The board can pan/zoom inside its own area, with an equivalent legal-space list; the page itself must not require horizontal scrolling.
- **200% zoom and larger text:** reflow into the focused layout. Readability and complete controls take precedence over maintaining desktop columns.
- Prefer 44px touch targets; meet WCAG 2.2 AA target-size requirements or their applicable exceptions. Do not depend on hover, drag, or color alone.
- Match visual and DOM/focus order when regions move. Keep connection state visible on mobile. Give the temperature track its actual Celsius value through accessible text, and support entering, navigating, and leaving the board without tabbing through every hex individually.

## Turn and decision redesign

### Choose an action

Offer a compact, grouped list of the actual server-provided choices: play a card, use an action card, standard projects, plant/heat conversion, milestones/awards, end turn, and pass where legal. Display relevant costs and short descriptions inline. Keep **End turn** and **Pass for this generation** separate, and explain the latter's lasting effect. Confirming a selected pass is sufficient; avoid requiring a second modal for every routine action.

Use the exposed action state to explain the current turn. Do not hard-code a universal two-action countdown: a remaining player can continue when everyone else has passed. “Joined,” “choosing,” and “ready” describe known game state; none proves that a person is currently online.

Hand cards should support selection directly when the current server prompt permits playing them. Browsing or inspecting a card must never submit it. Grouping and filtering must retain the original server option identity/index and exact response shape. Keyboard users must be able to inspect, select, and confirm without relying on a card drag.

### Pay and review

Show effective cost, eligible resources and their current values, allocated payment, remaining amount, and resulting stock. Explain the difference between purchasing a card into the hand and paying to play it. Default to a transparent M€ payment and offer “Use steel/titanium” with automatic M€ remainder in an explicit auto-balance mode; manual allocation remains available. Never silently choose a strategy that spends special resources.

Warn about overpayment and no change, and identify any mandatory production loss, target, or known loss of resources. Include the selected card's requirements and immediate effect beside payment. Estimated outcomes must be labeled and limited to safe, deterministic information; chained effects and unknown card draws must not be presented as a complete predicted result.

### Place and target

Use the main board's server-provided legal-space list. Selecting a hex updates the shared action region with its coordinate/name, placement bonuses, and applicable known adjacency income. Confirm explicitly. Keep keyboard selection and a text list of legal spaces. Legal, selected, occupied, and unavailable states must be visually distinct without color alone.

For resource removal or card targets, display the affected player's name, resource/card, amount, and relevant protection or optional-removal rule. Show voluntary own-target and partial-removal choices accurately. Do not infer a reason for an unavailable target from another player's hidden information.

### Resolve chains

Keep an action summary such as “Great Aquifer — choose another ocean space” while the server requests follow-up choices. Mark already accepted steps as saved. Do not invent a total step count when branching effects make it unknown.

“Back” and “Clear selection” affect unsubmitted UI choices only. Once a decision has been accepted, returning to an earlier view cannot roll it back. A general undo feature is a separate rules/persistence project and is not part of this visual redesign. Preserve the exact prompt/receipt/revision contracts and saved adapter compatibility.

### Setup, research, and drafting

Use a dedicated selection workspace with the budget and required counts visible throughout. Corporation comparison shows starting funds, ongoing ability, initial action, and applicable restrictions; Prelude comparison shows effects and order-sensitive consequences. Separate selecting projects from purchasing them. Keep selected cards easy to find, and show counts and total purchase cost next to confirmation. The confirmation review now implements full selected counts, corporation-funded setup cost, later purchase totals and focus-only shortcuts to each original choice. Research/draft reviews remain beside confirmation, with whole-form scrolling in constrained panels. Version 34 keeps the setup review above the cards: full desktop counts/budget/group shortcuts and a compact expandable phone strip, plus a focus-only confirmation shortcut. Four Chromium sizes verify visible budgets, retained hidden selections, keyboard/rules focus and original explicit confirmation; actual device and general comparison usability still require acceptance.

Research uses the same card selection system. Drafting clearly distinguishes cards being offered, cards already picked, and the saved/waiting state. Show who still has required decisions, never other players' selections. Preserve the existing unplayable-Prelude warning and explain the 15 M€ replacement only when the actual rule condition applies.

### Synchronization and recovery

Define explicit interface states: loading table, loading reference, your choice, waiting, saving, saved, paused, reconnecting, uncertain request, temporarily limited, stale choice, access lost, incompatible save, and capacity reached.

Use precise messages: “Saving your choice…”, “Checking whether your last choice was saved”, “Updates resume in 12 seconds”, or “This choice changed; review the new options.” Keep the last confirmed state visible with its stale status when safe. Do not treat a stale client view as permission to submit a new move. Preserve exact-request retry, actor-bound recovery, and private-state clearing on sign-out/access changes.

Retain a draft across irrelevant public updates only when its decision identity and legal choices remain compatible. If the actual prompt changes, identify what was reset, explain why, and move focus to the new decision. Never resubmit changed input automatically. A return-to-game summary uses authorized history only and must not manufacture events absent from the server history.

Design semantic decision identity explicitly: a revision-based `promptId` alone cannot determine whether an unsubmitted draft is still the same choice. Preserve per-option drafts while browsing compatible branches. For an uncertain command in Table A, navigating toward Table B must identify A as the affected table and provide “Return to Table A”; never redirect that request to B. Offer “Retry card reference” without discarding game choices, and keep “All tables” available when the selected table returns 403/404. Distinguish an uninitialized table list from a genuinely empty one.

## Cards, objects, and rules reference

### One card system

Use shared `CardCompact`, `CardDetail`, and `CardChoice` presentations backed by the same content. Support every one of the **268 definitions**—215 projects, 35 Preludes, and 18 corporation definitions including beginner—and the seven registered standard projects. Preserve the enabled-set rules; a reference entry's existence does not make it playable in every preset.

| Content | Card detail presentation |
| --- | --- |
| Identity | Name, card type, set, tags with labels, catalog identifier as secondary metadata |
| Cost | Printed cost and current play cost where known; purchase price shown only in purchase contexts |
| Requirements | Concise requirement text; met/unmet status only when authoritative and safely explainable |
| Immediate effect | “When played” with resource, production, placement, or draw effects separated clearly |
| Ongoing effect | Trigger and result, including timing and relevant limits |
| Action | What may be done and its generation limit; available/used state when supplied by the server |
| Scoring | VP rule, complete-group rounding, and current contribution only when authorized and supportable |
| Stored resources | Resource type, count, eligible recipient restrictions, and why it matters |
| Corporation/Prelude | Starting resources, special setup/first action, order-sensitive effects and restrictions |
| Explanation | Short practical clarification, relevant glossary links, and source/review status in reference detail |

Long descriptions may expand, but costs, requirements, actions, and consequential warnings must not be hidden behind a hover. Opening a card's explanation must not toggle its selection. Add search, stable sorting, and filters for name, tags, type, playability, and active actions; make active filters and empty results clear. Keep inspection distinct from game commands.

The private hand now supports search over card text, tag/type filters, an explicit current-offer filter, reusable-action card filtering and stable sorting by name or displayed cost. Hidden pending choices are named without changing them; filters reset across tables/seats and remain in memory only. Card-choice lists now also support filters/sorting, hidden-selection review, full selected purchase totals and explicit whole-offer bulk commands. Public tableaux now support search, printed-tag/type and public used/unused-action filters, stable sorting, hidden-action review and a viewer-only actual-offer filter. Views persist across table tabs and panel moves, reset by owner/table/seat, and remain in memory. Missing public use history remains unknown, and printed event tags do not change public tag totals. Counts and purchase totals now accompany confirmation with choice-review shortcuts. Rendered setup/comparison layout and narrow-panel/touch acceptance remain open.

Retain repeated tags explicitly, for example “Science ×2,” rather than collapsing them or using duplicate rendering keys. Display relevant zero-valued card resource counters consistently. Static reference search may browse the supported catalog, but must never imply that a card remains in the deck or is held by another player.

### Reference coverage

| Object/topic | Required explanation and entry point |
| --- | --- |
| M€, steel, titanium, plants, energy, heat | Stock versus production; payment eligibility/values; conversion actions and timing. Open from the resource ledger. |
| Production and TR | M€ income includes TR; energy-to-heat and production order; negative M€ production floor; stock reductions versus production reductions. |
| Tags and card types | All in-scope tags, event timing, wild-tag exceptions, automated effects versus active actions, requirements versus triggers. Open from a tag or card type. |
| Board and tiles | Legal placement, oceans, cities, greenery, special tiles, reserved/named spaces, bonuses, ownership, adjacency and scoring. Open from the inspected hex/legend. |
| Global tracks | Steps, maxima, threshold bonuses, TR gains, and game-ending sequence. Open from each track. |
| Standard projects/conversions | Cost, effect, eligibility, repeatability, and available preset; explain Buffer Gas only where applicable. |
| Milestones | Condition, current public progress, claim cost, claim limits, owner and awarded VP. |
| Awards | Funding costs/order, funding versus winning, current public standings, endgame evaluation, ties and two-player scoring. Do not label a live leader a guaranteed winner. |
| Turn sequence | One/two actions, end turn versus pass, research, drafting, production, first-player rotation, deferred decisions. |
| Setup | Corporation/project/Prelude choices and payment order, beginner mode, preset restrictions. |
| Solo | Terraform versus 63-TR objective, applicable 12/14-generation deadline, remaining generations, final-production/final-greenery limits. |
| Scoring/endgame | TR, cards, greenery, city adjacency, milestones, awards, tiebreaks, solo objective outcome. Label live scores as provisional where appropriate. |
| Six-player variant | Explain the additional seat and retained rules in settings/help, with no implication of an official printed six-player mode. |

The concept and entry-point inventory is now maintained in [REFERENCE_COVERAGE.md](REFERENCE_COVERAGE.md). It records 44 connected authored topics, all supported tag/type destinations, inspected-space help and search behavior, with source review separated from rendered and independent-edition acceptance.

### How help works

Provide three levels: a one-sentence explanation adjacent to an unfamiliar concept; an inspectable side panel with examples and related rules; and a searchable, versioned rules reference. All open by click/tap or keyboard, with hover as an optional shortcut. Preserve the current decision, return focus on close, and keep confirmation reachable. Search should recognize terms such as “money,” “M€,” “income,” “production,” “pass,” and card names. Use authored explanations and static reference content; runtime AI-generated rule answers are unnecessary.

Use concrete examples in the reference: “A building card costing 17 M€ can be paid with 2 steel worth 2 M€ each plus 13 M€” and “If you have 3 energy before production and energy production 2, the old 3 energy becomes heat and you receive 2 new energy.” Scope examples to their normal values and show applicable modifiers separately. Card-held animals, microbes, and science are distinct from the six main resource stocks.

Retain the 13 existing common notes immediately, assign stable topic IDs, and expand coverage deliberately. Introduce structured authored content alongside the existing summaries instead of trying to split prose automatically. Record a source locator, scope, review status, and content version for each reviewed topic/card. Use the publisher base/Prelude rulebooks and the already documented clarifications in [CARD_RULES_REVIEW.md](CARD_RULES_REVIEW.md); retain the edition/source limits in [CARD_CATALOG_RECONCILIATION.md](CARD_CATALOG_RECONCILIATION.md). The pinned engine describes actual behavior but is not independent proof of printed rules.

When a source and implemented behavior disagree, record the discrepancy for rules review rather than hiding it in reassuring copy. Do not present unreviewed metadata identifiers as edition-certified printed card numbers. Preserve original explanations and approved assets; do not import card scans or copied publisher artwork as a styling shortcut.

## Supporting screens

- **Tables list:** prioritize “Your action,” active, waiting, and completed games; show generation, last saved activity, player count, and status only when the server exposes those safe summaries. Add a viewer-safe persisted summary contract for missing fields, populated from authoritative accepted state with compatible handling for older saves. Do not replay every game on each table-list poll. Keep create/resume obvious, with clear empty/loading/error states.
- **Create/lobby:** keep six-player default and solo choice; explain each preset inline. Separate Site access from table-seat invitations in a short host checklist. Show who has joined and who must act next. Provide a copy-link fallback if clipboard access fails; do not imply an email invitation was sent when none was sent.
- **Waiting:** identify the public participants still choosing; allow inspection of the board, hand, reference, and public tableaux. Avoid a large waiting panel occupying space needed for planning. Say “Your choice is saved” only following an acknowledged choice; otherwise describe the waiting state. Display a host pause to every seat, including players with no current prompt.
- **Pause and leave:** distinguish pausing the whole game from closing the view. Confirm disruptive shared actions when useful; explain who can resume. Closing the page must not imply losing acknowledged moves.
- **Results:** make solo success/failure or multiplayer winner/shared tie clear, show an explained score breakdown, and separate rematch/archive. Keep the active solo objective and deadline visible before this screen, including after reopening. Preserve the completed game as history.
- **Preferences:** version 22 implements comfortable/compact spacing, device-following/manual reduced table motion and allowlisted local display preferences. Reset display leaves panel layout intact; private filters and gameplay drafts never enter the preference key. Version 23 adds off-by-default own-choice sound with explicit per-tab activation, conservative waiting-to-choice detection and cancellable playback. Browser/device audio and rendered acceptance remain open.

## Implementation sequence

The detailed, dependency-ordered work packages are in [ui-ux-backlog.csv](ui-ux-backlog.csv). `P0` establishes the core interaction, accessibility, and reliability foundations; `P1` completes the requested reference and lifecycle experience. Both are required to finish the full redesign program; `P2` is optional polish. Earlier coherent increments may be released with their remaining scope recorded. UX-26/27 gate the full redesign, so their P1 dependencies are intentional. The backlog now distinguishes planned work, partial implementation and locally verified interactions. None is yet marked fully accepted; see the implementation record.

| Stage | Deliverable | Exit condition |
| --- | --- | --- |
| A — Baseline and design | Representative private-safe fixture set, density/layout wireframes, tokens, content inventory | Desktop and phone concepts cover a real turn, opening selection, and late-game complexity; tradeoffs documented |
| B — One complete turn | Typed catalog foundation, persistent table shell, shared hand/card presentation, one interactive board, action/payment flow, accurate save/recovery states | A card-play/payment/chained-placement journey works with keyboard and touch and retains context through a stale update or uncertain response |
| C — Explain the game | Contextual reference, structured card details, target explanations, objective comparison | Every object type has useful help; all 268 cards and seven projects have a usable detail view and explicit review status |
| D — Complete the journey | Setup/draft, solo/endgame, tables/lobby, waiting/recovery, responsive/accessibility refinements | Every supported prompt and lifecycle state has a usable path; no draft loss or hidden-information regression |
| E — Validate and release | Human playtests, device/keyboard review, focused automated regression checks, existing-Site deployment | No critical/high usability or privacy defect; evidence recorded, saved games resume, audience and source provenance preserved |

Prioritize the vertical slice over unrelated cosmetic screens. Implement a few complete states first, then apply the same components to the remaining flows. Effort bands in the backlog are relative sizing, not delivery promises: S is a bounded component/content task, M spans several coupled states, and L requires cross-component or server-projection work. Re-estimate after the first rendered slice; human review and available browser tooling affect elapsed time.

### Technical boundaries

- Split the current monolithic presentation into table layout, ledger, player roster, hand, card detail, action composer, contextual reference, and state banner components. Keep transport/retry ownership centralized.
- Preserve catalog metadata and rules topics in a typed store. Separate immutable reference data from per-game values, legal options, and private information.
- Add explicit safe view fields where required for action availability, unavailable reasons, action context, summary states, or objective comparisons. Never reconstruct hidden state or simulate the complete engine in the browser.
- Keep current server option identities and response payloads intact while changing presentation. Additive view fields generally do not change replay semantics; changes to accepted-input meaning or prompt order require the existing adapter-compatibility process.
- Make static help versioned with the deployed reference; avoid additional polling/replay calls for inspecting a card. Do not expose private hands through search indexing, history, analytics, or error reports.
- Measure render and interaction performance with the late-game fixtures. Keep loading placeholders dimensionally stable; optimize long collections when measurements justify it without breaking keyboard/search access. Reference inspection should use loaded static data rather than a new game replay.
- Clear personalized help/inspection state on account or access changes. Never put private choices or state snapshots in URLs. Add no gameplay analytics export by default; use consented observation and synthetic fixtures for usability evidence.
- Preserve strong server legality, revision checks, accepted-decision journaling, exact retries, and existing source/hosting identity. This plan does not require a new framework, another backend, or broader Site access.

## Validation and acceptance

### Measurable experience targets

1. At 1440×900 and 1366×768, an ordinary action turn shows globals, own resources/production, all six seat statuses, board, hand summary, selected choice, and confirmation without page scrolling. Setup and expanded collections have explicit alternate workspaces.
2. A player can identify whose decision is required, their M€ stock and production, and the current cost within five seconds in a moderated test.
3. A player can inspect a selected card's full rules or the meaning of any resource/tag within one activation, and return without losing the selection. A rulebook topic is findable within two navigational steps or a search.
4. No unintended spend, pass, duplicate submission, or committed-choice rollback occurs in the acceptance scenarios. Known overpayment and consequential self-targeting are visible before confirmation.
5. All 13 supported prompt types have keyboard and touch paths. Focus is visible and restored predictably; errors are associated with the relevant controls; polling does not flood screen-reader announcements.
6. At 320/390px widths and 200% zoom, all turn tasks remain usable with no page-level horizontal overflow or hidden confirmation. Board pan/zoom has a text alternative.
7. Card/reference data covers 268 definitions and seven standard projects with no empty essential descriptions, broken help links, or exposed raw engine presentation metadata. Independent content review status stays truthful.
8. In a small formative test, at least four of five participants complete setup, one card payment, and one placement without facilitator intervention. Include both newer and experienced players; failures revise the design. This small sample is a usability gate, not a statistical claim about all players.

### Required scenarios

| Area | Representative checks |
| --- | --- |
| Normal turn | Select from hand, inspect requirements, allocate metals/M€, choose a target, confirm, see the saved outcome |
| Setup | Two corporation offers, four Prelude offers, ten projects, affordability, changed corporation, no projects, and order-sensitive Prelude effects |
| Complex effects | Great Aquifer's second ocean, resource distribution, self/partial/declined removal, mandatory production loss, protected card targets |
| Six people | Simultaneous setup/research/draft readiness, long names, late-game hands/tableaux, public resource comparison, a sixth-seat objective winner |
| Ending actions | End turn versus pass, last passer/production transition, used action cards, global maxima, final greenery |
| Solo | Base/Prelude, terraform/TR objectives, deadline messaging, win/loss and late-objective boundaries |
| Reliability | Two tabs, changed legal choice, lost response after commit, retry, navigation from an uncertain Table A to Table B, throttle countdown, pause for a waiting player, reload during a chain, missing catalog and in-place reference retry |
| Access | Sign-out/account change clears private state; forwarded link and uninvited account cannot inspect private game data |
| Devices/accessibility | Laptop/tablet/phone, touch and keyboard, screen reader, 200% zoom, reduced motion, non-color player/target identification |
| Content | Effect/action distinction, purchase/play cost, TR/income, energy conversion, event/wild tags, awards/ties, optional removal versus mandatory costs |

Use meaningful interaction tests for changed behavior, targeted server tests for new view fields, and the existing regression suites where affected. Record screenshots from real fixture states when authorized visual tooling is available. The prior 121 application checks and 969 selected inherited checks remain a baseline, not proof that a redesigned interface passes. Keep the known unsupported Turmoil exclusion documented.

Deploy coherent increments to the same owner-private Site using the established exact-source/artifact workflow. Verify a saved pre-redesign game resumes before release acceptance; retain compatible schemas and recovery semantics. Do not mark visual or six-human acceptance complete from source inspection or API logs. The existing Cloud-host approval remains valid, but its unapplied setting is a tooling limit for direct Cloud browser QA, not a reason to restart planning or ask the same permission again.

The first table/reference/recovery increment, game management, adjustable panels, complete-catalog structured text, grouped turn choices and card-action usage/availability are published through version 5. Version 6 publishes locally verified parent-effect and accepted-choice context, including replay/restart at a pending ocean and unchanged context on an exact retry. Version 7 publishes table-list summaries and copy-link fallback after 168 passing checks. Version 8 publishes field-linked advisory errors and draft-preserving issue review. Version 9 publishes directional map navigation and direct panel focus after 180 passing checks. Version 10 publishes locally verified six-seat objective comparison, explicit award timing and solo/completed-game browsing after 187 passing checks. Version 11 publishes privacy-preserving grouped activity, typed links/filters and stable event review after 193 passing checks. Version 12 publishes locally verified own-hand project eligibility after 202 checks; it observes existing payment/requirement failures without rerunning rules. Version 13 publishes locally verified standard-project explanations after 210 checks; observed payment/placement failures remain separate from legal completed-track warnings. Version 14 publishes locally verified reusable-action explanations after 218 checks, with payment/draw/stock/prerequisite explanations checked against all 38 supported actions. Version 15 publishes 44 connected reference topics, tag/type and inspected-space help, search aliases and retained focus/drafts after 224 checks. Version 16 publishes combined hand filters, stable sorting and hidden-choice/focus handling after 229 checks. Version 17 publishes card-choice filters/sorting, hidden-selection review, whole-offer bulk commands and purchase totals after 234 checks. Version 18 publishes public-tableau search, filters, stable sorting and retained hidden-action/focus handling after 238 checks. Version 19 publishes confirmation-adjacent card counts/budgets and focus-only review shortcuts after 243 checks. Version 20 publishes bounded resource-alternative and eligible-target explanations for own unused card actions after 248 checks; original checks, protected resources, own-card/solo rules and viewer-only context are preserved. Version 21 publishes mandatory own project-production explanations after 252 checks, preserving earlier gates, original production-check counts, private projections and edited payments through panel moves/resizing. Version 22 publishes comfortable/compact spacing, reduced table motion and private-safe device preferences after 256 checks, preserving drafts and layout through changes/reset and storage failures. Version 23 publishes opt-in own-choice sound after 263 checks, with per-tab activation, silent public/retry/restore updates and cancellable playback. Version 24 publishes observed mandatory project-placement explanations after 267 checks, preserving earlier gates, board-query counts, private projections and edited payments through rules and panel changes. Version 25 publishes solo goal counts, deadline reminders and final-greenery guidance after 274 checks, preserving reported outcomes and actual base/Prelude final choices through rules and panel changes. Version 26 publishes decision-arrival and reference-return focus fixes after 281 checks, preserving other-panel/rules/recovery focus and revealing a current destination before focusing it. Version 27 publishes selected-space descriptions and adjacent-ocean counts beside the text picker after 286 checks, preserving nested choices, edited payments and original response paths through rules, panel changes and public updates. Version 28 publishes five rendered Chromium journeys and phone economy/title fixes after 286 passing application checks; exact viewport and synthetic-API limits are in [the browser guide](BROWSER_TESTING.md). Version 29 publishes readable zoom, Fit overview, selected-space reveal and map tools after 286 application checks and eight passing rendered journeys. Version 30 publishes explicit keyboard confirmation after 286 application checks and ten rendered journeys; all 13 prompt types have keyboard-only desktop/phone paths, and field editing no longer implicitly submits. Version 31 publishes map-label contrast, inset focus rings, long-hand keyboard reveal and readable unavailable-card rules after 286 application checks and 13 rendered journeys. Targeted measurements cover seven map states, 21 focused controls and 20 UI text states; incomplete contrast entries and broader accessibility acceptance remain open. Version 32 publishes a Mars-centered initial view after 286 application checks, 14 interface journeys and a real local six-session browser/Worker/D1 journey. The latter verifies private offers/hands, eight accepted decisions, exact retry, unfinished lifecycle controls and six fresh-browser resumes after Worker restart; actual hosted authentication and human acceptance remain open. Continue browser audio and broader rendered setup/comparison acceptance, source reconciliation, finer effect/target and alternative-action reasons, other-browser/device keyboard and assistive-technology coverage and accessibility work while completing Stage A visual validation and Stage E integrated acceptance. Use synthetic fixtures for review artifacts. The full program remains active, with tested behavior and remaining work explicitly tracked in the backlog and implementation record.


Additional validation after version 32 extends the actual client/Worker/D1 browser gate to two passing tests: six-session recovery and complete losing solo games across all four base/Prelude × terraform/63 TR presets. Correct deadlines, generation/research transitions, pause/resume, fresh final results and independent rematches preserving completed history are verified locally. This is a test/documentation-only increment with no new deployment. Winning solo/final-greenery browser journeys, complete multiplayer browser games and hosted/device/human acceptance remain open; UX-19 and UX-26 stay in progress.

Two deterministic initial deals now also have complete base/Prelude 63 TR browser wins: every accepted input is entered through the real interface from an empty journal, including final greenery. Final choices survive panel moves/resizing and rules navigation; the unchanged real request budget is honored through exact retry. Independent score-category expectations and fresh final-result recovery pass. Full-terraforming objective wins, complete multiplayer browser games and hosted/device/human acceptance remain open. This adds tests and evidence without changing or republishing the Site.

Full-terraforming base/Prelude solo wins are now verified through the actual local browser/Worker/D1 as well: 85/96 UI decisions complete all tracks, remain pending until the final steps resolve and correctly win below 63 TR. Independent expected scores are 70/72 VP; the Prelude final greenery retains its printed steel bonus, and fresh browser contexts recover identical results. Local win/loss paths now cover all four solo presets. Complete multiplayer browser games and hosted/device/human acceptance remain open; this increment adds tests/evidence without changing or republishing the Site.

The latest combined gate passes 291 application checks and five real-service browser tests. A complete six-player local browser game now runs through six isolated seat identities from an empty-journal initial deal: 120 legal UI decisions across four generations, rotating first player, two final greeneries and all six score rows. Six fresh contexts recover identical completed projections after Worker restart, including private hands. All six then join/start a separate normally shuffled rematch while the completed history remains unchanged. This complements the earlier creation/recovery/lifecycle and card-playing engine checks. Hosted/device/screen-reader/six-human acceptance remains open; UX-26 stays in progress. No application or publication change was required.

The local service gate now covers 78 supported two-to-six-seat rule/profile combinations plus two expected invalid-deck rejections. Each supported game reaches generation 3 with research, rotation, purchases and all final seat projections verified against saved replay; drafting cases cover both directions. A separate six-seat browser journey recovers one saved draft pick and five pending choices after Worker restart, then completes both draft directions and twelve purchases. See [the precise matrix and limits](MULTIPLAYER_PRESET_EVIDENCE.md). The actual generation-3 draft capture led to a reproduced geometry defect: a 282px card had only a 94px reading strip at 1366×900. Version 33 publishes the whole-form scrolling adjustment for constrained card-review panels after 371 application checks, 15 rendered interface journeys and six real-service browser tests. It fixes the measured case, with selected cards preserved through resizing, drag/menu moves and phone transitions. Taller panels retain fixed confirmation; broader setup/comparison acceptance remains open. See [the geometry evidence](UI_UX_IMPLEMENTATION_EVIDENCE.md#draft-card-space-in-adjustable-panels). UX-06 and UX-26 remain in progress alongside hosted/device/human acceptance.

Version 34 publishes persistent setup comparison totals, focus-only group/confirmation shortcuts and a compact expandable phone review after 371 application checks, 16 rendered interface journeys and six real-service browser tests. Four measured sizes preserve hidden selections, money calculations and original explicit confirmation; exact geometry and fixture boundaries are in [the implementation evidence](UI_UX_IMPLEMENTATION_EVIDENCE.md#starting-card-review-during-comparison). UX-18 remains in progress for broader setup/comparison and device/human acceptance.

Additional validation after version 34 now passes 18 rendered Chromium journeys, including native Web Audio output and lifecycle tests. Numeric samples verify both synthesized tones, bounded amplitude and duration; trusted activation, retained edits, controlled native suspension, silent public/follow-up/restore updates and cleanup/reopening also pass. No application or publication change is required. Physical-device audibility, actual background/autoplay policies and other-browser acceptance remain open; UX-25 stays in progress. See [the native-audio boundaries](UI_UX_IMPLEMENTATION_EVIDENCE.md#additional-validation-native-browser-turn-audio).

Version 35 gives authenticated table views one main region, fixes invalid waiting/reference roles and aligns control names with displayed labels. A 54-state audit and native Chromium accessibility-tree assertions retain full resource/map facts, while 19 interface journeys cover the existing keyboard, panel, contrast and audio behavior. All 371 application checks and six real-service browser tests pass; native publication confirms the exact source and unchanged owner-only access. Device, screen-reader/voice-control and whole-app accessibility acceptance remain open. See [the implementation evidence](UI_UX_IMPLEMENTATION_EVIDENCE.md#table-landmarks-and-accessible-control-names).

Version 36 extends UX-16 to Mining Area, Mining Rights, Industrial Center, Urbanized Area and Artificial Lake placement explanations, observing their existing checks without replaying them. Edited payments survive rules, resized/relocated panels or phone tabs and a compatible legality update, with accurate retained-selection notice text. The current gate passes 374 application checks, 969 selected inherited rules, 20 interface journeys, a 56-state semantic audit and six real-service browser tests. The verified source is privately published with the owner-only audience unchanged. Remaining bespoke/fixed-location explanations and hosted/device/human acceptance stay open. See [special placement evidence](UI_UX_IMPLEMENTATION_EVIDENCE.md#special-placement-explanations-and-retained-choice-notices).

Version 37 adds Noctis City and Urbanized Area energy-production explanations and Phobos Space Haven/Ganymede Colony reserved-space occupancy. Original checks still decide legality, including legal placement bonuses; diagnostics do not change commands or saves. The focused desktop/phone journeys preserve edited payment through rules, resized/moved panels or tabs and compatible updates. All 377 application checks, 969 selected inherited rules, 21 interface journeys and six real-service browser tests pass; the 58-state semantic audit has no violations. Exact-source private publication and the unchanged owner-only audience are verified. Broader effect/alternative explanations and hosted/device/human acceptance remain open. See [city-condition evidence](UI_UX_IMPLEMENTATION_EVIDENCE.md#city-energy-and-reserved-space-explanations).
