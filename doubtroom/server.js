const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { WebSocketServer, WebSocket } = require('ws');
const db = require('./db');

const PORT = process.env.PORT || 4000;
const ROOMS = ['General', 'DSA', 'Web Dev', 'DBMS', 'Python', 'Java'];
const TYPES = ['text', 'doubt', 'code'];
const LANGS = ['javascript', 'python', 'java', 'c', 'cpp', 'php', 'sql', 'html', 'css', 'other'];
const PAGE = 50;

// ---------- Static file server ----------
const FILES = {
  '/': ['index.html', 'text/html'],
  '/style.css': ['style.css', 'text/css'],
  '/app.js': ['app.js', 'text/javascript'],
  '/highlight.js': ['highlight.js', 'text/javascript'],
};

const server = http.createServer((req, res) => {
  const file = FILES[req.url.split('?')[0]];
  if (!file) { res.writeHead(404); return res.end('Not found'); }
  fs.readFile(path.join(__dirname, 'public', file[0]), (err, data) => {
    if (err) { res.writeHead(500); return res.end('Server error'); }
    res.writeHead(200, {
      'Content-Type': `${file[1]}; charset=utf-8`,
      'X-Content-Type-Options': 'nosniff',
    });
    res.end(data);
  });
});

// ---------- WebSocket server ----------
const wss = new WebSocketServer({
  server,
  maxPayload: 64 * 1024,
  // Only accept browser connections coming from this site
  verifyClient: ({ origin, req }) => {
    if (!origin) return true;
    try { return new URL(origin).host === req.headers.host; } catch { return false; }
  },
});

const send = (ws, data) => ws.readyState === WebSocket.OPEN && ws.send(JSON.stringify(data));
const inRoom = (room) => [...wss.clients].filter((c) => c.user?.room === room);
const broadcast = (room, data, except) =>
  inRoom(room).forEach((c) => c !== except && send(c, data));

// Replace the secret owner hash with a simple "mine" flag
const view = ({ owner, ...m }, ws) => ({ ...m, mine: owner === ws.user.owner });
const publish = (type, row) =>
  inRoom(row.room).forEach((c) => send(c, { type, message: view(row, c) }));

function presence(room) {
  const users = [...new Set(inRoom(room).map((c) => c.user.name))].sort();
  broadcast(room, { type: 'presence', users });
}

function sendHistory(ws, before) {
  const rows = db.history(ws.user.room, before, PAGE);
  send(ws, {
    type: before ? 'older' : 'history',
    messages: rows.map((m) => view(m, ws)),
    more: rows.length === PAGE,
  });
}

// At most 8 actions every 5 seconds per connection
function tooFast(ws) {
  const now = Date.now();
  ws.hits = (ws.hits || []).filter((t) => now - t < 5000);
  ws.hits.push(now);
  return ws.hits.length > 8;
}

const handlers = {
  join(ws, d) {
    const name = String(d.name || '').replace(/\s+/g, ' ').trim().slice(0, 24);
    const token = String(d.token || '');
    if (!name || token.length < 16) return send(ws, { type: 'error', text: 'Enter a name to join.' });
    const room = ROOMS.includes(d.room) ? d.room : ROOMS[0];
    const previous = ws.user?.room;
    const owner = crypto.createHash('sha256').update(token).digest('hex');
    ws.user = { name, room, owner };
    if (previous && previous !== room) presence(previous);
    send(ws, { type: 'joined', name, room, rooms: ROOMS });
    sendHistory(ws);
    presence(room);
  },

  message(ws, d) {
    const type = TYPES.includes(d.kind) ? d.kind : 'text';
    const raw = String(d.body || '');
    const body = type === 'code' ? raw.replace(/\s+$/, '') : raw.trim();
    if (!body) return;
    if (body.length > 8000) return send(ws, { type: 'error', text: 'Message is over 8000 characters.' });
    if (tooFast(ws)) return send(ws, { type: 'error', text: 'Slow down a little and try again.' });
    const parent = Number.isSafeInteger(d.replyTo) ? db.get(d.replyTo) : null;
    publish('message', db.add({
      room: ws.user.room,
      name: ws.user.name,
      owner: ws.user.owner,
      type,
      lang: type === 'code' ? (LANGS.includes(d.lang) ? d.lang : 'other') : null,
      body,
      replyTo: parent && parent.room === ws.user.room ? parent.id : null,
    }));
  },

  solve(ws, d) {
    if (!Number.isSafeInteger(d.id) || tooFast(ws)) return;
    if (db.toggleSolved(d.id, ws.user.room, ws.user.owner)) publish('update', db.get(d.id));
  },

  typing(ws) {
    broadcast(ws.user.room, { type: 'typing', name: ws.user.name }, ws);
  },

  older(ws, d) {
    if (Number.isSafeInteger(d.before)) sendHistory(ws, d.before);
  },
};

wss.on('connection', (ws) => {
  ws.alive = true;
  ws.on('pong', () => { ws.alive = true; });
  ws.on('error', () => {});
  ws.on('message', (raw) => {
    let data;
    try { data = JSON.parse(raw); } catch { return; }
    if (!data || !Object.hasOwn(handlers, data.type)) return;
    if (data.type !== 'join' && !ws.user) return;
    try { handlers[data.type](ws, data); }
    catch (e) { console.error(e); send(ws, { type: 'error', text: 'Something went wrong.' }); }
  });
  ws.on('close', () => ws.user && presence(ws.user.room));
});

// Heartbeat: drop dead connections so presence stays accurate
setInterval(() => {
  wss.clients.forEach((ws) => {
    if (!ws.alive) return ws.terminate();
    ws.alive = false;
    ws.ping();
  });
}, 30000);

server.listen(PORT, () => console.log(`DoubtRoom running at http://localhost:${PORT}`));
