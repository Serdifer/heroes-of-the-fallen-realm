import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import zlib from 'node:zlib';
import { Server } from 'socket.io';
import { WorldSim } from '../src/sim/world.ts';
import { RoomRegistry, MAX_PLAYERS_PER_ROOM, createRateLimiter } from './rooms.mjs';

const DIST_DIR = path.resolve(import.meta.dirname, '../dist');
const ONE_YEAR_S = 31_536_000;
const MAX_MESSAGES_PER_SECOND = 90;
const MAX_EVENT_BYTES = 8 * 1024;
const SIM_TICK_MS = 33;
/** Enemy positions go out every other tick (~15 Hz); events go out every tick. */
const SNAPSHOT_EVERY_TICKS = 2;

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
const COMPRESSIBLE = new Set(['.html', '.js', '.mjs', '.css', '.json', '.svg', '.map', '.txt']);
// Vite content-hashed bundle names, e.g. index-B5AeuEoP.js
const HASHED_NAME = /-[A-Za-z0-9_-]{8}\.(js|css)$/;

function cacheControlFor(filePath, ext, query) {
  if (ext === '.html' || filePath.endsWith('manifest.json')) return 'no-cache';
  // Hashed bundles and sprites requested with an explicit ?v=N never change under the same URL.
  if (HASHED_NAME.test(filePath) || /(^|&)v=\w+/.test(query)) return `public, max-age=${ONE_YEAR_S}, immutable`;
  return 'public, max-age=3600';
}

/** @type {Map<string, { mtimeMs: number, body: Buffer }>} */
const gzipCache = new Map();

function gzipped(filePath, mtimeMs) {
  const hit = gzipCache.get(filePath);
  if (hit && hit.mtimeMs === mtimeMs) return hit.body;
  const body = zlib.gzipSync(fs.readFileSync(filePath));
  gzipCache.set(filePath, { mtimeMs, body });
  return body;
}

