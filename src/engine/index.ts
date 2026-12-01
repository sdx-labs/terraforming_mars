import {Game} from '../../vendor/terraforming-mars/src/server/Game';
import {Player} from '../../vendor/terraforming-mars/src/server/Player';
import {Server} from '../../vendor/terraforming-mars/src/server/models/ServerModel';
import {globalInitialize} from '../../vendor/terraforming-mars/src/server/globalInitialize';
import {markAsLiveServer} from '../../vendor/terraforming-mars/src/server/utils/server';
import {StrongRandom, deserializeRandom, type SerializedRandom} from '../../vendor/terraforming-mars/src/common/utils/Random';
import {DEFAULT_EXPANSIONS} from '../../vendor/terraforming-mars/src/common/cards/GameModule';
import type {InputResponse} from '../../vendor/terraforming-mars/src/common/inputs/InputResponse';
import type {Color} from '../../vendor/terraforming-mars/src/common/Color';
import type {GameId, PlayerId, SpectatorId} from '../../vendor/terraforming-mars/src/common/Types';
import {Phase} from '../../vendor/terraforming-mars/src/common/Phase';
import {installRulePatches} from './rule-patches';
import {actionContext} from './action-context';
import {prepareResolution, acceptResolution, resolutionContext} from './resolution-context';
import {requiredDecisionColors} from './progress';
import type {AwardScoreBasis} from '../shared/objectives';
import {projectHistory} from './history';
import {installEligibilityObservers} from './project-eligibility';
import {installCardActionObservers} from './card-action-eligibility';

markAsLiveServer();
globalInitialize();
installRulePatches();
installEligibilityObservers();
installCardActionObservers();

export const ENGINE_VERSION = 'ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e';
export const ADAPTER_VERSION = 2;
export const SEAT_COLORS = ['red', 'green', 'yellow', 'blue', 'black', 'purple'] as const;
export type Settings = {prelude: boolean; corporateEra: boolean; drafting: boolean; soloTR: boolean};
export type Seat = {id: string; name: string; color: Color; beginner: boolean};
export type Manifest = {
  version: 1;
  engineVersion: string;
  adapterVersion: number;
  gameId: string;
  createdAt: string;
  settings: Settings;
  seats: Seat[];
  randomState: SerializedRandom;
};
export type AcceptedInput = {seatId: string; input: InputResponse};

export function createManifest(seats: Seat[], settings: Settings, gameId: string, randomState?: SerializedRandom): Manifest {
  if (seats.length < 1 || seats.length > 6) throw new Error('Choose one to six players.');
  if (new Set(seats.map(s => s.id)).size !== seats.length || new Set(seats.map(s => s.color)).size !== seats.length) throw new Error('Seats and colors must be unique.');
  if (seats.some(s => !SEAT_COLORS.includes(s.color as typeof SEAT_COLORS[number]))) throw new Error('Unsupported player color.');
  if (seats.length > 1 && settings.soloTR) throw new Error('The TR objective is only available in solo play.');
  if (seats.length === 1 && (!settings.corporateEra || settings.drafting)) throw new Error('Solo uses Corporate Era without drafting.');
  const corporationCount = 10 + (settings.corporateEra ? 2 : 0) + (settings.prelude ? 5 : 0);
  if (seats.filter(s => !s.beginner).length * 2 > corporationCount) throw new Error('Six experienced players need Corporate Era or Prelude to deal distinct corporation offers.');
  // Beginner-plus-Prelude has special upstream setup behavior; enable only after its own audit.
  if (settings.prelude && seats.some(s => s.beginner)) throw new Error('Beginner corporations currently require Prelude to be off.');
  if (seats.length === 1 && seats[0].beginner) throw new Error('Solo play uses the regular corporation selection.');
  return {version: 1, engineVersion: ENGINE_VERSION, adapterVersion: ADAPTER_VERSION, gameId, createdAt: new Date().toISOString(), settings: {...settings}, seats: structuredClone(seats), randomState: randomState ?? StrongRandom.newInstance().serialize()};
}

