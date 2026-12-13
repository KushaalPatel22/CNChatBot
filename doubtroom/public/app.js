const $ = (id) => document.getElementById(id);

// Browser storage can be blocked, so wrap it
const store = {
  get: (k) => { try { return localStorage.getItem(k); } catch { return null; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch {} },
};

// Secret per-browser token: lets you mark your own doubts as solved
let token = store.get('token');
if (!token) {
  token = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16)).join('-');
  store.set('token', token);
}

let ws, me, room, replyTo = null, oldestId = null, lastTyping = 0, typingTimer;
$('nameInput').value = store.get('name') || '';

function send(data) {
  if (ws?.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(data));
  return true;
}

function connect() {
  const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
  ws = new WebSocket(`${protocol}://${location.host}`);
  ws.onopen = () => { setStatus(true); send({ type: 'join', name: me, room, token }); };
  ws.onmessage = (e) => { const d = JSON.parse(e.data); on[d.type]?.(d); };
  ws.onclose = () => { setStatus(false); setTimeout(connect, 2000); };
}

function setStatus(ok) {
  $('status').textContent = ok ? 'Connected' : 'Reconnecting…';
  $('status').className = ok ? 'online' : 'offline';
}

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function button(label, action) {
  const b = el('button', 'small', label);
  b.type = 'button';
  b.onclick = action;
  return b;
}

function codeBlock(source, lang) {
  const box = el('div', 'block');
  const bar = el('div', 'codebar');
  const copy = button('Copy', () => navigator.clipboard?.writeText(source)
    .then(() => { copy.textContent = 'Copied'; setTimeout(() => (copy.textContent = 'Copy'), 1500); }));
  bar.append(el('span', '', lang), copy);
  const pre = el('pre');
  const code = el('code');
  code.append(highlight(source, lang));
  pre.append(code);
  box.append(bar, pre);
  return box;
}

const ALIASES = { js: 'javascript', py: 'python', 'c++': 'cpp' };

// Text with ```fenced blocks``` and `inline code`, as in Teams
function formatText(body) {
  const out = document.createDocumentFragment();
  const addText = (text) => {
    text = text.replace(/^\n+|\n+$/g, '');
    if (!text) return;
    const p = el('p');
    // split with a capture group puts the inline code at odd positions
    text.split(/`([^`\n]+)`/).forEach((part, i) => p.append(i % 2 ? el('code', 'inline', part) : part));
    out.append(p);
  };
  const fence = /```(?:([\w+]*)[ \t]*\n)?([\s\S]*?)```/g;
  let last = 0;
  for (const m of body.matchAll(fence)) {
    addText(body.slice(last, m.index));
    const lang = (m[1] || $('lang').value).toLowerCase();
    out.append(codeBlock(m[2].replace(/\n$/, ''), ALIASES[lang] || lang));
    last = m.index + m[0].length;
  }
  addText(body.slice(last));
  return out;
}

// True when the cursor is between an opening ``` and its closing ```
const inFence = () => $('input').value.slice(0, $('input').selectionStart).split('```').length % 2 === 0;

function updateComposer() {
  const text = $('input').value;
  const isCode = $('kind').value === 'code';
  const show = !isCode && /```[\s\S]*?```|`[^`\n]+`/.test(text);
  $('preview').hidden = !show;
  $('preview').replaceChildren(...(show ? [formatText(text)] : []));
  $('lang').hidden = !isCode && !text.includes('```');
  $('codeBtn').hidden = isCode;
}

function insertCodeBlock() {
  const box = $('input');
  const { selectionStart: start, selectionEnd: end, value } = box;
  const selected = value.slice(start, end);
  const before = start && value[start - 1] !== '\n' ? '\n' : '';
  const open = `${before}\`\`\`${$('lang').value}\n`;
  box.setRangeText(`${open}${selected}\n\`\`\`\n`, start, end, 'end');
  const cursor = start + open.length + selected.length;
  box.setSelectionRange(cursor, cursor);
  box.rows = 7;
  box.focus();
  updateComposer();
}

