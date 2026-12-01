# Legal winning solo transcripts

These synthetic fixtures contain only an initial manifest and accepted typed inputs for the pinned engine/adapter. A bounded local search selected ordinary deals containing useful corporations, then a simple policy chose affordable production/terraforming cards, standard projects, conversions and available corporation actions. It did not inspect future deck order or edit a resource, track, card, generation or result. The transcripts preserve the resulting legal choices; tests replay them from generation 1.

| Transcript | Objective | Initial sfc32 state | Corporation | Decisions | Deadline | Final TR | Final VP |
| --- | --- | --- | --- | --- | --- | --- | --- |
| `base.json` | 63 TR | `[318,200,300,400]` | United Nations Mars Initiative | 87 | 14 | 63 | 65 |
| `prelude.json` | 63 TR | `[488,200,300,400]` | United Nations Mars Initiative | 84 | 12 | 63 | 65 |
| `terraform-base.json` | Complete three tracks | `[3,200,300,400]` | Ecoline | 85 | 14 | 56 | 70 |
| `terraform-prelude.json` | Complete three tracks | `[1,200,300,400]` | CrediCor | 96 | 12 | 58 | 72 |

Each 63 TR game reaches its goal with oxygen still at 3%, then places exactly one final greenery on a space without printed bonuses. That placement spends eight plants, leaves oxygen/TR unchanged and raises the owned greenery count from three to four. Final scoring is independently expressible as 63 TR + four greeneries − two points for Bribed Committee = 65 VP, with no other scoring categories.

Both terraforming games complete 14% oxygen, +8°C and nine oceans, then retain an action-phase choice before resolving the deadline. They win below 63 TR, proving that the two objectives remain distinct. Base scores 14 starting TR + 42 parameter steps + 14 greeneries = 70 VP. Its six remaining plants are below Ecoline's seven-plant threshold, so it has no final greenery choice. Prelude adds Bribed Committee's two TR, reaches 15 greeneries after one final placement, and has −1 card VP from Flooding (−1), Bribed Committee (−2) and Lake Marineris (+2): 58 + 15 − 1 = 72. Its final greenery spends eight plants and retains the printed one-steel bonus without changing oxygen/TR. Neither game has city, milestone or award points.

The browser fixture inserts only the initial manifest into a new temporary local database with an empty journal and synthetic membership. Every gameplay decision is subsequently entered through the real UI and accepted by the unchanged Worker. It does not insert a winning checkpoint or the transcript into the database. Existing unseeded browser journeys separately cover normal UI creation/setup for all four presets. These deterministic transcripts do not establish general strategy success, hosted authentication or human usability.
