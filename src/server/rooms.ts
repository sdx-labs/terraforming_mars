import {applyInput, createManifest, ENGINE_VERSION, ADAPTER_VERSION, projectGame, replayGame, SEAT_COLORS, type AcceptedInput, type Manifest, type Settings} from '../engine/index';
import {RoomStore, type StoredRoom} from './store';
import {gameProgress} from '../engine/progress';
import {PHASE_LABELS, type SavedProgress, type TableProgress} from '../shared/table-progress';

export type Actor = {id: string; email: string};
type RoomSeat = {id: string; name: string; email: string; userId: string | null; color: typeof SEAT_COLORS[number]; beginner: boolean};
type Receipt = {actor: string; id: string; hash: string; revision: number};
type RematchOrigin = {sourceRoomId: string; commandHash: string};
type Room = {
  version: 1;
  title: string;
  hostId: string;
  createdAt: string;
  creationHash: string;
  rematchOrigin?: RematchOrigin;
  settings: Settings;
  seats: RoomSeat[];
  manifest: Manifest | null;
  journal: AcceptedInput[];
  receipts: Receipt[];
  paused: boolean;
  archived: boolean;
  finished?: boolean;
  progress?: SavedProgress;
};
type RoomMetadata = Pick<Room,'version'|'title'|'hostId'|'seats'|'archived'|'paused'|'finished'|'progress'> & {
  started:boolean; engineVersion?:string; adapterVersion?:number; decisionCount:number;
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public retryAfterSeconds?: number) {super(message);}
}
function fail(status: number, code: string, message: string): never {throw new ApiError(status, code, message);}
const commandIdPattern = /^[a-zA-Z0-9_-]{16,80}$/;
export function object(value: unknown): Record<string, any> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) fail(400, 'invalid_request', 'Expected a JSON object.');
  return value as Record<string, any>;
}
function text(value: unknown, label: string, max = 60): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max || /[\u0000-\u001f\u007f]/.test(value)) fail(400, 'invalid_request', `${label} must contain 1–${max} characters.`);
  return value.trim();
}
function beginner(value: unknown, fallback = false): boolean {
  if (value === undefined) return fallback;
  if (typeof value !== 'boolean') fail(400, 'invalid_beginner', 'Beginner corporation must be true or false.');
  return value;
}
export function normalizedEmail(value: unknown): string {
  const result = text(value, 'Email', 254).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(result)) fail(400, 'invalid_email', 'Use a complete email address.');
  return result;
}
function settingsFrom(value: unknown): Settings {
  const input = object(value);
  const settings = {prelude: true, corporateEra: true, drafting: false, soloTR: false};
  if (Object.keys(input).some(key => !Object.hasOwn(settings, key))) fail(400, 'invalid_settings', 'This rules option is not supported.');
  for (const key of Object.keys(settings) as (keyof Settings)[]) {
    if (key in input && typeof input[key] !== 'boolean') fail(400, 'invalid_settings', 'Rules options must be true or false.');
    if (key in input) settings[key] = input[key];
  }
  return settings;
}
function canonical(value: any): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') return `{${Object.keys(value).sort().map(k => `${JSON.stringify(k)}:${canonical(value[k])}`).join(',')}}`;
  return JSON.stringify(value);
}
async function fingerprint(value: unknown) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(canonical(value)));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('');
}
function decode(row: StoredRoom): Room {
  const room = JSON.parse(row.document);
  if (room.deleted === true) fail(404, 'not_found', 'Table not found. It may have been deleted by its host.');
  if (room.version !== 1) fail(503, 'version_unavailable', 'This table needs a newer server version.');
  return room;
}
function member(room: Pick<Room,'seats'>, actor: Actor) {
  const seat = room.seats.find(s => s.userId === actor.id) ?? room.seats.find(s => s.userId === null && s.email === actor.email);
  if (!seat) fail(403, 'not_invited', 'This account is not invited to this table.');
  return seat;
}
function encode(room: Room) {
  const document = JSON.stringify(room);
  if (new TextEncoder().encode(document).byteLength > 1_500_000) fail(507, 'table_capacity', 'This table has reached its supported save size. Your previous save is intact.');
  const audience = JSON.stringify(room.seats.map(s => s.userId === null ? `email:${s.email}` : `user:${s.userId}`));
  return {document, audience};
}
function ensureEngine(room: Room) {
  if (room.manifest && (room.manifest.engineVersion !== ENGINE_VERSION || room.manifest.adapterVersion !== ADAPTER_VERSION)) fail(503, 'saved_version_unavailable', 'This saved table needs its original rules adapter. Its saved decisions have been preserved.');
}
async function replayBudget(store: RoomStore, actor: Actor) {
  const retryAfterSeconds = await store.consumeReplayBudget(actor.id);
  if (retryAfterSeconds) throw new ApiError(429, 'replay_rate_limited', `Too many table requests. Wait ${retryAfterSeconds} seconds, then retry the same request. Your saved game is unchanged.`, retryAfterSeconds);
}
function metadata(room:Room):RoomMetadata {
  return {version:room.version,title:room.title,hostId:room.hostId,seats:room.seats,
    archived:room.archived,paused:room.paused,finished:room.finished,started:!!room.manifest,
    engineVersion:room.manifest?.engineVersion,adapterVersion:room.manifest?.adapterVersion,
    decisionCount:room.journal.length,progress:room.progress};
}
function progressView(room:RoomMetadata, seat:RoomSeat, status:string):TableProgress|null {
  const saved=room.progress;
  // Older servers may preserve this optional field while appending decisions.
  // A cache with a mismatched journal length or version must not claim a turn.
  if (!room.started || room.engineVersion!==ENGINE_VERSION || room.adapterVersion!==ADAPTER_VERSION ||
      !saved || saved.version!==1 || saved.decisionCount!==room.decisionCount ||
      !Number.isSafeInteger(saved.generation) || saved.generation<1 || typeof saved.phase!=='string' || !Object.hasOwn(PHASE_LABELS,saved.phase) ||
      !Array.isArray(saved.requiredColors) || new Set(saved.requiredColors).size!==saved.requiredColors.length ||
      saved.requiredColors.some(color=>!room.seats.some(s=>s.color===color)) ||
      !!room.finished!==(saved.phase==='end')) return null;
  return {generation:saved.generation,phase:saved.phase,
    needsAction:status==='playing' && seat.userId!==null && saved.requiredColors.includes(seat.color),
    waitingFor:room.seats.filter(s=>saved.requiredColors.includes(s.color)).map(s=>({name:s.name,color:s.color}))};
}
function summary(row: Pick<StoredRoom,'id'|'revision'|'updated_at'>, room:RoomMetadata, actor: Actor) {
  const seat = member(room, actor);
  const status=room.archived ? 'archived' : room.finished ? 'finished' : room.paused ? 'paused' : room.started ? 'playing' : 'lobby';
  return {
    id: row.id, title: room.title, revision: row.revision, updatedAt: row.updated_at,
    isHost: room.hostId === actor.id, joined: seat.userId === actor.id,
    status, progress:progressView(room,seat,status),
    playerCount: room.seats.length, joinedCount: room.seats.filter(s => s.userId !== null).length,
  };
}
async function view(row: StoredRoom, room: Room, actor: Actor, game?: Awaited<ReturnType<typeof replayGame>>) {
  const seat = member(room, actor);
  ensureEngine(room);
  const activeGame=room.manifest && seat.userId===actor.id ? game??await replayGame(room.manifest,room.journal) : undefined;
  const info=metadata(room);
  if(activeGame)info.progress=gameProgress(activeGame,room.journal.length);
  return {
    ...summary(row, info, actor), settings: room.settings, engineVersion: ENGINE_VERSION, adapterVersion: ADAPTER_VERSION,
    seats: room.seats.map(s => ({id: s.id, name: s.name, color: s.color, beginner: s.beginner, joined: s.userId !== null, yours: s.userId === actor.id, email: room.hostId === actor.id ? s.email : undefined})),
    table: activeGame ? {
      ...projectGame(activeGame, seat.id, row.revision),
      // Own accepted-input sequence distinguishes a new choice from another
      // player's public update without exposing anyone else's private inputs.
      decisionSequence: room.journal.filter(input => input.seatId === seat.id).length,
    } : null,
  };
}

