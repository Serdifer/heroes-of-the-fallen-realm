import { io, type Socket } from 'socket.io-client';
import type { HeroId } from '../types/game';

export type CoopStatus = 'off' | 'connecting' | 'online' | 'full' | 'error';

/** `[VFXSystem method name, arguments]`, replayed verbatim on the other clients. */
export type FxCall = [method: string, args: Array<string | number | boolean>];

export interface RemotePlayerState {
  id: string;
  slot: number;
  heroId: HeroId;
  x: number;
  y: number;
  flip: boolean;
  tex: string;
  frame: number;
  hp: number;
  maxHp: number;
  dead: boolean;
}

export type LocalPlayerBroadcast = Omit<RemotePlayerState, 'id' | 'slot'>;

/**
 * Every client simulates its own enemies; these events keep the shared facts (enemy health,
 * deaths, switches, boss encounter) consistent. `lv` guards against events from a previous Act.
 */
export type CoopEvent =
  | { t: 'enemy:hit'; lv: number; id: string; dmg: number; crit: boolean }
  | { t: 'enemy:dead'; lv: number; id: string }
  | { t: 'switch'; lv: number; id: string }
  | { t: 'boss:lock'; lv: number }
  | { t: 'boss:reset'; lv: number }
  | { t: 'world'; lv: number; dead: string[]; hp: Array<[string, number]>; sw: string[]; boss: boolean };

export interface CoopHandlers {
  onEvent: (event: CoopEvent) => void;
  onRemoteFx: (fx: FxCall[]) => void;
}

const ROOM_CODE_PATTERN = /^[A-Z0-9]{4,8}$/;
// No 0/O/1/I so codes survive being read aloud.
const ROOM_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const STATE_INTERVAL_MS = 50;

export function normalizeRoomCode(raw: string | null | undefined): string | null {
  const code = (raw ?? '').trim().toUpperCase();
  return ROOM_CODE_PATTERN.test(code) ? code : null;
}

export function generateRoomCode(): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += ROOM_CODE_ALPHABET[Math.floor(Math.random() * ROOM_CODE_ALPHABET.length)];
  }
  return code;
}

export function readRoomCodeFromUrl(): string | null {
  return normalizeRoomCode(new URLSearchParams(window.location.search).get('room'));
}

/** Keeps `?room=CODE` in the address bar so the URL itself is the invite link. */
export function writeRoomCodeToUrl(code: string | null): void {
  const url = new URL(window.location.href);
  if (code) url.searchParams.set('room', code);
  else url.searchParams.delete('room');
  window.history.replaceState(null, '', url);
}

const isString = (v: unknown): v is string => typeof v === 'string' && v.length <= 64;
const isStringList = (v: unknown): v is string[] => Array.isArray(v) && v.length <= 512 && v.every(isString);

/** Network input is untrusted: accept only events with the exact shape we know how to apply. */
function parseCoopEvent(raw: unknown): CoopEvent | null {
  if (raw === null || typeof raw !== 'object') return null;
  const e = raw as Record<string, unknown>;
  if (!Number.isInteger(e.lv)) return null;
  const lv = e.lv as number;
  switch (e.t) {
    case 'enemy:hit':
      if (!isString(e.id) || typeof e.dmg !== 'number' || !Number.isFinite(e.dmg) || e.dmg <= 0) return null;
      return { t: 'enemy:hit', lv, id: e.id, dmg: Math.min(e.dmg, 100_000), crit: e.crit === true };
    case 'enemy:dead':
    case 'switch':
      return isString(e.id) ? { t: e.t, lv, id: e.id } : null;
    case 'boss:lock':
    case 'boss:reset':
      return { t: e.t, lv };
    case 'world': {
      if (!isStringList(e.dead) || !isStringList(e.sw) || !Array.isArray(e.hp) || e.hp.length > 512) return null;
      const hp: Array<[string, number]> = [];
      for (const pair of e.hp) {
        if (Array.isArray(pair) && isString(pair[0]) && typeof pair[1] === 'number' && Number.isFinite(pair[1])) {
          hp.push([pair[0], pair[1]]);
        }
      }
      return { t: 'world', lv, dead: e.dead, hp, sw: e.sw, boss: e.boss === true };
    }
    default:
      return null;
  }
}

/**
 * Lazy-connecting Socket.IO co-op client.
 * NEVER connects unless the player explicitly toggles CO-OP ON,
 * so solo play produces zero WebSocket/network console errors.
 */
class MultiplayerClient {
  private socket: Socket | null = null;
  private status: CoopStatus = 'off';
  private roomCode = '';
  private heroId: HeroId = 'shadow_hunter';
  private localId: string | null = null;
  private hostId: string | null = null;
  private roomLevelIndex: number | null = null;
  private lastSendAt = 0;
  private remotes = new Map<string, RemotePlayerState>();
  private handlers: CoopHandlers | null = null;

  public isEnabled(): boolean {
    return this.status !== 'off';
  }

  public isOnline(): boolean {
    return this.status === 'online';
  }

