const http = require('http');
const fs = require('fs');
const path = require('path');
const WebSocket = require('ws');

const PORT = process.env.PORT || 10000;
const rooms = new Map();
const server = http.createServer((req, res) => {
  const pathname = new URL(req.url, `http://${req.headers.host || 'localhost'}`).pathname;
  if (pathname === '/health' || pathname === '/healthz') {
    res.writeHead(200, {'content-type':'application/json'}); return res.end('{"ok":true}');
  }
  const file = path.join(__dirname, 'index.html');
  res.writeHead(200, {'content-type':'text/html; charset=utf-8', 'cache-control':'no-cache'});
  fs.createReadStream(file).pipe(res);
});
const wss = new WebSocket.Server({server});
const send = (ws, data) => { if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(data)); };
const update = room => {
  const players = room.clients.map((c, slot) => ({slot, connected: c.readyState === WebSocket.OPEN}));
  for (const c of room.clients) send(c, {type:'room_update', players});
};
function makeCode() { return 'CV-' + Math.random().toString(36).slice(2,6).toUpperCase(); }
wss.on('connection', ws => {
  ws.room = null; ws.slot = -1;
  ws.on('message', raw => {
    let msg; try { msg = JSON.parse(raw.toString()); } catch { return; }
    if (!msg || typeof msg.type !== 'string') return;
    if (msg.type === 'create') {
      let code = String(msg.code || makeCode()).toUpperCase();
      while (rooms.has(code)) code = makeCode();
      const room = {code, clients:[ws], started:false}; rooms.set(code, room);
      ws.room = room; ws.slot = 0;
      send(ws, {type:'room_created', code, role:'host', slot:0, players:[{slot:0,connected:true}]});
      return;
    }
    if (msg.type === 'join') {
      const room = rooms.get(String(msg.code || '').toUpperCase());
      if (!room) return send(ws, {type:'error', message:'No existe esa sala. Comprueba el código.'});
      if (room.clients.length >= 2) return send(ws, {type:'error', message:'La sala ya está completa.'});
      room.clients.push(ws); ws.room = room; ws.slot = 1;
      send(ws, {type:'room_joined', code:room.code, role:'guest', slot:1, players:room.clients.map((_,slot)=>({slot,connected:true}))});
      update(room); return;
    }
    const room = ws.room;
    if (!room || !room.clients.includes(ws)) return;
    if (msg.type === 'start') {
      if (room.clients.length === 2) { room.started = true; for (const c of room.clients) send(c, {type:'start'}); }
      return;
    }
    if (msg.type === 'release_all') {
      const peer = room.clients[1 - ws.slot]; send(peer, {type:'release_all'}); return;
    }
    if (msg.type === 'camera' && ws.slot === 1 && Number.isFinite(msg.yaw)) {
      const host = room.clients[0]; send(host, {type:'camera', yaw:msg.yaw}); return;
    }
    if (msg.type === 'input' && typeof msg.code === 'string') {
      const peer = room.clients[1 - ws.slot];
      const payload = {type:'input', code:msg.code, down:!!msg.down};
      if (Number.isFinite(msg.yaw)) payload.yaw = msg.yaw;
      send(peer, payload); return;
    }
    if (msg.type === 'state' && ws.slot === 0 && Array.isArray(msg.players)) {
      const guest = room.clients[1]; send(guest, msg); return;
    }
  });
  ws.on('close', () => {
    const room = ws.room; if (!room) return;
    room.clients = room.clients.filter(c => c !== ws);
    if (!room.clients.length) rooms.delete(room.code); else update(room);
  });
});
server.listen(PORT, '0.0.0.0', () => console.log(`Cadena Vertical online escuchando en ${PORT}`));