export async function listRooms(store: RoomStore, actor: Actor, archived = false) {
  const rows = await store.list(actor.id, actor.email, archived);
  return rows.map(row => {
    const room=JSON.parse(row.metadata) as RoomMetadata;
    if(room.version!==1)fail(503,'version_unavailable','This table needs a newer server version.');
    return summary(row,room,actor);
  });
}

export async function readRoom(store: RoomStore, actor: Actor, id: string, knownRevision?: string | null) {
  const row = await store.get(id);
  if (!row) fail(404, 'not_found', 'Table not found.');
  const room = decode(row);
  member(room, actor);
  ensureEngine(room);
  if (knownRevision === String(row.revision)) return null;
  if (room.manifest) await replayBudget(store, actor);
  return view(row, room, actor);
}

export async function createRoom(store: RoomStore, actor: Actor, raw: unknown, rematchOrigin?: RematchOrigin) {
  const input = object(raw);
  if (typeof input.commandId !== 'string' || !commandIdPattern.test(input.commandId)) fail(400, 'invalid_command_id', 'A unique command ID is required.');
  const settings = settingsFrom(input.settings ?? {});
  if (!Array.isArray(input.invites) || input.invites.length > 5) fail(400, 'invalid_seats', 'Invite up to five friends, for six people total.');
  const host = {name: text(input.name, 'Your name', 40), email: actor.email, beginner: beginner(input.beginner)};
  const invites = input.invites.map((item: unknown) => {
    const invite = object(item);
    return {name: text(invite.name, 'Player name', 40), email: normalizedEmail(invite.email), beginner: beginner(invite.beginner)};
  });
  const people = [host, ...invites];
  if (new Set(people.map(p => p.email)).size !== people.length) fail(400, 'duplicate_email', 'Each seat needs a different email address.');
  const seats: RoomSeat[] = people.map((person, index) => ({...person, id: `p-${crypto.randomUUID()}`, color: SEAT_COLORS[index], userId: index === 0 ? actor.id : null}));
  const id = `g-${input.commandId}`;
  // Validate deck capacity and solo constraints before accepting the lobby.
  try {createManifest(seats, settings, id);} catch (error) {fail(400, 'invalid_settings', (error as Error).message);}
  const room: Room = {
    version: 1, title: text(input.title, 'Table name'), hostId: actor.id,
    createdAt: new Date().toISOString(), creationHash: await fingerprint(rematchOrigin ? {input, rematchOrigin} : input), settings,
    ...(rematchOrigin ? {rematchOrigin} : {}),
    seats, manifest: null, journal: [], receipts: [], paused: false, archived: false,
  };
  const encoded = encode(room);
  const inserted = await store.create(id, encoded.document, encoded.audience, room.createdAt);
  if (!inserted) {
    const row = (await store.get(id))!;
    const existing = decode(row);
    if (existing.hostId !== actor.id || existing.creationHash !== room.creationHash) fail(409, 'command_id_reused', 'This command ID was already used.');
    if (existing.manifest) await replayBudget(store, actor);
    return {duplicate: true, room: await view(row, existing, actor)};
  }
  return {duplicate: false, room: await view({id, revision: 0, document: encoded.document, updated_at: room.createdAt}, room, actor)};
}

