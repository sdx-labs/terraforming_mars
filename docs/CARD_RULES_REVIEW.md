# Card catalog and rules review

Reviewed 2026-11-30 against the pinned engine, published rules, and the secondary references below. This is a targeted independent review of high-risk interactions, not a claim that every printed card has been independently transcribed and verified.

## Catalog scope and provenance

The public catalog contains exactly 268 definitions: 215 projects, 35 Preludes, and 18 corporations from the base game, Corporate Era, and Prelude manifests. It also contains seven standard projects, including the solo TR variant's Buffer Gas. Names, engine identifiers, costs, tags, requirements, starting money, and scoring metadata come from engine commit `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e`. The build checks the manifest against `docs/card-coverage.csv`.

The catalog's `id` is the pinned engine's `metadata.cardNumber`. These identifiers are unique within this catalog; their consistency with every edition's printed numbering has **not** been independently verified. In particular, engine corporation identifiers are not evidence of printed numbering. Catalog descriptions remain marked `authored_from_pinned_behavior_pending_independent_review` to avoid presenting this targeted review as complete card-by-card certification.

The three source JSON files contain independently authored functional summaries. They cover actions and ongoing effects as well as immediate effects. They are accompanied by common rules notes rather than repeatedly explaining universal rules on each card. No scanned cards or publisher artwork are included. `dist/catalog-source.json` retains raw upstream presentation metadata only as a local build aid; `dist/catalog.json` strips those fields and includes only public static facts. Its construction does not instantiate a game or read a player's state, hand, deck, credentials, or random seed.

## Independent references

