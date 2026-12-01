export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{results: T[]}>;
  run(): Promise<unknown>;
}
export interface DatabaseBinding {prepare(sql: string): Statement}
export type StoredRoom = {id: string; revision: number; document: string; updated_at: string};
export type StoredRoomSummary = Omit<StoredRoom,'document'> & {metadata:string};
export const REPLAY_REQUESTS_PER_MINUTE = 60;

/** A revision and its whole recovery record are committed in one SQL statement. */
export class RoomStore {
  constructor(private db: DatabaseBinding) {}

  async consumeReplayBudget(actorId: string, now = Date.now()) {
    const windowStart = Math.floor(now / 60_000) * 60_000;
    // One atomic statement handles concurrent Workers. A rejected request does
    // not extend the window or increment the counter beyond its limit.
    const accepted = await this.db.prepare(`INSERT INTO replay_budgets (actor_id, window_start, request_count)
      VALUES (?, ?, 1) ON CONFLICT (actor_id) DO UPDATE SET
        window_start = MAX(replay_budgets.window_start, excluded.window_start),
        request_count = CASE WHEN replay_budgets.window_start < excluded.window_start THEN 1 ELSE replay_budgets.request_count + 1 END
      WHERE replay_budgets.window_start < excluded.window_start OR replay_budgets.request_count < ?
      RETURNING request_count`).bind(actorId, windowStart, REPLAY_REQUESTS_PER_MINUTE).first<{request_count: number}>();
    return accepted ? 0 : Math.max(1, Math.ceil((windowStart + 60_000 - now) / 1000));
  }

  get(id: string) {
    return this.db.prepare('SELECT id, revision, document, updated_at FROM rooms WHERE id = ?').bind(id).first<StoredRoom>();
  }

  async list(userId: string, email: string, archived = false) {
    // Bound the returned data to list metadata. Journals, offers, receipts and RNG
    // state never leave D1 on this path, even for a long saved game.
    const result = await this.db.prepare(`SELECT id, revision, updated_at, json_object(
        'version', json_extract(document, '$.version'),
        'title', json_extract(document, '$.title'),
        'hostId', json_extract(document, '$.hostId'),
        'seats', json_extract(document, '$.seats'),
        'archived', json_extract(document, '$.archived'),
        'paused', json_extract(document, '$.paused'),
        'finished', json_extract(document, '$.finished'),
        'started', json_extract(document, '$.manifest') IS NOT NULL,
        'engineVersion', json_extract(document, '$.manifest.engineVersion'),
        'adapterVersion', json_extract(document, '$.manifest.adapterVersion'),
        'decisionCount', json_array_length(document, '$.journal'),
        'progress', json_extract(document, '$.progress')
      ) AS metadata FROM rooms
      WHERE EXISTS (SELECT 1 FROM json_each(rooms.audience) WHERE value = ? OR value = ?)
      AND COALESCE(json_extract(document, '$.deleted'), 0) = 0
      AND COALESCE(json_extract(document, '$.archived'), 0) = ?
      ORDER BY updated_at DESC LIMIT 100`).bind(`user:${userId}`, `email:${email}`, archived ? 1 : 0).all<StoredRoomSummary>();
    return result.results;
  }

  async create(id: string, document: string, audience: string, updatedAt: string) {
    return this.db.prepare(`INSERT INTO rooms (id, revision, document, audience, updated_at)
      VALUES (?, 0, ?, ?, ?) ON CONFLICT (id) DO NOTHING RETURNING revision`)
      .bind(id, document, audience, updatedAt).first<{revision: number}>();
  }

  async compareAndSwap(id: string, expectedRevision: number, document: string, audience: string, updatedAt: string) {
    return this.db.prepare(`UPDATE rooms SET revision = revision + 1, document = ?, audience = ?, updated_at = ?
      WHERE id = ? AND revision = ? RETURNING revision`)
      .bind(document, audience, updatedAt, id, expectedRevision).first<{revision: number}>();
  }
}