export async function commandRoom(store: RoomStore, actor: Actor, id: string, raw: unknown) {
  const input = object(raw);
  if (typeof input.commandId !== 'string' || !commandIdPattern.test(input.commandId) || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) fail(400, 'invalid_command', 'A unique command ID and table revision are required.');
  const row = await store.get(id);
  if (!row) fail(404, 'not_found', 'Table not found.');
  const deletionHash = input.type === 'delete' ? await fingerprint({actorId: actor.id, command: input}) : null;
  const saved = JSON.parse(row.document);
  if (saved.deleted === true) {
    if (deletionHash && saved.deletion?.hash === deletionHash) return {deleted: true, roomId: id, duplicate: true, acceptedRevision: row.revision};
    fail(404, 'not_found', 'Table not found. It may have been deleted by its host.');
  }
  const room = decode(row);
  const seat = member(room, actor);
  const hash = await fingerprint(input);
  if (input.type === 'delete') {
    if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can delete this table.');
    if (room.receipts.some(r => r.actor === actor.id && r.id === input.commandId)) fail(409, 'command_id_reused', 'Use a new command ID to delete this table.');
    if (await store.get(`g-${input.commandId}`)) fail(409, 'command_id_reused', 'Use a new command ID to delete this table.');
    if (input.expectedRevision !== row.revision) fail(409, 'stale_revision', 'The table changed. Review it again before deleting.');
    if (input.confirmTitle !== room.title) fail(400, 'delete_confirmation', 'Type the exact table name to confirm deletion.');
    // Retain only an irreversible retry receipt. No game, players, invitations,
    // title, manifest, cards or journal survive in the live application record.
    // Older servers reject this receipt format before attempting to replay it.
    const document = JSON.stringify({version: 2, deleted: true, deletion: {hash: deletionHash}});
    const committed = await store.compareAndSwap(id, row.revision, document, '[]', new Date().toISOString());
    if (!committed) {
      const latest = await store.get(id);
      if (latest && JSON.parse(latest.document).deletion?.hash === deletionHash) return {deleted: true, roomId: id, duplicate: true, acceptedRevision: latest.revision};
      fail(409, 'stale_revision', 'The table changed. Review it again before deleting.');
    }
    return {deleted: true, roomId: id, duplicate: false, acceptedRevision: row.revision + 1};
  }
  ensureEngine(room);
  if (room.manifest) await replayBudget(store, actor);
  const previous = room.receipts.find(r => r.actor === actor.id && r.id === input.commandId);
  if (previous) {
    if (previous.hash !== hash) fail(409, 'command_id_reused', 'The same command ID cannot be used for a different decision.');
    return {duplicate: true, acceptedRevision: previous.revision, room: await view(row, room, actor)};
  }
  if (room.finished && input.type !== 'rematch') {
    const target = await store.get(`g-${input.commandId}`);
    if (target && decode(target).rematchOrigin?.sourceRoomId === id) fail(409, 'command_id_reused', 'The same command ID cannot be used for a different table action.');
  }
  if (input.type === 'rematch') {
    if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can create a rematch.');
    if (!room.manifest || (await replayGame(room.manifest, room.journal)).phase !== 'end') fail(409, 'game_in_progress', 'Finish this game before creating a rematch.');
    const target = await store.get(`g-${input.commandId}`);
    if (target) {
      const existing = decode(target);
      if (existing.hostId !== actor.id || existing.rematchOrigin?.sourceRoomId !== id || existing.rematchOrigin?.commandHash !== hash) fail(409, 'command_id_reused', 'The same command ID cannot be used for a different rematch.');
      // The original room can be archived after a successful response is lost.
      // Its revision must not prevent recovering the already-created lobby.
      return {duplicate: true, room: await view(target, existing, actor)};
    }
    if (input.expectedRevision !== row.revision) fail(409, 'stale_revision', 'The table changed. Refresh it before submitting your decision.');
    // Creation is idempotent in the new row; the finished table is never rewritten.
    return createRoom(store, actor, {commandId: input.commandId, title: room.title,
      name: seat.name, beginner: seat.beginner, settings: room.settings, invites: room.seats.filter(s => s.id !== seat.id).map(s => ({name: s.name, email: s.email, beginner: s.beginner}))}, {sourceRoomId: id, commandHash: hash});
  }
  if (input.expectedRevision !== row.revision) fail(409, 'stale_revision', 'The table changed. Refresh it before submitting your decision.');
  if (room.archived && input.type !== 'restore') fail(409, 'archived', 'This table is archived. Ask its host to restore it before playing.');
  let game: Awaited<ReturnType<typeof replayGame>> | undefined;
  switch (input.type) {
    case 'join':
      if (room.manifest) fail(409, 'already_started', 'This table has already started.');
      if (seat.userId !== null) fail(409, 'already_joined', 'You have already joined this table.');
      seat.userId = actor.id;
      if (input.name !== undefined) seat.name = text(input.name, 'Your name', 40);
      break;
    case 'profile':
      if (room.manifest) fail(409, 'already_started', 'Names and colors are locked after starting.');
      if (seat.userId !== actor.id) fail(409, 'not_joined', 'Join the table before editing your seat.');
      seat.name = text(input.name, 'Your name', 40);
      seat.beginner = beginner(input.beginner, seat.beginner);
      if (input.color !== undefined) {
        if (!SEAT_COLORS.includes(input.color) || room.seats.some(s => s.id !== seat.id && s.color === input.color)) fail(400, 'color_unavailable', 'Choose an unused player color.');
        seat.color = input.color;
      }
      try {createManifest(room.seats, room.settings, id);} catch (error) {fail(400, 'invalid_settings', (error as Error).message);}
      break;
    case 'settings':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can change the rules.');
      if (room.manifest) fail(409, 'already_started', 'Rules are locked after starting.');
      room.settings = settingsFrom(input.settings);
      try {createManifest(room.seats, room.settings, id);} catch (error) {fail(400, 'invalid_settings', (error as Error).message);}
      break;
    case 'invites': {
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can change invitations.');
      if (room.manifest) fail(409, 'already_started', 'Seats are locked after starting.');
      if (!Array.isArray(input.invites) || input.invites.length > 5) fail(400, 'invalid_seats', 'Invite up to five friends.');
      const requested = input.invites.map((raw: unknown) => {
        const item = object(raw);
        return {name: text(item.name, 'Player name', 40), email: normalizedEmail(item.email), beginner: item.beginner};
      });
      if (new Set([seat.email, ...requested.map(p => p.email)]).size !== requested.length + 1) fail(400, 'duplicate_email', 'Each seat needs a different email address.');
      if (room.seats.some(s => s.id !== seat.id && s.userId !== null && !requested.some(p => p.email === s.email))) fail(409, 'occupied_seat', 'A joined player cannot be removed or reassigned.');
      const retained = room.seats.filter(s => s.id === seat.id || requested.some(p => p.email === s.email));
      const colors = new Set(retained.map(s => s.color));
      room.seats = [seat, ...requested.map(p => {
        const existing = retained.find(s => s.email === p.email);
        if (existing) return {...existing, name: existing.userId === null ? p.name : existing.name,
          beginner: existing.userId === null ? beginner(p.beginner, existing.beginner) : existing.beginner};
        const color = SEAT_COLORS.find(c => !colors.has(c))!;
        colors.add(color);
        return {...p, id: `p-${crypto.randomUUID()}`, userId: null, color, beginner: beginner(p.beginner)};
      })];
      try {createManifest(room.seats, room.settings, id);} catch (error) {fail(400, 'invalid_settings', (error as Error).message);}
      break;
    }
    case 'start':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can start this table.');
      if (room.manifest) fail(409, 'already_started', 'This table has already started.');
      if (room.seats.some(s => s.userId === null)) fail(409, 'waiting_for_players', 'All invited players must join before the game starts.');
      await replayBudget(store, actor);
      room.manifest = createManifest(room.seats, room.settings, id);
      game = await replayGame(room.manifest, []);
      break;
    case 'decision': {
      if (!room.manifest || seat.userId !== actor.id) fail(409, 'not_started', 'Join and start the table before making a decision.');
      if (room.paused) fail(409, 'paused', 'The host has paused this table.');
      if (input.promptId !== `${row.revision}:${seat.id}`) fail(409, 'stale_prompt', 'This decision is no longer current.');
      const command = {seatId: seat.id, input: object(input.response) as AcceptedInput['input']};
      try {game = await applyInput(room.manifest, room.journal, command);} catch {
        // Do not return engine exceptions: they can contain internal state or private card names.
        fail(422, 'illegal_decision', 'That decision is not legal. Check the choices and payment, then try again.');
      }
      room.journal.push(command);
      room.finished = game.phase === 'end';
      break;
    }
    case 'pause':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can pause this table.');
      if (typeof input.paused !== 'boolean') fail(400, 'invalid_pause', 'Choose pause or resume.');
      room.paused = input.paused;
      break;
    case 'archive':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can archive this table.');
      room.archived = true;
      break;
    case 'restore':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can restore this table.');
      if (!room.archived) fail(409, 'not_archived', 'This table is already active.');
      room.archived = false;
      break;
    default: fail(400, 'invalid_command', 'Unknown table command.');
  }
  const revision = row.revision + 1;
  if(game)room.progress=gameProgress(game,room.journal.length);
  room.receipts.push({actor: actor.id, id: input.commandId, hash, revision});
  const encoded = encode(room);
  const updatedAt = new Date().toISOString();
  const committed = await store.compareAndSwap(id, row.revision, encoded.document, encoded.audience, updatedAt);
  if (!committed) {
    // A concurrent retry may have won the exact same command. Acknowledge it once.
    const latest = (await store.get(id))!;
    const latestRoom = decode(latest);
    const receipt = latestRoom.receipts.find(r => r.actor === actor.id && r.id === input.commandId);
    if (receipt && receipt.hash === hash) return {duplicate: true, acceptedRevision: receipt.revision, room: await view(latest, latestRoom, actor)};
    fail(409, 'stale_revision', 'Another decision was saved first. Refresh the table before trying again.');
  }
  return {duplicate: false, acceptedRevision: revision, room: await view({id, revision, document: encoded.document, updated_at: updatedAt}, room, actor, game)};
}
