# Card catalog reconciliation

Review date: 2026-11-30. Engine baseline: `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e`; local starting revision: `ffc47c9`.

**The 268-card inventory has been corroborated against a separate physical-card index, but the edition-specific printed-card and complete rules-review gates remain open.** All 268 names and set assignments match after capitalization normalization. All 250 project/Prelude numbers agree after numeric padding normalization. The reference supplies no corporation numbers, project costs, or gameplay tags, and does not identify a printing or revision year.

## Sources and independence

### Structured explanation migration

The next UI increment reorganizes all 268 original card summaries and seven standard projects into 473 explicit sections. Counts are 74 requirements, 18 corporation setups, four first actions, 210 play effects (including the seven standard projects), 38 reusable actions, 43 ongoing effects and 86 scoring sections. Every classification was reviewed against the existing authored paragraph, including compound triggers, action costs, optional removal, wild tags and Prelude fallback clauses. The build reads these explicit sections and generates the full searchable description; it does not infer section types from prose at runtime.

A complete comparison against the pre-migration descriptions found 268 of the 275 explanations text-identical when the sections are rejoined. Arctic Algae and Tharsis Republic replace a semicolon with a sentence boundary to separate immediate/setup effects from ongoing/first actions. Noctis Farming, Open City, Permafrost Extraction, Trees and Tundra Farming express their existing minimum requirement as a separate sentence. These seven edits preserve the same values, directions and effects. There were no other wording changes, engine changes or new rule claims.

This is an editorial structure review against the project's existing text, not new independent physical-card or edition evidence. The earlier source findings below, `descriptionStatus`, `printed_card_id` and per-card `rules_review` statuses are unchanged. The full edition and rules review remains open. Catalog tests check complete coverage, text reconstruction, action/setup/scoring coverage and representative timing/exception boundaries; shared-card DOM checks establish presentation behavior, not visual acceptance.

### Separate physical-card index: limited independent corroboration

