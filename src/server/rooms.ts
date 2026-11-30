import {applyInput, createManifest, ENGINE_VERSION, projectGame, replayGame, SEAT_COLORS, type AcceptedInput, type Manifest, type Settings} from '../engine/index';
import {RoomStore, type StoredRoom} from './store';

export type Actor = {id: string; email: string};
type RoomSeat = {id: string; name: string; email: string; userId: string | null; color: typeof SEAT_COLORS[number]; beginner: boolean};
type Receipt = {actor: string; id: string; hash: string; revision: number};
type Room = {
  version: 1;
  title: string;
  hostId: string;
  createdAt: string;
  creationHash: string;
  settings: Settings;
  seats: RoomSeat[];
  manifest: Manifest | null;
  journal: AcceptedInput[];
  receipts: Receipt[];
  paused: boolean;
  archived: boolean;
};

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {super(message);}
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
  const room = JSON.parse(row.document) as Room;
  if (room.version !== 1) fail(503, 'version_unavailable', 'This table needs a newer server version.');
  return room;
}
function member(room: Room, actor: Actor) {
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
function summary(row: StoredRoom, room: Room, actor: Actor) {
  const seat = member(room, actor);
  return {
    id: row.id, title: room.title, revision: row.revision, updatedAt: row.updated_at,
    isHost: room.hostId === actor.id, joined: seat.userId === actor.id,
    status: room.archived ? 'archived' : room.paused ? 'paused' : room.manifest ? 'playing' : 'lobby',
    playerCount: room.seats.length, joinedCount: room.seats.filter(s => s.userId !== null).length,
  };
}
async function view(row: StoredRoom, room: Room, actor: Actor, game?: Awaited<ReturnType<typeof replayGame>>) {
  const seat = member(room, actor);
  return {
    ...summary(row, room, actor), settings: room.settings, engineVersion: ENGINE_VERSION,
    seats: room.seats.map(s => ({id: s.id, name: s.name, color: s.color, joined: s.userId !== null, yours: s.userId === actor.id, email: room.hostId === actor.id ? s.email : undefined})),
    table: room.manifest && seat.userId === actor.id ? projectGame(game ?? await replayGame(room.manifest, room.journal), seat.id, row.revision) : null,
  };
}

export async function listRooms(store: RoomStore, actor: Actor) {
  const rows = await store.list(actor.id, actor.email);
  return rows.map(row => summary(row, decode(row), actor));
}

export async function readRoom(store: RoomStore, actor: Actor, id: string, knownRevision?: string | null) {
  const row = await store.get(id);
  if (!row) fail(404, 'not_found', 'Table not found.');
  const room = decode(row);
  member(room, actor);
  if (knownRevision === String(row.revision)) return null;
  return view(row, room, actor);
}

export async function createRoom(store: RoomStore, actor: Actor, raw: unknown) {
  const input = object(raw);
  if (typeof input.commandId !== 'string' || !commandIdPattern.test(input.commandId)) fail(400, 'invalid_command_id', 'A unique command ID is required.');
  const settings = settingsFrom(input.settings ?? {});
  if (!Array.isArray(input.invites) || input.invites.length > 5) fail(400, 'invalid_seats', 'Invite up to five friends, for six people total.');
  const host = {name: text(input.name, 'Your name', 40), email: actor.email};
  const invites = input.invites.map((item: unknown) => {
    const invite = object(item);
    return {name: text(invite.name, 'Player name', 40), email: normalizedEmail(invite.email)};
  });
  const people = [host, ...invites];
  if (new Set(people.map(p => p.email)).size !== people.length) fail(400, 'duplicate_email', 'Each seat needs a different email address.');
  const seats: RoomSeat[] = people.map((person, index) => ({...person, id: `p-${crypto.randomUUID()}`, color: SEAT_COLORS[index], beginner: false, userId: index === 0 ? actor.id : null}));
  const id = `g-${input.commandId}`;
  // Validate deck capacity and solo constraints before accepting the lobby.
  try {createManifest(seats, settings, id);} catch (error) {fail(400, 'invalid_settings', (error as Error).message);}
  const room: Room = {
    version: 1, title: text(input.title, 'Table name'), hostId: actor.id,
    createdAt: new Date().toISOString(), creationHash: await fingerprint(input), settings,
    seats, manifest: null, journal: [], receipts: [], paused: false, archived: false,
  };
  const encoded = encode(room);
  const inserted = await store.create(id, encoded.document, encoded.audience, room.createdAt);
  if (!inserted) {
    const row = (await store.get(id))!;
    const existing = decode(row);
    if (existing.hostId !== actor.id || existing.creationHash !== room.creationHash) fail(409, 'command_id_reused', 'This command ID was already used.');
    return {duplicate: true, room: await view(row, existing, actor)};
  }
  return {duplicate: false, room: await view({id, revision: 0, document: encoded.document, updated_at: room.createdAt}, room, actor)};
}

export async function commandRoom(store: RoomStore, actor: Actor, id: string, raw: unknown) {
  const input = object(raw);
  if (typeof input.commandId !== 'string' || !commandIdPattern.test(input.commandId) || !Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) fail(400, 'invalid_command', 'A unique command ID and table revision are required.');
  const row = await store.get(id);
  if (!row) fail(404, 'not_found', 'Table not found.');
  const room = decode(row);
  const seat = member(room, actor);
  const hash = await fingerprint(input);
  const previous = room.receipts.find(r => r.actor === actor.id && r.id === input.commandId);
  if (previous) {
    if (previous.hash !== hash) fail(409, 'command_id_reused', 'The same command ID cannot be used for a different decision.');
    return {duplicate: true, acceptedRevision: previous.revision, room: await view(row, room, actor)};
  }
  if (input.expectedRevision !== row.revision) fail(409, 'stale_revision', 'The table changed. Refresh it before submitting your decision.');
  if (room.archived) fail(409, 'archived', 'This table is archived.');
  let game: Awaited<ReturnType<typeof replayGame>> | undefined;
  switch (input.type) {
    case 'join':
      if (room.manifest) fail(409, 'already_started', 'This table has already started.');
      if (seat.userId !== null) fail(409, 'already_joined', 'You have already joined this table.');
      seat.userId = actor.id;
      break;
    case 'start':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can start this table.');
      if (room.manifest) fail(409, 'already_started', 'This table has already started.');
      if (room.seats.some(s => s.userId === null)) fail(409, 'waiting_for_players', 'All invited players must join before the game starts.');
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
      break;
    }
    case 'pause':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can pause this table.');
      if (typeof input.paused !== 'boolean') fail(400, 'invalid_pause', 'Choose pause or resume.');
      room.paused = input.paused;
      break;
    case 'archive':
      if (room.hostId !== actor.id) fail(403, 'host_only', 'Only the host can archive this table.');
      if (room.manifest && (await replayGame(room.manifest, room.journal)).phase !== 'end') fail(409, 'game_in_progress', 'Finish the game before archiving it.');
      room.archived = true;
      break;
    default: fail(400, 'invalid_command', 'Unknown table command.');
  }
  const revision = row.revision + 1;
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