function serveStaticFile(req, res) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    res.writeHead(405, { Allow: 'GET, HEAD' });
    res.end();
    return;
  }

  const [rawPath, query = ''] = (req.url || '/').split('?');
  let decodedPath = '/';
  try {
    decodedPath = decodeURIComponent(rawPath);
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
  let stat = fs.statSync(filePath, { throwIfNoEntry: false });
  if (!stat || stat.isDirectory()) {
    // Only SPA-fallback extensionless routes; missing static assets return 404
    if (path.extname(relativePath) !== '') {
      res.writeHead(404);
      res.end('Not Found');
      return;
    }
    filePath = path.join(DIST_DIR, 'index.html');
    stat = fs.statSync(filePath, { throwIfNoEntry: false });
    if (!stat) {
      res.writeHead(503, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Build not found. Run "npm run build" first.');
      return;
    }
  }

  const ext = path.extname(filePath).toLowerCase();
  const headers = {
    'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
    'Cache-Control': cacheControlFor(filePath, ext, query),
    'Last-Modified': stat.mtime.toUTCString(),
    'X-Content-Type-Options': 'nosniff'
  };

  const since = Date.parse(req.headers['if-modified-since'] ?? '');
  if (Number.isFinite(since) && Math.floor(stat.mtimeMs / 1000) * 1000 <= since) {
    res.writeHead(304, headers);
    res.end();
    return;
  }

  if (COMPRESSIBLE.has(ext)) {
    headers.Vary = 'Accept-Encoding';
    if (/\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      const body = gzipped(filePath, stat.mtimeMs);
      headers['Content-Encoding'] = 'gzip';
      headers['Content-Length'] = body.length;
      res.writeHead(200, headers);
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
  }

  headers['Content-Length'] = stat.size;
  res.writeHead(200, headers);
  if (req.method === 'HEAD') {
    res.end();
    return;
  }
  fs.createReadStream(filePath)
    .on('error', () => res.destroy())
    .pipe(res);
}

/**
 * Builds the HTTP + Socket.IO server without listening, so tests can bind it to an ephemeral port.
 * @param {{ corsOrigin?: string }} [options] corsOrigin is only needed when the client is served from another origin.
 */
export function createGameServer({ corsOrigin } = {}) {
  const registry = new RoomRegistry();

  const httpServer = http.createServer((req, res) => {
    const urlPath = (req.url || '/').split('?')[0];
    if (urlPath === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ ok: true, rooms: registry.roomCount }));
      return;
    }
    if (urlPath.startsWith('/socket.io')) return;
    serveStaticFile(req, res);
  });

  const io = new Server(httpServer, {
    maxHttpBufferSize: MAX_EVENT_BYTES,
    ...(corsOrigin ? { cors: { origin: corsOrigin.split(','), methods: ['GET', 'POST'] } } : {})
  });

  const broadcastRoomState = (room) => io.to(room.code).emit('room:state', registry.snapshot(room));

  /** The room's enemy simulation for its current Act, created on first use. */
  const simOf = (room) => {
    if (!room.sim || room.sim.levelIndex !== room.levelIndex) room.sim = new WorldSim(room.levelIndex);
    return room.sim;
  };

  const flushSimEvents = (room) => {
    const events = room.sim?.drainEvents() ?? [];
    if (events.length > 0) io.to(room.code).emit('sim:ev', { lv: room.levelIndex, ev: events });
  };

  let tickCount = 0;
  let lastTickAt = Date.now();
  const tick = () => {
    const now = Date.now();
    const dtMs = now - lastTickAt;
    lastTickAt = now;
    tickCount += 1;
    for (const room of registry.rooms.values()) {
      const sim = simOf(room);
      for (const p of room.players.values()) {
        if (!p.placed) continue;
        sim.setPlayer({
          id: p.id,
          x: p.x,
          y: p.y,
          vx: p.vx,
          vy: p.vy,
          facingRight: p.facingRight,
          dead: p.dead,
          phasing: p.phasing
        });
      }
      sim.step(dtMs);
      flushSimEvents(room);
      if (tickCount % SNAPSHOT_EVERY_TICKS === 0) {
        io.to(room.code).volatile.emit('sim:snap', { lv: room.levelIndex, e: sim.snapshot() });
      }
    }
  };
  const tickTimer = setInterval(tick, SIM_TICK_MS);
  tickTimer.unref();
  httpServer.on('close', () => clearInterval(tickTimer));

  const announceLeave = (socket, left) => {
    if (!left) return;
    socket.leave(left.room.code);
    if (left.removed) return;
    left.room.sim?.removePlayer(socket.id);
    socket.to(left.room.code).emit('player:leave', { id: socket.id });
    broadcastRoomState(left.room);
  };

  io.on('connection', (socket) => {
    const withinBudget = createRateLimiter(MAX_MESSAGES_PER_SECOND);

    socket.on('room:join', (payload) => {
      if (!withinBudget()) return;
      const result = registry.join(socket.id, payload);
      if (!result.ok) {
        socket.emit(result.reason === 'full' ? 'room:full' : 'room:error', {
          reason: result.reason,
          maxPlayers: MAX_PLAYERS_PER_ROOM
        });
        return;
      }
      announceLeave(socket, result.left);
      socket.join(result.room.code);
      socket.emit('room:joined', {
        id: socket.id,
        slot: result.player.slot,
        ...registry.snapshot(result.room)
      });
      broadcastRoomState(result.room);
    });

    socket.on('player:state', (state) => {
      if (!withinBudget()) return;
      const updated = registry.updateState(socket.id, state);
      if (!updated) return;
      socket.to(updated.room.code).volatile.emit('player:state', { ...updated.player, fx: updated.fx });
    });

    socket.on('level:go', (payload) => {
      if (!withinBudget()) return;
      const room = registry.setLevel(socket.id, payload?.levelIndex);
      if (room) broadcastRoomState(room);
    });

    // A client that has just built the Act asks for everything it did not witness.
    socket.on('sim:hello', (payload) => {
      if (!withinBudget()) return;
      const room = registry.roomOf(socket.id);
      if (!room || payload?.lv !== room.levelIndex) return;
      socket.emit('sim:full', { lv: room.levelIndex, state: simOf(room).fullState() });
    });

    socket.on('sim:cmd', (payload) => {
      if (!withinBudget()) return;
      const room = registry.roomOf(socket.id);
      if (!room || payload?.lv !== room.levelIndex) return;
      simOf(room).command(socket.id, payload.c);
      flushSimEvents(room);
    });

    socket.on('disconnect', () => announceLeave(socket, registry.leave(socket.id)));
  });

  return { httpServer, io, registry };
}

if (import.meta.main ?? process.argv[1] === import.meta.filename) {
  const port = Number(process.env.PORT || 3001);
  const host = process.env.HOST || '0.0.0.0';
  const { httpServer, io } = createGameServer({ corsOrigin: process.env.CORS_ORIGIN });

  httpServer.listen(port, host, () => {
    console.log(`[HOTFR Co-op Server] Listening on http://${host}:${port}`);
  });

  const shutdown = (signal) => {
    console.log(`[HOTFR Co-op Server] ${signal} received, shutting down`);
    io.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 3000).unref();
  };
  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}
