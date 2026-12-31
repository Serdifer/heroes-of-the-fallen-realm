import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Server } from 'socket.io';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DIST_DIR = path.resolve(__dirname, '../dist');

const PORT = Number(process.env.PORT || 3001);
const MAX_PLAYERS_PER_ROOM = 3;

const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.mp3': 'audio/mpeg',
  '.ogg': 'audio/ogg',
  '.wav': 'audio/wav',
  '.map': 'application/json; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8'
};

function serveStaticFile(req, res) {
  const rawUrl = (req.url || '/').split('?')[0];
  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(rawUrl);
  } catch {
    res.writeHead(400);
    res.end('Bad Request');
    return;
  }

  const relativePath = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^[/\\]+/, '');
  const resolved = path.resolve(DIST_DIR, relativePath);

  // Prevent path traversal outside DIST_DIR
  if (resolved !== DIST_DIR && !resolved.startsWith(DIST_DIR + path.sep)) {
    res.writeHead(403);
    res.end('Forbidden');
    return;
  }

  let filePath = resolved;
  if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
    // Only SPA-fallback extensionless routes; missing static assets return 404
    if (path.extname(relativePath) !== '') {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    filePath = path.join(DIST_DIR, 'index.html');
    if (!fs.existsSync(filePath)) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Build not found. Run "npm run build" first.');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const contentType = MIME_TYPES[ext] || 'application/octet-stream';
  res.writeHead(200, {
    'Content-Type': contentType,
    'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=3600'
  });
  fs.createReadStream(filePath).pipe(res);
}

const httpServer = http.createServer((req, res) => {
  const urlPath = (req.url || '/').split('?')[0];
  if (urlPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: true, rooms: rooms.size }));
    return;
  }
  if (urlPath.startsWith('/socket.io')) {
    return;
  }
  serveStaticFile(req, res);
});

const io = new Server(httpServer, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

/** @type {Map<string, Map<string, { id: string, slot: number, heroId: string, levelIndex: number, x: number, y: number, facingRight: boolean, anim: string, hp: number, maxHp: number }>>} */
const rooms = new Map();

function pickSlot(room) {
  const used = new Set(Array.from(room.values()).map((p) => p.slot));
  for (let s = 1; s <= MAX_PLAYERS_PER_ROOM; s++) {
    if (!used.has(s)) return s;
  }
  return MAX_PLAYERS_PER_ROOM;
}

function broadcastRoomState(roomCode) {
  const room = rooms.get(roomCode);
  if (!room) return;
  io.to(roomCode).emit('room:state', {
    roomCode,
    players: Array.from(room.values())
  });
}

io.on('connection', (socket) => {
  /** @type {string | null} */
  let currentRoom = null;

  socket.on('room:join', (payload = {}) => {
    const rawCode = String(payload.roomCode || '4812').replace(/\D/g, '').slice(0, 4);
    const roomCode = rawCode.length === 4 ? rawCode : '4812';
    const heroId = String(payload.heroId || 'shadow_hunter');
    const levelIndex = Number.isFinite(payload.levelIndex) ? payload.levelIndex : 0;

    if (currentRoom && currentRoom !== roomCode) {
      const oldRoom = rooms.get(currentRoom);
      if (oldRoom) {
        oldRoom.delete(socket.id);
        socket.to(currentRoom).emit('player:leave', { id: socket.id });
        if (oldRoom.size === 0) rooms.delete(currentRoom);
        else broadcastRoomState(currentRoom);
      }
      socket.leave(currentRoom);
    }

    let room = rooms.get(roomCode);
    if (!room) {
      room = new Map();
      rooms.set(roomCode, room);
    }

    if (room.size >= MAX_PLAYERS_PER_ROOM && !room.has(socket.id)) {
      socket.emit('room:full', { roomCode, maxPlayers: MAX_PLAYERS_PER_ROOM });
      return;
    }

    currentRoom = roomCode;
    socket.join(roomCode);

    const slot = room.has(socket.id) ? room.get(socket.id).slot : pickSlot(room);
    room.set(socket.id, {
      id: socket.id,
      slot,
      heroId,
      levelIndex,
      x: 185,
      y: 396,
      facingRight: true,
      anim: 'idle',
      hp: 140,
      maxHp: 140
    });

    socket.emit('room:joined', { id: socket.id, roomCode, slot });
    broadcastRoomState(roomCode);
  });

  socket.on('player:state', (state = {}) => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    const entry = room.get(socket.id);
    if (!entry) return;

    if (typeof state.heroId === 'string') entry.heroId = state.heroId;
    if (Number.isFinite(state.levelIndex)) entry.levelIndex = state.levelIndex;
    if (Number.isFinite(state.x)) entry.x = state.x;
    if (Number.isFinite(state.y)) entry.y = state.y;
    if (typeof state.facingRight === 'boolean') entry.facingRight = state.facingRight;
    if (typeof state.anim === 'string') entry.anim = state.anim;
    if (Number.isFinite(state.hp)) entry.hp = state.hp;
    if (Number.isFinite(state.maxHp)) entry.maxHp = state.maxHp;

    socket.to(currentRoom).emit('player:state', entry);
  });

  socket.on('disconnect', () => {
    if (!currentRoom) return;
    const room = rooms.get(currentRoom);
    if (!room) return;
    room.delete(socket.id);
    socket.to(currentRoom).emit('player:leave', { id: socket.id });
    if (room.size === 0) {
      rooms.delete(currentRoom);
    } else {
      broadcastRoomState(currentRoom);
    }
    currentRoom = null;
  });
});

httpServer.listen(PORT, '0.0.0.0', () => {
  console.log(`[HOTFR Co-op Server] Listening on http://0.0.0.0:${PORT}`);
});