| Reference | What was checked | Evidence limit |
| --- | --- | --- |
| [Terraforming Mars base rulebook, printed-rule PDF mirror](https://cdn.1j1ju.com/medias/13/3f/fb-terraforming-mars-rule.pdf), especially pp. 6, 9–11, 15 | Resource payments; mandatory production decreases; red-bordered removal including own resources, partial amounts and declining; requirements; event tags; actions; global maxima; standard projects | Complete printed rulebook read through a third-party mirror, not the publisher's host. |
| [FryxGames Prelude rulebook](https://fryxgames.se/wp-content/uploads/2023/07/TM_PRELUDE_ENG_RULESi.pdf) | Expansion counts; four dealt/two selected; initial cards paid before Preludes resolve; wild tags; 12-generation solo; 63-TR variant and Buffer Gas | Publisher-hosted primary source. The later unresolvable-Prelude ruling is absent from this edition. |
| [Dized Terraforming Mars FAQ](https://rules.dized.com/game/Y2e4M8-fRH-fyWwjwVHsbw/faq) | Search for Life discard; Robotic Workforce immediate production and decreases; own-card requirements; event timing; trigger ordering; action frequency; corporation first action | Secondary rules reference. |
| [Ludex Terraforming Mars FAQ](https://ludex.dev/terraforming-mars/faq/) | Mining Expedition optional amounts; Power Infrastructure cannot spend zero; Valley Trust discount per science tag; Moss/Viral Enhancers; Media Group rebate after payment | Secondary compilation linking rulings. Its linked BoardGameGeek official FAQ could not be read because the request returned HTTP 403. |
| [Discussion quoting the designer's unresolvable-Prelude ruling](https://www.reddit.com/r/TerraformingMarsGame/comments/10k6cox/new_official_rule_unresolveable_preludes_are/) | A selected unresolvable Prelude is discarded for 15 M€; this is not an alternative when it can resolve | Secondary quotation agrees with the pinned engine. The [linked primary ruling](https://boardgamegeek.com/thread/2993276/article/41533232) returned HTTP 403; primary verification remains outstanding. |

## Corrections and clarifications

- Red-bordered **resource removal** can be declined, can remove fewer resources, and can target the acting player when otherwise eligible. This does not make action costs or production decreases optional. Mining Expedition, Flooding, Sabotage, Hired Raiders, and the shared removal rules now say this explicitly. Resources unavailable on a target cannot be removed or stolen.
- Flooding's target must own a tile adjacent to the newly placed ocean; this may be the player who played Flooding. Artificial Lake uses an eligible unreserved land space and does not grant permission to occupy the reserved Noctis City space.
- Mandatory plant losses on Moss and Nitrophilic Moss remain distinct from optional attacks. The plant gained through Viral Enhancers can cover one plant of the loss when the triggers are resolved in the appropriate order.
- Power Infrastructure's energy payment must be positive. Valley Trust discounts each science tag, so Research receives 4 M€ off. Media Group's rebate arrives after the event cost is paid and cannot finance that payment.
- Research Coordination and Research Network provide a wild tag for the owner's actions after play, including claiming milestones. A wild tag does not trigger tag effects when played and does not count in final scoring. A card cannot satisfy its own play requirement with its own tags.
- Search for Life discards the revealed card. Robotic Workforce copies immediate production, including decreases, rather than ongoing actions or effects. Resource additions on other cards identify eligible cards controlled by the recipient. Predators can target any eligible animal card, including its owner's card; Pets remains protected even from its owner.
- Vitor's starting resources reflect the engine's current 48 M€ treatment; its award-funding first action is multiplayer-only. Corporation actions, ongoing discounts, and scoring are separately described. Prelude summaries include effects, play restrictions, and the current fizzle rule where relevant.
- Common notes retain the −5 M€ production floor, standard metal values, no metal change on overpayment, complete-group scoring, once-per-generation card actions, repeatable standard projects, maximum global parameters, and payment-before-rebate timing.

## Local engine corrections

`src/engine/rule-patches.ts` installs idempotent prototype adapters before gameplay; the pinned vendor tree stays unchanged. The server's adapter version distinguishes saved games using these prompt choices.

| Adapter | Behavior covered |
| --- | --- |
| `RemoveAnyPlants` | Append bounded partial removal; offer own plants even when opponents have none; preserve protection and Botanical Experience's reduced cap. |
| `HiredRaiders` | Partial transfers, explicit decline, optional own zero-net theft, and partial/zero neutral-player theft in solo. |
| `Sabotage` | Partial removal and own targets for all three resource alternatives. |
| `Flooding` | Own adjacent owners and bounded partial M€ removal, while retaining the original opponent selection and skip. |
| Optional `RemoveResourcesFromCard` and `Virus` | Partial multi-resource animal removal, protected targets, self targets, and skip; mandatory removals and payments use the original implementation. |

Existing full-amount choices and skip choices retain their indices where those choices existed. New amount choices use integers from 1 through the available maximum minus one; zero remains the skip choice. Virus preserves its original full-choice/skip prefix when flattening choices. An explicit self or skip choice in solo does not prematurely trigger neutral-player bookkeeping or insurance, and a selected neutral attack resolves once. The original no-self-target solo fast path remains intact. Botanical Experience and insurance are outside the enabled base/Prelude content; their existing hooks are preserved where exercised, not presented as released expansion support.

`tests/attack-rules.test.mjs` bundles fixtures against the same production adapters and submits typed input responses. It checks actual resource movement, invalid amounts, protected targets, own-only targets, solo choices and side effects, preserved full-choice indices, and unchanged mandatory costs. `tests/catalog.test.mjs` checks deck completeness, public-field boundaries, key numerical facts, and reviewed text distinctions. Passing these tests does not certify all 268 descriptions or unsupported expansion combinations.

### Inherited assertions updated at build time

The unchanged vendor tests run against the production adapters. Nine tests asserted the old, narrower set of legal prompt choices. The raw run after these fixes produced **960 passing and 9 failing** selected tests. `scripts/rules-test-overlays.mjs` updates only the following exact assertions in memory during bundling; it does not remove tests, change the engine, or edit vendor files. Every source anchor must occur exactly once in its named file, and the build fails unless all nine overlays apply. Existing resource and terraforming assertions remain in place.

| Inherited test | Raw divergence | Revised assertion |
| --- | --- | --- |
| `BigAsteroid > Works fine in solo` | Expected no prompt despite own plants | Submit the existing skip option through typed input processing; retain plants/temperature/titanium checks. |
| `Comet > Provides no options if there is nothing to confirm` | Expected no prompt despite own plants | Submit skip; retain own-plant and temperature checks. |
| `GiantIceAsteroid > Should play` | Expected 3 options, received 5 | Expect the original three choices plus two partial choices. |
| `HiredRaiders > Should play` | Expected 3 options, received 7 | Expect the original choices plus partial and own choices; retain both full-transfer checks. |
| `HiredRaiders > Works in solo` | Expected 2 options, received 5 | Expect two full neutral thefts, decline, and two partial amounts; retain full-reward checks. |
| `Sabotage > Should play` | Expected 4 options, received 7 | Expect the original full/skip choices plus three partial amounts; retain all three resource-removal checks. |
| `Sabotage > Solo, player has Mons Insurance` | Expected 2 options, received 4 | Include own full/partial M€ removal; retain neutral/skip insurance checks. |
| `Virus > Can play when no other player has resources` | Expected no prompt despite own plants | Submit skip; retain the own-plant balance check. |
| `Virus > Can remove own plants` | Expected 3 options, received 5 | Include two appended partial amounts; retain the original full/full/skip ordering and own-removal checks. |

The three no-prompt test titles are updated to describe the explicit optional choice. `npm run test:rules` retains all **969 selected tests**. The existing exclusion of `RegolithEaters Can act with reds, 3MC` is unchanged: it requires the unsupported Turmoil context removed by the production manifest boundary. `npm run test:rules:all-contexts` exposes that context check as well.

To reproduce the original nine failures without overlays, leaving the normal gate artifact intact:

```sh
node scripts/build-rules-tests.mjs --raw
./node_modules/.bin/mocha --reporter dot --grep '^RegolithEaters Can act with reds, 3MC$' --invert dist/rules-tests.raw.mjs
```

## Remaining review limits

- Printed IDs and the complete text of every card still need an edition-specific, independent card-by-card check. The later [metadata reconciliation](CARD_CATALOG_RECONCILIATION.md) corroborates all 268 names and 250 project/Prelude numbers against a separate physical-card index, but its printing is unspecified. Cost/tag consistency checks use sources whose data independence is not established. These results do not close the review gate.
- The later Prelude fizzle rule still needs direct primary-source confirmation; the current behavior is supported by the pinned engine and the accessible secondary quotation.
- These changes do not validate a six-player balance variant. Six seats are an implementation capacity decision separate from the published player-count rules.
- Expansion-specific interactions beyond the enabled base, Corporate Era, and Prelude set are not within this release's rules claim.
