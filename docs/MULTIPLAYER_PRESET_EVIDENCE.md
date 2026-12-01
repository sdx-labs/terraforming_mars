# Multiplayer presets and research drafting

December 1, 2026. These checks extend the local validation of published version 32. They use the actual rules adapter and Worker with synthetic accounts and temporary local D1, initialized by the packaged migrations. No production game, audience, application code, rules or saved-input meaning changes.

## Service matrix

[The preset test](../tests/multiplayer-presets.test.mjs) creates and joins every supported case through the normal HTTP service, using ordinary shuffling. Each game completes setup, passes the first two generations, resolves research in generations 2 and 3, buys one project per player per generation and reaches generation 3's action phase. Drafting cases verify both directions of passing. The matrix stops there; complete multiplayer and solo games are covered by the separate journeys in [the browser guide](BROWSER_TESTING.md).

| Seats | Experienced crew | Beginner crew | Mixed crew | Supported cases | Expected rejections |
| --- | --- | --- | --- | --- | --- |
| 2 | 8 | 4 | 4 | 16 | 0 |
| 3 | 8 | 4 | 4 | 16 | 0 |
| 4 | 8 | 4 | 4 | 16 | 0 |
| 5 | 8 | 4 | 4 | 16 | 0 |
| 6 | 6 | 4 | 4 | 14 | 2 |
| Total | 38 | 20 | 20 | 78 | 2 |

Experienced crews cross Corporate Era, Prelude and research drafting on/off. Beginner and mixed crews cross Corporate Era and drafting with Prelude off. Mixed means one beginner in the final seat and experienced players in the others; it does not enumerate every possible mix or seating permutation. The two six-seat experienced configurations without Corporate Era or Prelude must reject creation because ten corporations cannot supply twelve distinct offers. Both return the expected validation error without creating a room.

The matrix checks unique seats/private offers, the sixth-seat variant flag, stored settings, beginner setup and production, first-player rotation, research availability and purchase costs. Beginners in mixed crews wait for corporation selection before receiving their ten free cards and 42 M€. Research purchases account for Helion's separate legal payment step. In each drafting generation, every remaining pack must pass to the expected adjacent seat: next seat in generation 2, previous seat in generation 3. Three explicit picks and the automatically kept final card must form exactly the four purchase offers. Saved picks expose no new decision until the round advances. Other players' current private packs and internal save keys remain absent from projections.

All accepted decisions are compared with the stored journal. A fresh replay of each saved manifest/journal reproduces all **308 final seat projections**, after normal JSON wire serialization. This is a new rules-engine instance; the browser journey below separately restarts the Worker. Distinct synthetic accounts per matrix case avoid interference between unrelated games; the request budget is never disabled, reset or bypassed.

The setup policy buys no initial projects and selects legal minimum choices. From each four-card Prelude offer it chooses alternatives to Eccentric Sponsor and Ecology Experts, whose project-playing strategies are outside this preset/research matrix. Separate card-rule and complete-game checks remain necessary; this matrix does not claim exhaustive card effects or strategies.

## Six-seat browser journey

The added browser case creates and joins a six-seat beginner/base table through normal controls, with Corporate Era and Prelude off and research drafting on. Sixty distinct private starting cards, 42 M€ and one production in each resource are checked. All 60 accepted gameplay decisions use the real UI: twelve generation passes, 36 draft picks and twelve purchases. Twelve final draft cards are kept automatically. No fixture manifest, preaccepted journal, changed resource or deterministic deck is inserted.

After the first generation-2 pick, the host sees “Draft pick saved” and no confirmation control. Five other seats still have their own private choices. All contexts close, the Worker restarts against the same database, and six fresh contexts reconstruct exactly those projections. The saved pick stays locked; the next round unlocks normally after the other five players choose. Both generation-2 and generation-3 pack directions, all four purchase offers and the 3 M€ purchase cost are verified for every seat. After research, each seat has 60 M€ in generation 2 and 78 M€ in generation 3, and the six final hands contain 72 distinct private cards. Normal polling/native focus refresh supplies state updates; API responses are not mocked.

The focused run passes in Chromium 156.0.8078.79 in 64.929 seconds, with zero external requests and no budget retries. The saved-pick resume and generation-3 draft captures are under ignored `outputs/browser-drafting-focused/`, alongside `drafting-evidence.json`; the log is `/tmp/mars-drafting-focused.log`. The complete application gate passes **371/371** checks, including all **80/80** matrix cases; its log is `/tmp/mars-presets-release-tests.log`. The final combined browser regression passes **6/6** tests in **440.192 seconds**, with zero external requests in every test group. Its log is `/tmp/mars-presets-integration-final.log`; final browser captures/JSON are under ignored `outputs/browser-presets-final/`, including `drafting-evidence.json`. The new drafting case needs no budget retry; the four solo winning cases honor real Retry-After waits of 14/38/45/43 seconds. The matrix run accepts 2,656 decisions; its aggregate summary is `outputs/preset-matrix-evidence.json`.

These checks establish local service/preset and six-seat browser drafting behavior. Hosted sign-in/sharing/recovery/capacity, other browser/device combinations, screen readers and play with six people remain separate acceptance work. No Site redeployment is needed for these tests and documentation.