[Hadronikle's Complete Terraforming Mars Card Database](https://github.com/hadronikle/Complete-Terraforming-Mars-Card-Database/tree/88829d475b9bfdce4ce0b5e0231343cc0f7c09f4) is an unofficial secondary source. Its [README](https://github.com/hadronikle/Complete-Terraforming-Mars-Card-Database/blob/88829d475b9bfdce4ce0b5e0231343cc0f7c09f4/README.md) says that the cards were physically scanned by the project. This establishes a claimed physical-card basis distinct from the adopted engine, rather than another running instance of that engine. It does not make the index publisher-certified or independently establish its printing history.

Only the `CARDS` text metadata in [index.html](https://github.com/hadronikle/Complete-Terraforming-Mars-Card-Database/blob/88829d475b9bfdce4ce0b5e0231343cc0f7c09f4/index.html) was read. No card images, thumbnails, scans, or artwork were downloaded or inspected. The index contains names, type, expansion labels, and numbers. Its field named `tags` denotes expansion compatibility; it is **not** a list of gameplay tags and was not compared with the game's science/building/etc. tags.

The source is pinned to commit `88829d475b9bfdce4ce0b5e0231343cc0f7c09f4` (2026-09-21). The retrieved HTML has Git blob SHA-1 `1e445dd6547e1474b3247e73c1a3a781fbc8c696` and SHA-256 `d6e02c5aaf5215b56014f23b8c811b55ce91eeea8d06bc36fec001b791664338`. The GitHub file API's blob ID matched the locally calculated Git blob ID. The source's English names do not establish an English printing number or prove that all entries use the same physical edition.

### Separate static encoding with shared contributor provenance

[Simeon Simeonov's TM Cards List](https://github.com/ssimeonoff/ssimeonoff.github.io/blob/e8b3e343530e19052644a12f4129b0d367bedadc/cards-list.html), pinned to commit `e8b3e343530e19052644a12f4129b0d367bedadc`, has text and HTML classes encoding numbers, costs, and gameplay tags. It is a separate static representation rather than an engine-generated page. However, the [adopted engine's README](https://github.com/terraforming-mars/terraforming-mars/blob/ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e/README.md) credits the same contributor for UX, cards, and Colonies design. The data lineage is not proven independent. Its comparisons below are consistency checks, **not independent verification**, and do not close any review gate.

### Analysis CSV with unspecified card-data provenance

[IndianaScones' base-project CSV](https://github.com/indianascones/Terraforming-Mars-cost-benefit-analysis/blob/afb02ad4aa50cf05018abae5678a58025d26b860/TM_base_project_list.csv), pinned to commit `afb02ad4aa50cf05018abae5678a58025d26b860`, contains 208 base/Corporate Era projects. Its Git blob ID is `9d549b388a261bdf3dbe01169960a0aee1abb5e6`. The [accompanying notebook](https://indianascones.github.io/Terraforming-Mars-cost-benefit-analysis/Terraforming_Mars_cost_benefit_codeless.html) and README do not identify the card table's physical source or printing. The notebook attributes game-statistics data to Simeonov, but that attribution concerns its `all_games` dataset; it does not establish where the separate `base_cards` table originated. This source therefore provides another consistency check, not proven independent card evidence.

### Sources that did not establish the missing fields

The [BoardGameGeek Complete Card Text and FAQ](https://boardgamegeek.com/thread/1900813/terraforming-mars-complete-card-text-and-faq) appears in search results with a physical-card transcription, cost/tag lines, and a first-edition Search for Life clarification. Direct access returned HTTP 403. Search excerpts were insufficient to retrieve and verify the complete 268-card table, so they were not used to mark any card verified.

Publisher product/rulebook references confirm the game and expansion scope but did not yield an accessible edition-specific catalog containing every name, printed number, cost, and tag in this bounded search. The previously reviewed rulebooks and FAQ evidence remain recorded in [CARD_RULES_REVIEW.md](CARD_RULES_REVIEW.md). No source that merely runs the adopted engine was treated as independent evidence.

## Scope and method

The physical-card index contains 669 entries. Selecting only its `primary: Prelude` entries is insufficient: it also includes ten promo Preludes numbered `X39`, `X40`, `X41`, `X42`, `X43`, `X49`, `X54`, `X65`, `X78`, and `X80`. Those were excluded by the defined base-plus-Prelude scope.

The compared inventory used projects `001`–`208`, Prelude cards/projects `P01`–`P42`, and corporations assigned to Base, Corporate Era, or Prelude. This produced exactly 268 distinct names with no unmatched catalog rows or extra reference rows. Matching used lowercase names with punctuation removed, followed by explicit inspection of every spelling difference. Gameplay tag comparisons retained multiplicity (for example, two science tags on Research); an event-type marker was not treated as a gameplay tag.

| Supported group | Definitions | Physical-index name/set matches | Physical-index project/Prelude numbers | Static-encoding gameplay-tag checks | Static-encoding project-cost checks |
| --- | ---: | ---: | ---: | ---: | ---: |
| Base projects | 137 | 137 | 137 | 137 | 137 |
| Corporate Era projects | 71 | 71 | 71 | 71 | 71 |
| Prelude projects | 7 | 7 | 7 | 7 | 7 |
| Prelude cards | 35 | 35 | 35 | 35 | Not applicable |
| Regular corporations | 17 | 17 | No numbers supplied | 17 | Not applicable |
| Beginner Corporation | 1 | 1 | No number supplied | Absent | Not applicable |
| **Total** | **268** | **268** | **250** | **267** | **215** |

The static encoding matched all 215 project costs, all 267 available gameplay-tag multisets, and all 250 project/Prelude numbers. Its 52 corporation/Prelude entries omit a play price, whereas the engine represents their cost as zero; these are different representations of a non-project price, not independently verified printed zeroes. Beginner Corporation is absent from that source.

The analysis CSV also matched all 208 base/Corporate Era project costs and gameplay-tag multisets. Three explicit name aliases were necessary: Magnetic Field Generator → Magnetic Field Generators, Protected Habitat → Protected Habitats, and Underground Detonation → Underground Detonations. Its `2 science` entry was expanded to two science tags, and `event` was treated as a card type rather than a gameplay tag. It supplies no Prelude comparison and was not used to establish printed numbering.

Requirements, starting resources, VP, action timing, effect wording, and later errata were not exhaustively reconciled in this metadata pass. Matching costs and tags do not establish that an effect summary or engine interaction is correct.

## Differences and dispositions

| Field | Catalog/engine | Reference | Disposition |
| --- | --- | --- | --- |
| Heather number | `88` | `088` in both text references | Numeric identity agrees; preserve the engine ID for compatibility and record `088` only in the secondary reference field. |
| Corporation identifiers | `R00` and other engine `R` identifiers | Physical index has blank numbers | Do not treat engine or static-page corporation identifiers as printed numbers. |
| P01 name | Allied Bank | Allied Banks in Simeonov list | Physical index agrees with Allied Bank. Retain catalog name; static-list spelling variation only. |
| P11 name | Eccentric Sponsor | Excentric Sponsor in Simeonov list | Physical index agrees with Eccentric Sponsor. Retain catalog name; static-list spelling variation only. |

The physical index differs only in capitalization for these 12 names: ArchaeBacteria, Beam From A Thorium Asteroid, Convoy From Europa, Methane From Titan, Search For Life, Towing A Comet, Water Import From Europa, CrediCor, PhoboLog, ThorGate, Io Mining Industries, and Cheung Shing MARS. These differences do not identify different cards. Catalog display spelling and engine IDs remain unchanged.

No proven card-effect error was found by this metadata pass. No engine rules, descriptions, catalog data, or artwork were changed.

## Register updates and remaining gate

[card-coverage.csv](card-coverage.csv) records the bounded result for every supported card using three appended fields:

- `secondary_reference_card_id`: the source's number for 250 projects/Preludes, including Heather `088`; blank for all 18 corporations.
- `metadata_review`: `secondary_name_set_number_match_edition_unverified` for those 250 rows, or `secondary_name_set_match_no_number_edition_unverified` for corporations.
- `metadata_source_url`: the immutable physical-index source URL.

`printed_card_id` remains blank and `rules_review` remains `not_reviewed`. This is deliberate: neither a claimed physical-card index without printing provenance nor a shared-contributor representation establishes a completed edition-specific independent review. The existing `upstream_card_id` values, implementation statuses, and inherited-test results are unchanged. The gameplay-tag and cost consistency checks have not been promoted to independent verification in the register.

Closing the remaining gate requires an accessible edition-identified primary source, or a documented independent transcription with that provenance, covering printed IDs, costs, gameplay-tag multiplicities, requirements, and complete effects for the supported inventory. Corporation cards need an explicit distinction between absent printed numbering and implementation identifiers. The review must also identify applicable errata and replacement-card editions. These are concrete evidence gaps; they are not implied to be resolved by passing the inherited engine tests.

Validation for this documentation/register update: all four catalog checks passed; the inherited-test build still resolved all 268 card test files and all nine existing prompt overlays. A field-by-field comparison against the starting CSV confirmed that all 11 pre-existing columns were unchanged for all 268 rows.