  public isHost(): boolean {
    return this.status === 'online' && this.localId !== null && this.hostId === this.localId;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  /** Act the whole party is on, or null while solo / not joined yet. */
  public getRoomLevelIndex(): number | null {
    return this.status === 'online' ? this.roomLevelIndex : null;
  }

  public getHudLabel(): string {
    switch (this.status) {
      case 'off':
        return 'SOLO';
      case 'connecting':
        return `ROOM ${this.roomCode}  CONNECTING`;
      case 'full':
        return `ROOM ${this.roomCode}  FULL - SOLO`;
      case 'error':
        return `ROOM ${this.roomCode}  OFFLINE - SOLO`;
      case 'online':
        return `ROOM ${this.roomCode}  ${Math.min(3, this.remotes.size + 1)}/3`;
    }
  }

  public getRemotePlayers(): RemotePlayerState[] {
    return Array.from(this.remotes.values());
  }

  public setHandlers(handlers: CoopHandlers | null): void {
    this.handlers = handlers;
  }

  public setEnabled(enabled: boolean, roomCode: string, heroId: HeroId, levelIndex: number): void {
    if (!enabled) {
      this.disconnect();
      return;
    }
    const code = normalizeRoomCode(roomCode);
    if (!code) {
      this.disconnect();
      this.status = 'error';
      return;
    }
    this.heroId = heroId;
    const roomChanged = code !== this.roomCode;
    this.roomCode = code;

    if (!this.socket) {
      this.connect(levelIndex);
    } else if (this.socket.connected) {
      if (roomChanged) {
        this.remotes.clear();
        this.roomLevelIndex = null;
        this.status = 'connecting';
      }
      this.socket.emit('room:join', { roomCode: code, heroId, levelIndex: this.roomLevelIndex ?? levelIndex });
    }
  }

  private connect(levelIndex: number): void {
    this.status = 'connecting';
    this.roomLevelIndex = null;
    const socket = io(window.location.origin, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 8,
      timeout: 5000
    });
    this.socket = socket;

    socket.on('connect', () => {
      // After a reconnect the party may have moved on; ask for the level we last knew about.
      socket.emit('room:join', {
        roomCode: this.roomCode,
        heroId: this.heroId,
        levelIndex: this.roomLevelIndex ?? levelIndex
      });
    });

    socket.on('connect_error', () => {
      if (this.status !== 'online') this.status = 'error';
    });

    socket.on('disconnect', () => {
      this.status = 'connecting';
      this.remotes.clear();
    });

    socket.io.on('reconnect_failed', () => {
      this.status = 'error';
    });

    socket.on('room:joined', (data: { id: string }) => {
      this.localId = data.id;
      this.status = 'online';
      this.applyRoomState(data);
    });

    socket.on('room:state', (data: unknown) => this.applyRoomState(data));

    socket.on('room:full', () => {
      this.status = 'full';
    });

    socket.on('room:error', () => {
      this.status = 'error';
    });

    socket.on('player:state', (p: RemotePlayerState & { fx?: FxCall[] }) => {
      if (p.id === this.localId || !this.remotes.has(p.id)) return;
      const { fx, ...state } = p;
      this.remotes.set(p.id, state);
      if (fx && fx.length > 0) this.handlers?.onRemoteFx(fx);
    });

    socket.on('player:leave', (data: { id: string }) => {
      this.remotes.delete(data.id);
    });

    socket.on('game:event', (raw: unknown) => {
      const event = parseCoopEvent(raw);
      if (event) this.handlers?.onEvent(event);
    });
  }

  private applyRoomState(raw: unknown): void {
    const data = raw as { hostId?: string; levelIndex?: number; players?: RemotePlayerState[] };
    if (typeof data.hostId === 'string') this.hostId = data.hostId;
    if (Number.isInteger(data.levelIndex)) this.roomLevelIndex = data.levelIndex as number;
    if (!Array.isArray(data.players)) return;

    const activeIds = new Set<string>();
    for (const p of data.players) {
      if (p.id === this.localId) continue;
      activeIds.add(p.id);
      // Keep the fresher per-tick position when we already track this player.
      const known = this.remotes.get(p.id);
      this.remotes.set(p.id, known ? { ...known, slot: p.slot, heroId: p.heroId } : p);
    }
    for (const id of this.remotes.keys()) {
      if (!activeIds.has(id)) this.remotes.delete(id);
    }
  }

  private disconnect(): void {
    this.status = 'off';
    this.localId = null;
    this.hostId = null;
    this.roomLevelIndex = null;
    this.remotes.clear();
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.io.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
  }

  /** 20 Hz position/animation sync. Returns true when the tick was sent (and `fx` consumed). */
  public broadcastState(state: LocalPlayerBroadcast, nowMs: number, fx: FxCall[]): boolean {
    if (this.status !== 'online' || !this.socket) return false;
    if (nowMs - this.lastSendAt < STATE_INTERVAL_MS) return false;
    this.lastSendAt = nowMs;
    this.socket.volatile.emit('player:state', fx.length > 0 ? { ...state, fx } : state);
    return true;
  }

  public sendEvent(event: CoopEvent): void {
    if (this.status !== 'online' || !this.socket) return;
    this.socket.emit('game:event', event);
  }

  /** Moves the whole party to another Act. */
  public goToLevel(levelIndex: number): void {
    if (this.status !== 'online' || !this.socket) return;
    // Optimistic so the local scene restart is not undone before the server echoes the change.
    this.roomLevelIndex = levelIndex;
    this.socket.emit('level:go', { levelIndex });
  }
}

export const multiplayerClient = new MultiplayerClient();
