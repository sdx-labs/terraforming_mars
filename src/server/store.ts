export interface Statement {
  bind(...values: unknown[]): Statement;
  first<T>(): Promise<T | null>;
  all<T>(): Promise<{results: T[]}>;
  run(): Promise<unknown>;
}
export interface DatabaseBinding {prepare(sql: string): Statement}
export type StoredRoom = {id: string; revision: number; document: string; updated_at: string};

/** A revision and its whole recovery record are committed in one SQL statement. */
export class RoomStore {
  constructor(private db: DatabaseBinding) {}

  get(id: string) {
    return this.db.prepare('SELECT id, revision, document, updated_at FROM rooms WHERE id = ?').bind(id).first<StoredRoom>();
  }

  async list(userId: string, email: string) {
    const result = await this.db.prepare(`SELECT id, revision, document, updated_at FROM rooms
      WHERE EXISTS (SELECT 1 FROM json_each(rooms.audience) WHERE value = ? OR value = ?)
      ORDER BY updated_at DESC LIMIT 100`).bind(`user:${userId}`, `email:${email}`).all<StoredRoom>();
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
