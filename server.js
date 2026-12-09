const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const WebSocket = require('ws');

const PORT = Number(process.env.PORT) || 10000;
const ROOT = __dirname;
const rooms = new Map();
const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.wasm': 'application/wasm',
  '.glb': 'model/gltf-binary',
};

function send(res, status, body, contentType = 'text/plain; charset=utf-8') {
  res.writeHead(status, { 'Content-Type': contentType, 'Cache-Control': 'no-cache' });
  res.end(body);
}

function safePath(urlPath) {
  const decoded = decodeURIComponent(urlPath.split('?')[0]);
  const requested = decoded === '/' ? '/index.html' : decoded;
  const filePath = path.resolve(ROOT, `.${requested}`);
  return filePath.startsWith(ROOT + path.sep) ? filePath : null;
}

const server = http.createServer((req, res) => {
  if (req.url === '/healthz') return send(res, 200, JSON.stringify({ status: 'ok', rooms: rooms.size }), 'application/json; charset=utf-8');
  let filePath;
  try { filePath = safePath(req.url || '/'); } catch { return send(res, 400, 'Bad request'); }
  if (!filePath) return send(res, 403, 'Forbidden');
  fs.stat(filePath, (statError, stats) => {
    if (!statError && stats.isFile()) return serveFile(filePath, res);
    return serveFile(path.join(ROOT, 'index.html'), res);
  });
});

function serveFile(filePath, res) {
  fs.readFile(filePath, (error, data) => {
    if (error) return send(res, 404, 'Not found');
    const extension = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME_TYPES[extension] || 'application/octet-stream', 'Cache-Control': extension === '.html' ? 'no-cache' : 'public, max-age=3600' });
    res.end(data);
  });
}

function makeCode() {
  let code;
  do {
    code = 'CV-' + Array.from({ length: 4 }, () => alphabet[crypto.randomInt(alphabet.length)]).join('');
  } while (rooms.has(code));
  return code;
}

function message(ws, type, payload = {}) {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ type, ...payload }));
}

function roomInfo(room) {
  return { code: room.code, players: room.clients.map((client, slot) => ({ id: client.id, slot, character: client.character || 'escalador' })) };
}

function broadcast(room, type, payload = {}) {
  room.clients.forEach(client => message(client, type, payload));
}

function leaveRoom(ws) {
  const room = ws.room;
  if (!room) return;
  room.clients = room.clients.filter(client => client !== ws);
  ws.room = null;
  if (room.clients.length) broadcast(room, 'room_update', roomInfo(room));
  if (!room.clients.length) rooms.delete(room.code);
}

const wss = new WebSocket.Server({ server });
wss.on('connection', ws => {
  ws.id = crypto.randomUUID();
  ws.room = null;
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', raw => {
    let data;
    try { data = JSON.parse(raw.toString()); } catch { return message(ws, 'error', { code: 'invalid_message', message: 'Mensaje no válido.' }); }
    const type = String(data.type || '');

    if (type === 'create') {
      leaveRoom(ws);
      const requested = typeof data.code === 'string' ? data.code.toUpperCase().trim() : '';
      const code = /^CV-[A-Z2-9]{4}$/.test(requested) && !rooms.has(requested) ? requested : makeCode();
      const room = { code, clients: [ws], createdAt: Date.now() };
      ws.room = room;
      ws.character = data.character || 'escalador';
      rooms.set(code, room);
      message(ws, 'room_created', { ...roomInfo(room), slot: 0, role: 'host' });
      return;
    }

    if (type === 'join') {
      leaveRoom(ws);
      const code = typeof data.code === 'string' ? data.code.toUpperCase().trim() : '';
      const room = rooms.get(code);
      if (!room) return message(ws, 'error', { code: 'room_not_found', message: `No existe la sala ${code || 'indicada'}.` });
      if (room.clients.length >= 2) return message(ws, 'error', { code: 'room_full', message: 'La sala ya tiene dos jugadores.' });
      ws.room = room;
      ws.character = data.character || 'escalador';
      room.clients.push(ws);
      message(ws, 'room_joined', { ...roomInfo(room), slot: 1, role: 'guest' });
      broadcast(room, 'room_update', roomInfo(room));
      return;
    }

    if (!ws.room) return message(ws, 'error', { code: 'not_in_room', message: 'Primero crea o únete a una sala.' });
    if (type === 'character') {
      ws.character = data.character || 'escalador';
      return broadcast(ws.room, 'room_update', roomInfo(ws.room));
    }
    if (type === 'start') return broadcast(ws.room, 'start', { players: roomInfo(ws.room).players });
    if (type === 'input' || type === 'state' || type === 'reset') {
      return ws.room.clients.filter(client => client !== ws).forEach(client => message(client, type, { ...data, from: ws.id }));
    }
  });

  ws.on('close', () => leaveRoom(ws));
  ws.on('error', () => leaveRoom(ws));
});

const heartbeat = setInterval(() => {
  wss.clients.forEach(ws => {
    if (!ws.isAlive) return ws.terminate();
    ws.isAlive = false;
    ws.ping();
  });
}, 30000);

server.on('close', () => clearInterval(heartbeat));
server.listen(PORT, '0.0.0.0', () => console.log(`Cadena Vertical escuchando en el puerto ${PORT}`));