function render(m) {
  const card = el('article', `msg ${m.type}${m.mine ? ' mine' : ''}${m.solved ? ' solved' : ''}`);
  card.id = `m${m.id}`;

  const head = el('div', 'meta');
  const time = new Date(m.created).toLocaleString([], { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  head.append(el('b', '', m.name), el('time', '', time));
  if (m.type === 'doubt') head.append(el('span', 'badge', m.solved ? 'Solved' : 'Open doubt'));
  card.append(head);

  if (m.replyTo) {
    const quote = button(`↪ ${m.replyName}: ${m.replyText}`, () =>
      $(`m${m.replyTo}`)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    quote.className = 'quote';
    card.append(quote);
  }

  if (m.type === 'code') card.append(codeBlock(m.body, m.lang));
  else card.append(formatText(m.body));

  const actions = el('div', 'actions');
  actions.append(button('Reply', () => setReply(m)));
  if (m.type === 'doubt' && m.mine) {
    actions.append(button(m.solved ? 'Reopen' : 'Mark solved', () => send({ type: 'solve', id: m.id })));
  }
  card.append(actions);
  return card;
}

function setReply(m) {
  replyTo = m?.id ?? null;
  $('replyBar').hidden = !m;
  if (m) {
    $('replyLabel').textContent = `Replying to ${m.name}: ${m.body.slice(0, 60)}`;
    $('input').focus();
  }
}

const scrollDown = () => { $('messages').scrollTop = $('messages').scrollHeight; };

const on = {
  joined(d) {
    me = d.name;
    room = d.room;
    $('joinForm').hidden = true;
    $('app').hidden = false;
    $('roomTitle').textContent = `# ${room}`;
    $('rooms').replaceChildren(...d.rooms.map((r) => {
      const b = button(r, () => {
        if (r === room) return;
        setReply(null);
        send({ type: 'join', name: me, room: r, token });
      });
      b.className = r === room ? 'room active' : 'room';
      return b;
    }));
  },
  history(d) {
    $('list').replaceChildren(...d.messages.map(render));
    if (!d.messages.length) $('list').append(el('p', 'empty', 'No messages yet. Ask the first doubt.'));
    oldestId = d.messages[0]?.id;
    $('older').hidden = !d.more;
    scrollDown();
  },
  older(d) {
    const box = $('messages');
    const height = box.scrollHeight;
    $('list').prepend(...d.messages.map(render));
    oldestId = d.messages[0]?.id ?? oldestId;
    $('older').hidden = !d.more;
    box.scrollTop += box.scrollHeight - height;
  },
  message({ message }) {
    const box = $('messages');
    const nearBottom = box.scrollHeight - box.scrollTop - box.clientHeight < 120;
    $('list').querySelector('.empty')?.remove();
    $('list').append(render(message));
    if (nearBottom || message.mine) scrollDown();
  },
  update({ message }) { $(`m${message.id}`)?.replaceWith(render(message)); },
  presence({ users }) {
    $('count').textContent = users.length;
    $('users').replaceChildren(...users.map((u) => el('li', '', u === me ? `${u} (you)` : u)));
  },
  typing({ name }) {
    $('typing').textContent = `${name} is typing…`;
    clearTimeout(typingTimer);
    typingTimer = setTimeout(() => ($('typing').textContent = ''), 2000);
  },
  error({ text }) { alert(text); },
};

$('joinForm').onsubmit = (e) => {
  e.preventDefault();
  me = $('nameInput').value.trim();
  if (!me) return;
  room = $('roomInput').value;
  store.set('name', me);
  connect();
  e.submitter.disabled = true;
};

$('composer').onsubmit = (e) => {
  e.preventDefault();
  let body = $('input').value;
  if (!body.trim()) return;
  if ($('kind').value !== 'code') {
    body = body.replace(/```(?:([\w+]*)[ \t]*\n)?([\s\S]*?)```/g,
      (all, lang, code) => (lang ? all : `\`\`\`${$('lang').value}\n${code}\`\`\``));
  }
  const sent = send({ type: 'message', kind: $('kind').value, lang: $('lang').value, body, replyTo });
  if (sent) { $('input').value = ''; $('input').rows = code() ? 7 : 2; setReply(null); updateComposer(); }
};

const code = () => $('kind').value === 'code';

$('kind').onchange = () => {
  const code = $('kind').value === 'code';
  updateComposer();
  $('input').rows = code ? 7 : 2;
  $('input').classList.toggle('mono', code);
  $('input').placeholder = code ? 'Paste your code' : 'Type a message';
  $('hint').textContent = code ? 'Ctrl+Enter to send, Tab to indent' : 'Enter to send, Shift+Enter for new line';
};

$('input').onkeydown = (e) => {
  const writingCode = code() || inFence();
  if (e.ctrlKey && e.shiftKey && e.code === 'KeyC' && !code()) {
    e.preventDefault();
    insertCodeBlock();
  } else if (e.key === 'Tab' && writingCode && !e.shiftKey) {
    e.preventDefault();
    $('input').setRangeText('  ', $('input').selectionStart, $('input').selectionEnd, 'end');
    updateComposer();
  } else if (e.key === 'Enter' && !e.isComposing) {
    if (e.ctrlKey || e.metaKey || (!writingCode && !e.shiftKey)) {
      e.preventDefault();
      $('composer').requestSubmit();
    } else if (writingCode) {
      // New line that keeps the current indentation
      e.preventDefault();
      const box = $('input');
      const line = box.value.slice(0, box.selectionStart).split('\n').pop();
      box.setRangeText('\n' + line.match(/^[ \t]*/)[0], box.selectionStart, box.selectionEnd, 'end');
      box.rows = 7;
      updateComposer();
    }
  }
};

$('input').oninput = () => {
  updateComposer();
  if (Date.now() - lastTyping > 1500) { send({ type: 'typing' }); lastTyping = Date.now(); }
};

$('codeBtn').onclick = insertCodeBlock;
// Changing the language relabels the block you are writing
$('lang').onchange = () => {
  const box = $('input');
  if (!code()) {
    const cursor = box.selectionStart;
    const parts = box.value.split('```');
    // Odd positions are the insides of blocks; pick the one at the cursor, else the last
    let pos = 0, target = -1;
    parts.forEach((part, i) => {
      if (i % 2 && (pos <= cursor || target < 0)) target = i;
      pos += part.length + 3;
    });
    if (target > 0 && /^[\w+]*[ \t]*\n/.test(parts[target])) {
      parts[target] = parts[target].replace(/^[\w+]*/, $('lang').value);
      const shift = parts.join('```').length - box.value.length;
      box.value = parts.join('```');
      box.setSelectionRange(cursor + shift, cursor + shift);
    }
    box.focus();
  }
  updateComposer();
};
$('cancelReply').onclick = () => setReply(null);
$('older').onclick = () => send({ type: 'older', before: oldestId });
$('openOnly').onchange = (e) => $('list').classList.toggle('open-only', e.target.checked);
