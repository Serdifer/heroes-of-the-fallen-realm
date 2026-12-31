/**
 * Co-op room bookkeeping. Pure logic with no socket or HTTP dependency so it can be unit tested.
 *
 * A room tracks who is present, which Act the party is on, and the latest
 * state each client reported for its own hero. The enemy simulation lives in server/index.mjs.
 */

export const MAX_PLAYERS_PER_ROOM = 3;
export const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;

const HERO_IDS = new Set(['shadow_hunter', 'frost_sorceress', 'stone_guardian', 'demon_archer', 'tactical_ranger']);
const MAX_LEVEL_INDEX = 63;
const MAX_COORD = 100_000;
const MAX_SPEED = 5000;
const MAX_FX_PER_STATE = 24;

/** @returns {string | null} canonical room code, or null when the input is not a valid code */
export function normalizeRoomCode(raw) {
  if (typeof raw !== 'string') return null;
  const code = raw.trim().toUpperCase();
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}

function cleanHeroId(raw, fallback = 'shadow_hunter') {
  return typeof raw === 'string' && HERO_IDS.has(raw) ? raw : fallback;
}

function cleanLevelIndex(raw, fallback = 0) {
  return Number.isInteger(raw) && raw >= 0 && raw <= MAX_LEVEL_INDEX ? raw : fallback;
}

function cleanNumber(raw, fallback, min, max) {
  return Number.isFinite(raw) ? Math.min(max, Math.max(min, raw)) : fallback;
}

function cleanKey(raw, fallback) {
  return typeof raw === 'string' && raw.length > 0 && raw.length <= 48 ? raw : fallback;
}

function isPlainJson(value, depth = 0) {
  if (value === null) return true;
  const t = typeof value;
  if (t === 'string') return value.length <= 96;
  if (t === 'number') return Number.isFinite(value);
  if (t === 'boolean') return true;
  if (depth >= 2) return false;
  if (Array.isArray(value)) return value.length <= 8 && value.every((v) => isPlainJson(v, depth + 1));
  return false;
}

/** Keeps only well-formed `[methodName, [args...]]` VFX replay entries. */
function cleanFx(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const entry of raw) {
    if (out.length >= MAX_FX_PER_STATE) break;
    if (!Array.isArray(entry) || entry.length !== 2) continue;
    const [method, args] = entry;
    if (typeof method !== 'string' || !/^spawn[A-Za-z]{1,32}$/.test(method)) continue;
    if (!Array.isArray(args) || !isPlainJson(args)) continue;
    out.push([method, args]);
  }
  return out;
}

export class RoomRegistry {
  constructor() {
    /** @type {Map<string, { code: string, levelIndex: number, hostId: string, players: Map<string, object> }>} */
    this.rooms = new Map();
    /** @type {Map<string, string>} socket id -> room code */
    this.membership = new Map();
  }

  get roomCount() {
    return this.rooms.size;
  }

  roomOf(socketId) {
    const code = this.membership.get(socketId);
    return code ? (this.rooms.get(code) ?? null) : null;
  }

  /**
   * @returns {{ ok: true, room: object, player: object, left: object | null } | { ok: false, reason: 'invalid_code' | 'full' }}
   */
  join(socketId, payload = {}) {
    const code = normalizeRoomCode(payload?.roomCode);
    if (!code) return { ok: false, reason: 'invalid_code' };

    const current = this.membership.get(socketId);
    let room = this.rooms.get(code);
    if (room && room.players.size >= MAX_PLAYERS_PER_ROOM && !room.players.has(socketId)) {
      return { ok: false, reason: 'full' };
    }

    const left = current && current !== code ? this.leave(socketId) : null;

    if (!room) {
      room = { code, levelIndex: cleanLevelIndex(payload?.levelIndex), players: new Map() };
      this.rooms.set(code, room);
    }

    const existing = room.players.get(socketId);
    const player = {
      id: socketId,
      slot: existing ? existing.slot : this.#pickSlot(room),
      heroId: cleanHeroId(payload?.heroId),
      x: 0,
      y: 0,
      vx: 0,
      vy: 0,
      flip: false,
      facingRight: true,
      phasing: false,
      // Until the first state tick arrives the hero's position is unknown: keep it out of the fight.
      placed: false,
      tex: '',
      frame: 0,
      hp: 1,
      maxHp: 1,
      dead: false
    };
    room.players.set(socketId, player);
    this.membership.set(socketId, code);
    return { ok: true, room, player, left };
  }

  /** @returns {{ room: object, removed: boolean } | null} removed is true when the room emptied and was deleted */
  leave(socketId) {
    const room = this.roomOf(socketId);
    this.membership.delete(socketId);
    if (!room) return null;
    room.players.delete(socketId);
    if (room.players.size > 0) return { room, removed: false };
    this.rooms.delete(room.code);
    return { room, removed: true };
  }

  /** @returns {{ room: object, player: object, fx: unknown[] } | null} */
  updateState(socketId, state = {}) {
    const room = this.roomOf(socketId);
    const player = room?.players.get(socketId);
    if (!room || !player || state === null || typeof state !== 'object') return null;

    player.heroId = cleanHeroId(state.heroId, player.heroId);
    player.x = cleanNumber(state.x, player.x, -MAX_COORD, MAX_COORD);
    player.y = cleanNumber(state.y, player.y, -MAX_COORD, MAX_COORD);
    player.vx = cleanNumber(state.vx, 0, -MAX_SPEED, MAX_SPEED);
    player.vy = cleanNumber(state.vy, 0, -MAX_SPEED, MAX_SPEED);
    if (typeof state.flip === 'boolean') player.flip = state.flip;
    if (typeof state.facingRight === 'boolean') player.facingRight = state.facingRight;
    player.phasing = state.phasing === true;
    player.placed = true;
    player.tex = cleanKey(state.tex, player.tex);
    player.frame = cleanNumber(state.frame, player.frame, 0, 4096);
    player.hp = cleanNumber(state.hp, player.hp, 0, 1_000_000);
    player.maxHp = cleanNumber(state.maxHp, player.maxHp, 1, 1_000_000);
    if (typeof state.dead === 'boolean') player.dead = state.dead;

    return { room, player, fx: cleanFx(state.fx) };
  }

  /** @returns {object | null} the room when the level actually changed */
  setLevel(socketId, rawLevelIndex) {
    const room = this.roomOf(socketId);
    if (!room || !Number.isInteger(rawLevelIndex) || rawLevelIndex < 0 || rawLevelIndex > MAX_LEVEL_INDEX) return null;
    if (room.levelIndex === rawLevelIndex) return null;
    room.levelIndex = rawLevelIndex;
    // Positions reported so far belong to the previous Act.
    for (const player of room.players.values()) player.placed = false;
    return room;
  }

  snapshot(room) {
    return {
      roomCode: room.code,
      levelIndex: room.levelIndex,
      players: Array.from(room.players.values())
    };
  }

  #pickSlot(room) {
    const used = new Set(Array.from(room.players.values()).map((p) => p.slot));
    for (let s = 1; s <= MAX_PLAYERS_PER_ROOM; s++) {
      if (!used.has(s)) return s;
    }
    return MAX_PLAYERS_PER_ROOM;
  }
}

/** Fixed-window message budget per socket. Returns false once the window is exhausted. */
export function createRateLimiter(maxPerWindow, windowMs = 1000, now = Date.now) {
  let windowStart = now();
  let count = 0;
  return () => {
    const t = now();
    if (t - windowStart >= windowMs) {
      windowStart = t;
      count = 0;
    }
    count += 1;
    return count <= maxPerWindow;
  };
}
