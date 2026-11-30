import {integer, sqliteTable, text} from 'drizzle-orm/sqlite-core';

// Keep column names and defaults compatible with the existing D1 room store.
export const rooms = sqliteTable('rooms', {
  id: text('id').primaryKey().notNull(),
  revision: integer('revision').notNull().default(0),
  document: text('document').notNull(),
  audience: text('audience').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const replayBudgets = sqliteTable('replay_budgets', {
  actorId: text('actor_id').primaryKey().notNull(),
  windowStart: integer('window_start').notNull(),
  requestCount: integer('request_count').notNull(),
});
