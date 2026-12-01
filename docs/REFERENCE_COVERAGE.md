# Rules reference coverage

Reviewed November 30, 2026 (America/New_York). This is a source and interaction inventory for UX-14. It does not close the independent edition review or rendered/assistive-technology acceptance.

The reference now contains **44 authored topics**, the existing **13 common clarifications**, and the unchanged static catalog of **268 cards plus seven standard projects**. Fourteen topics are new: eleven tag explanations, buying/playing/payment, greenery placement, and special tiles/reserved spaces. Wild tags already had a topic, so the twelve tag/marker entry points cover all eleven tags in the supported catalog plus the public event count. Every authored topic has valid onward links, and all 44 can be reached through the related-rule graph.

## Concept inventory and entry points

| Concept | Topic IDs | Entry point and scope |
| --- | --- | --- |
| Resource stock and production | `megacredits`, `steel`, `titanium`, `plants`, `energy`, `heat`, `production` | Click an own or public resource ledger item; follow its production/payment links. Stock and recurring production remain distinct. |
| Terraform rating | `tr` | Own TR control, then income/global/scoring links. |
| Buying, payment and requirements | `payment`, `requirements` | Card details provide separate requirement and payment links. Discounts, later rebates, buying versus playing, and action payment permissions are distinguished. |
| Card types and held resources | `card-types`, `card-resources` | The type in card details is a help control; related topics explain card counters and actions versus ongoing effects. Card selection labels retain plain text, without nested interactive controls. |
| Building and space tags | `tag-building`, `tag-space` | Tags in card details and public tag totals open their explanations, including steel/titanium eligibility and separate action costs. |
| Science, power, Earth and Jovian tags | `tag-science`, `tag-power`, `tag-earth`, `tag-jovian` | Same tag entry points; no inherent resource, tile or VP benefit is invented. Research's repeated science tags stay visible as ×2. |
| Plant, microbe and animal tags | `tag-plant`, `tag-microbe`, `tag-animal` | Tag help distinguishes tags from resource stock, card counters and scoring. |
| City, event and wild tags | `tag-city`, `tag-event`, `wild`, `tags` | City tags differ from tiles; the public event count differs from ongoing face-up tag counts; wild timing/final-scoring exceptions are retained. |
| Removal and costs | `removal` | Related resource/card-resource topics and search; optional removal remains separate from mandatory costs/production decreases. |
| Board, greenery and special tiles | `board`, `greenery`, `special-tiles` | Placement rules beside map navigation; Explain this space follows the inspected public tile or reservation. Inspection does not change a pending legal target. |
| Oceans and cities | `oceans`, `cities` | Ocean track, relevant inspected space, or related placement/scoring links. Special card-specific scoring still requires the card's detail. |
| Global tracks | `global-tracks` | Oxygen/temperature track controls; current costs or legal choices are never inferred by static help. |
| Standard projects and conversions | `standard-projects`, `plants`, `heat` | Reference catalog, standard-project type help and related topics. Buffer Gas stays described as preset-specific. |
| Milestones and awards | `milestones`, `awards` | Roster/objective comparison controls; conditions, claim/funding limits, costs and endgame evaluation remain separate. |
| Turns, research and drafting | `turns`, `generation`, `drafting` | Generation track, search, and related rules. End turn differs from passing for the generation. |
| Setup and Prelude | `setup`, `prelude` | Corporation/Prelude type help, search and related rules. Starting purchases precede Prelude resolution. |
| Solo, scoring and variant | `solo`, `scoring`, `six-players` | Solo track/objective controls, search and related rules. Six seats remain an explicit variant. |
| Saved choices | `saved-games` | Related turn/drafting/variant rules and search; accepted steps remain distinct from unsubmitted selections. |

Every topic is searchable by its title and text. New aliases include forest, energy tag, construction, Jupiter, bacteria, red cards and named/volcanic spaces. Search normalizes money/M€/MC/credits symmetrically, recognizes typographic apostrophes and hyphens, and requires all entered words across static content. Card search reads explicit public catalog fields, including structured sections, rather than indexing per-game objects. Search does not indicate deck contents or another player's hand.

## Content basis and limits

The existing [rules review](CARD_RULES_REVIEW.md) records the printed base-rule mirror, publisher Prelude rules and targeted FAQ checks, with their provenance limits. Those documents were not freshly fetched for this increment. New explanatory text was checked against the existing reviewed rules notes and pinned engine `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e`:

| Source | Check |
| --- | --- |
| `server/player/Tags.ts`, `server/cards/PlayedCards.ts` | Face-up and event tags stay separate; event totals count cards; repeated tags are retained; wild substitutions are context-dependent. Unsupported expansion hooks are not described as released rules. |
| `server/cards/base/Research.ts` | Two science tags, distinct from its card-drawing effect. |
| `server/milestones/Mayor.ts` | Mayor checks owned city tiles, not city tags. |
| `server/boards/MarsBoard.ts`, `server/boards/TharsisBoard.ts` | Greenery adjacency to owned tiles, fallback when no such space exists, Noctis reservation and normal land/ocean restrictions. |
| `server/boards/Board.ts` | Off-Mars spaces have no adjacency to the Mars hexes. |
| Existing catalog/rules notes and payment tests | Standard metal values, per-card counters, complete-group scoring, purchase versus play, requirement timing, separate reusable-action payment and rebates after costs. |

Paths in the table are relative to `vendor/terraforming-mars/src/`. Source agreement is not independent printed-edition certification. The original numerical examples and exceptional card rules still need the broader edition review tracked by UX-15. This increment does not change the vendor, rules, API, adapter 2, catalog 2, schema, commands or saved inputs.

## Interaction evidence

The focused reference/DOM run passed 52 checks before the final board entry point; its separate board journey passed afterward. The final complete result is recorded in `UI_UX_IMPLEMENTATION_EVIDENCE.md` and `RELEASE.md`.

Two static checks cover supported tag/type destinations, unique/live related links, reachability of all authored topics, unsupported-tag fallback, search aliases/punctuation/multiple words and explicit static-field indexing. Four DOM journeys cover related-topic and type navigation, focus on the new detail, return to search, empty results, original-trigger focus restoration, retained card selection, edited payments through panel moves/resizing, public-player/event-tag inspection, and board help without changing a pending placement. No new preference data or game writes are made by reference navigation. Existing account/access-loss tests still apply to the shared reference provider.

The help controls have 44px minimum heights in CSS, but DOM tests do not establish rendered target sizes, contrast, narrow-panel geometry or screen-reader announcements. All concept categories have authored text and a connected navigation path; full content review, exceptional object-specific explanations and visual/assistive-technology acceptance keep UX-14 in progress.