export async function replayGame(manifest: Manifest, journal: AcceptedInput[]): Promise<Game> {
  if (manifest.version !== 1 || manifest.engineVersion !== ENGINE_VERSION || manifest.adapterVersion !== ADAPTER_VERSION) throw new Error('This game requires a different engine or adapter version.');
  const players = manifest.seats.map(s => new Player(s.name, s.color, s.beginner, 0, s.id as PlayerId));
  const game = Game.newInstance(manifest.gameId as GameId, players, players[0].id, `s-${manifest.gameId}` as SpectatorId, {
    expansions: {...DEFAULT_EXPANSIONS, corpera: manifest.settings.corporateEra, prelude: manifest.settings.prelude},
    draftVariant: manifest.settings.drafting,
    soloTR: manifest.settings.soloTR,
    showTimers: false,
    undoOption: false,
    showVP: 'yours',
  }, deserializeRandom(structuredClone(manifest.randomState)));
  // Every beginner has already played its corporation and started the first
  // action. Upstream then unconditionally labels setup as research, although
  // no initial research prompts exist. Mixed tables still need that phase.
  if (manifest.seats.every(seat => seat.beginner)) game.phase = Phase.ACTION;
  game.createdTime = new Date(manifest.createdAt);
  for (const command of journal) {
    const player=game.getPlayerById(command.seatId as PlayerId);
    const resolution=prepareResolution(player,command.input);
    player.process(structuredClone(command.input));
    // Upstream completion has an asynchronous persistence boundary, even with our no-op adapter.
    await Promise.resolve();
    acceptResolution(player,resolution);
  }
  return game;
}

export async function applyInput(manifest: Manifest, journal: AcceptedInput[], command: AcceptedInput) {
  const game = await replayGame(manifest, journal);
  const player = game.getPlayerById(command.seatId as PlayerId);
  if (!player.getWaitingFor()) throw new Error('The table is not waiting for a decision from this seat.');
  // Upstream permits unlimited repicks while the other seats are drafting.
  // Lock a submitted pick so one waiting seat cannot grow the durable journal
  // indefinitely without advancing play.
  if (game.phase === Phase.DRAFTING && player.getWaitingFor()?.optional) throw new Error('Your draft pick is saved. Wait for the next draft round.');
  const resolution=prepareResolution(player,command.input);
  player.process(structuredClone(command.input));
  await Promise.resolve();
  acceptResolution(player,resolution);
  return game;
}

/** Explicit projection: never send the serialized game or the command journal. */
export function projectGame(game: Game, seatId: string, revision: number) {
  const player = game.getPlayerById(seatId as PlayerId);
  const model = Server.getPlayerModel(player);
  const draftPickSaved = game.phase === Phase.DRAFTING && player.getWaitingFor()?.optional === true;
  // Readiness is public coordination information. Expose only a boolean,
  // never the other seat's prompt, choices, or selected cards.
  const requiredDecisions = new Set(requiredDecisionColors(game));
  const publicPlayers = model.players.map(p => ({
    name: p.name, color: p.color, isActive: p.isActive, cardsInHand: p.cardsInHandNbr,
    hasRequiredDecision: requiredDecisions.has(p.color),
    resources: {megacredits: p.megacredits, steel: p.steel, titanium: p.titanium, plants: p.plants, energy: p.energy, heat: p.heat},
    production: {megacredits: p.megacreditProduction, steel: p.steelProduction, titanium: p.titaniumProduction, plants: p.plantProduction, energy: p.energyProduction, heat: p.heatProduction},
    terraformRating: p.terraformRating, tableau: p.tableau, tags: p.tags,
    actionsTakenThisRound: p.actionsTakenThisRound,
    actionsThisGeneration: p.actionsThisGeneration,
    steelValue: p.steelValue, titaniumValue: p.titaniumValue, cardCost: p.cardCost,
    score: game.phase === 'end' || p.color === player.color ? p.victoryPointsBreakdown : undefined,
  }));
  return {
    revision, seatId, color: player.color, draftPickSaved, promptId: model.waitingFor && !draftPickSaved ? `${revision}:${seatId}` : null,
    game: {
      id: game.id, phase: game.phase, generation: game.generation,
      activeColor: game.activePlayer.color, firstColor: game.first.color,
      oxygen: game.getOxygenLevel(), temperature: game.getTemperature(), oceans: model.game.oceans,
      deckSize: model.game.deckSize, discardPileSize: model.game.discardPileSize,
      spaces: model.game.spaces, milestones: model.game.milestones,
      awards: model.game.awards.map(award=>({...award,scoreBasis:(game.phase===Phase.END?'final':
        !game.isDoneWithFinalProduction()&&['Thermalist','Miner'].includes(award.name)?'after-production':'current') as AwardScoreBasis})),
      passedPlayers: model.game.passedPlayers, lastSoloGeneration: game.lastSoloGeneration(),
      soloWin: game.phase === 'end' ? game.isSoloModeWin() : undefined,
      extendedTable: game.players.length === 6,
    },
    players: publicPlayers,
    hand: model.cardsInHand,
    offers: {corporations: model.dealtCorporationCards, preludes: model.dealtPreludeCards, projects: model.dealtProjectCards},
    draftedCards: model.draftedCards,
    pendingPreludes: model.preludeCardsInHand,
    history: projectHistory(game.gameLog,player.id),
    decision: model.waitingFor && !draftPickSaved ? {...model.waitingFor, optional: player.getWaitingFor()?.optional ?? false} : null,
    actionContext: actionContext(player),
    resolutionContext: resolutionContext(player),
  };
}
