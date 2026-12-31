import { io, type Socket } from 'socket.io-client';
import type { EnemySnap, SimCommand, SimEvent, SimFullState } from '../sim/protocol';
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

/** The local hero as sent to the server: what allies draw plus what the enemy simulation needs. */
export type LocalPlayerBroadcast = Omit<RemotePlayerState, 'id' | 'slot'> & {
  vx: number;
  vy: number;
  facingRight: boolean;
  phasing: boolean;
};

/** What the server-side enemy simulation sends; `lv` guards against messages from a previous Act. */
export interface CoopHandlers {
  onRemoteFx: (fx: FxCall[]) => void;
  onSimEvents: (lv: number, events: SimEvent[]) => void;
  onSimSnapshot: (lv: number, snaps: EnemySnap[]) => void;
  onSimFull: (lv: number, state: SimFullState) => void;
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

  /** This client's id in the room, as used by the simulation to address hits. */
  public getLocalId(): string | null {
    return this.localId;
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

    socket.on('sim:ev', (msg: { lv: number; ev: SimEvent[] }) => {
      if (Array.isArray(msg?.ev)) this.handlers?.onSimEvents(msg.lv, msg.ev);
    });

    socket.on('sim:snap', (msg: { lv: number; e: EnemySnap[] }) => {
      if (Array.isArray(msg?.e)) this.handlers?.onSimSnapshot(msg.lv, msg.e);
    });

    socket.on('sim:full', (msg: { lv: number; state: SimFullState }) => {
      if (msg?.state) this.handlers?.onSimFull(msg.lv, msg.state);
    });
  }

  private applyRoomState(raw: unknown): void {
    const data = raw as { levelIndex?: number; players?: RemotePlayerState[] };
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

  /** Asks the server for the full state of the Act this client has just built. */
  public requestSimState(levelIndex: number): void {
    if (this.status !== 'online' || !this.socket) return;
    this.socket.emit('sim:hello', { lv: levelIndex });
  }

  public sendSimCommand(levelIndex: number, command: SimCommand): void {
    if (this.status !== 'online' || !this.socket) return;
    this.socket.emit('sim:cmd', { lv: levelIndex, c: command });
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
