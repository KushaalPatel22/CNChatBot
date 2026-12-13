// All database code lives here. Uses the SQLite engine built into Node.js.
const { DatabaseSync } = require('node:sqlite');
const path = require('node:path');

const db = new DatabaseSync(process.env.DB_FILE || path.join(__dirname, 'chat.db'));

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id       INTEGER PRIMARY KEY AUTOINCREMENT,
    room     TEXT    NOT NULL,
    name     TEXT    NOT NULL,
    owner    TEXT    NOT NULL,            -- hashed browser token, never sent to clients
    type     TEXT    NOT NULL,            -- text | doubt | code
    lang     TEXT,
    body     TEXT    NOT NULL,
    reply_to INTEGER,
    solved   INTEGER NOT NULL DEFAULT 0,
    created  INTEGER NOT NULL
  );
  CREATE INDEX IF NOT EXISTS idx_room ON messages(room, id);
`);

const SELECT = `
  SELECT m.id, m.room, m.name, m.owner, m.type, m.lang, m.body, m.solved, m.created,
         m.reply_to AS replyTo, p.name AS replyName, substr(p.body, 1, 80) AS replyText
  FROM messages m LEFT JOIN messages p ON p.id = m.reply_to`;

const insert = db.prepare(`INSERT INTO messages
  (room, name, owner, type, lang, body, reply_to, created) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`);
const byId = db.prepare(`${SELECT} WHERE m.id = ?`);
const page = db.prepare(`${SELECT} WHERE m.room = ? AND m.id < ? ORDER BY m.id DESC LIMIT ?`);
const toggle = db.prepare(`UPDATE messages SET solved = 1 - solved
  WHERE id = ? AND room = ? AND owner = ? AND type = 'doubt'`);

module.exports = {
  add(m) {
    const r = insert.run(m.room, m.name, m.owner, m.type, m.lang, m.body, m.replyTo, Date.now());
    return byId.get(Number(r.lastInsertRowid));
  },
  get: (id) => byId.get(id),
  history(room, before = Number.MAX_SAFE_INTEGER, limit = 50) {
    return page.all(room, before, limit).reverse();
  },
  toggleSolved: (id, room, owner) => toggle.run(id, room, owner).changes > 0,
};
