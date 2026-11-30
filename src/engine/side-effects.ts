/** Worker boundary: application persistence owns every accepted input. */
const loader = {
  saveGame() {},
  completeGame() {},
  mark() {},
};
const database = {saveGameResults() {}};
export class GameLoader { static getInstance() { return loader; } }
export class Database { static getInstance() { return database; } }
