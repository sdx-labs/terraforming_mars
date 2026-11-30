# Terraforming Mars | Private game table

**Build plan for Sean and friends · November 30, 2026**  
**Stage:** Design review. The game, invitations, and hosting tests are future work.

## Decisions for the first game night

| Decision | Proposed starting point | What your answer changes |
| --- | --- | --- |
| Which boxes do you play? | The original Tharsis map, all base-box corporations and projects, Corporate Era and optional drafting. Name any must-have expansion, alternate map, promo set, or house rule. | Determines the deck, legal moves, map data and scoring tests. If your group always plays Prelude, its deal and setup belong in the first playable release. |
| When and where will you play? | A laptop or tablet for game night, with full turns on a phone between sessions. The table waits for the next player without a turn clock. | A mostly asynchronous group benefits from reminders and a better catch-up view. A mostly live group benefits most from quick board updates and fewer prompts. |
| Who can sit down? | Share one table URL. Each invited friend signs in and returns to their own seat from another device. | An email-bound seat protects a forwarded link. A personal link that works without sign-in is easier to join, but whoever holds it can use it until revoked. |

The release target is a complete multiplayer game for 2–5 friends. The publisher also has a one-player ruleset. Solo can be included in the coverage list if your group wants a practice mode. [FryxGames game page and expansion list](https://fryxgames.se/product/terraforming-mars/)

## What play should feel like

**Open the table.** The host chooses the map and sets, then friends join their seats. Everyone sees the same board, tile ownership, oxygen, temperature, oceans, generation and active player. Each player sees their own hand, card offers and unfinished choices. The host sees the same public information as any other player. Tabletopia’s shared-room and private-hand model is a useful precedent. [Tabletopia player FAQ](https://help.tabletopia.com/knowledge-base/faq/)

**Take a turn.** On a laptop, keep the board, your resources and the current decision visible together. Tapping a card shows its effective price, available payment materials, requirements and eligible targets. Tapping a hex previews the placement bonus before you commit. After one action, **End turn** keeps you in the rotation. **Pass for this generation** has its own confirmation because it takes you out until production. On a phone, switch between **Board**, **Hand** and **Tableau** without losing your pending choice. [FryxGames rulebook](https://fryxgames.se/wp-content/uploads/2023/04/TMRULESFINAL.pdf)

**Pick up tomorrow.** Save each accepted move and any outstanding decision. On return, show what changed, who acts next, and the exact choice waiting for you. For example, if a friend raised the temperature and earned an ocean placement, that friend resumes at the ocean choice. Board Game Arena demonstrates how one asynchronous table can also update live and offer reminders and a move history. [Board Game Arena turn-based FAQ](https://en.doc.boardgamearena.com/Turn_based_FAQ)

## Build sequence

| Milestone | Work | Evidence needed to move on |
| --- | --- | --- |
| 1. Verify the rules engine and hosting | Pin a version of the existing GPLv3 community implementation. Review its reuse terms, asset notices and known rule differences. Exercise a card payment, a triggered tile choice, save and resume in the Sites server environment. Check which external invitation options this specific Site supports. | Two separate signed-in test players can rejoin their seats, see only the correct cards and reach the same board state. If the engine requires a separate service, present the hosting cost and maintenance tradeoff before adding one. |
| 2. Build the private table | Add host setup, room membership, the shared hex map, private hand, public tableaux, resource production, legal-action prompts and a move history. Store game state in a durable database. The server checks the player and the game version, applies a move once and returns only what that seat may see. | A second click or an old browser tab cannot spend twice. A forwarded room URL follows the chosen access policy. Reconnecting after a move restores the pending choice. |
| 3. Complete the selected game | Reconcile the deck with the chosen edition by printed card ID. Cover setup, research and optional drafting, turn order, one- and two-action turns, production, standard projects, milestones, awards, placements, triggered effects, final greenery and scoring. Add every selected expansion and test its interactions. | Each in-scope card and corporation has a checked effect and a reproducible test. Each enabled map has verified hexes, bonuses and restrictions. No selected effect requires moving pieces by hand. |
| 4. Play through and release | Run full independent-browser games at two and five seats. Include disconnects during research, a double submission and a scoring tie. Test the target phone layout and cross-device return. Publish the game to the chosen audience after these checks. | All seats see matching public state. Private choices stay private throughout. A hand-scored endgame agrees with the score sheet, and an invited friend can join and finish a turn using the deployed link. |

The community implementation already covers the base game and several expansions. Its maintainers document exceptions. Reusing verified behavior could save substantial work, and testing a small slice first will establish whether it fits the host. [Project and license](https://github.com/terraforming-mars/terraforming-mars) · [Maintainers’ coverage notes](https://github.com/terraforming-mars/terraforming-mars/wiki/About-game-correctness)

## What counts as complete

- **Every card in the chosen edition works.** The original English rulebook lists 208 project cards and 17 physical corporation cards, including beginner copies. Track which belong in each setup. For each card, verify applicable requirements, payment, targets, ongoing effects and victory points. Design original card faces and board graphics, write fresh effect descriptions, and use licensed assets where available. Physical copies alone do not establish digital reproduction rights for the printed art and wording. [Rulebook inventory](https://fryxgames.se/wp-content/uploads/2023/04/TMRULESFINAL.pdf) · [U.S. Copyright Office guidance on games](https://www.copyright.gov/register/tx-games.html)
- **The finish plays out correctly.** When the ninth ocean, 14% oxygen and +8°C are all reached, finish the generation, run production and offer final plant conversions. Show scoring by terraform rating, milestones, funded awards, greenery, city adjacency and cards. Apply the megacredit tiebreaker when needed. [Game end and scoring](https://boardgamearena.com/gamepanel?game=terraformingmars)
- **Friends can trust the table.** Verify with two independent player sessions that an opponent’s private hand, draft picks and deck order are absent from the data their device receives. Public history can report a card draw without naming the card. A disconnected player comes back to their own seat.

**Next decision:** Record the group’s boxes, play schedule and invitation preference in this plan. Those answers set the first playtest scope.

