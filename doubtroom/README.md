# DoubtRoom
Real-time doubt-solving and code-sharing chatroom (Node.js, WebSockets, SQLite, HTML/CSS/JS).

## Features
- Subject rooms, live online list, typing indicator
- Code snippets with syntax highlighting and copy button
- Teams-style ``` code blocks and `inline code` with live preview
- Doubts that the asker can mark solved, replies, "unsolved only" filter
- Chat history saved in SQLite, with "load older"
- Auto reconnect, rate limiting, XSS-safe rendering

## Run locally
Requires Node.js 22.13 or newer.

    npm install
    npm start

Open http://localhost:3000 in two browser windows.

## Let others use it
**Same Wi-Fi:** find your IPv4 address (`ipconfig` on Windows, `ifconfig` / `ip a` on Mac/Linux)
and share `http://YOUR-IP:3000`. Allow Node.js through the firewall if asked.

**Public link (Render):**
1. Push this folder to a GitHub repository.
2. On render.com choose New > Web Service and connect the repository.
3. Runtime: Node. Build command: `npm install`. Start command: `npm start`.
4. Create it and share the `https://...onrender.com` link.

On free hosting the disk is temporary, so history is erased on restarts, redeploys and after 15 idle minutes (the site then takes about a minute to wake).
To keep it, use a paid persistent disk and set `DB_FILE` to a path on that disk, or run on your own computer.

## Limitations
No passwords: anyone with the link can join under any name.

## Structure
    server.js            HTTP + WebSocket server
    db.js                database queries
    public/index.html    page layout
    public/style.css     styling
    public/app.js        browser logic
    public/highlight.js  syntax highlighter
