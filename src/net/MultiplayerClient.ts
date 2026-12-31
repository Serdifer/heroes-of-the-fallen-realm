import { io, type Socket } from 'socket.io-client';
import type { HeroId } from '../types/game';

export interface RemotePlayerState {
  id: string;
  slot: number;
  heroId: HeroId;
  levelIndex: number;
  x: number;
  y: number;
  facingRight: boolean;
  anim: string;
  hp: number;
  maxHp: number;
  lastSeenMs: number;
}

export interface LocalPlayerBroadcast {
  heroId: HeroId;
  levelIndex: number;
  x: number;
  y: number;
  facingRight: boolean;
  anim: string;
  hp: number;
  maxHp: number;
}

/**
 * Lazy-connecting Socket.IO co-op client.
 * NEVER connects unless the player explicitly toggles CO-OP ON,
 * so solo play produces zero WebSocket/network console errors.
 */
class MultiplayerClient {
  private socket: Socket | null = null;
  private enabled = false;
  private connected = false;
  private roomCode = '4812';
  private localId: string | null = null;
  private lastSendAt = 0;
  private remotes = new Map<string, RemotePlayerState>();

  public isEnabled(): boolean {
    return this.enabled;
  }

  public isConnected(): boolean {
    return this.connected;
  }

  public getRoomCode(): string {
    return this.roomCode;
  }

  public getPlayerCountLabel(): string {
    if (!this.enabled || !this.connected) return '1/3';
    return `${Math.min(3, this.remotes.size + 1)}/3`;
  }

  public getRemotePlayers(): RemotePlayerState[] {
    return Array.from(this.remotes.values());
  }

  public setEnabled(enabled: boolean, roomCode = '4812', heroId: HeroId = 'shadow_hunter', levelIndex = 0): void {
    this.roomCode = roomCode;
    if (enabled) {
      this.enabled = true;
      this.connect(roomCode, heroId, levelIndex);
    } else {
      this.enabled = false;
      this.disconnect();
    }
  }

  public connect(roomCode: string, heroId: HeroId, levelIndex: number): void {
    this.roomCode = roomCode;
    if (this.socket) {
      if (this.connected) {
        this.socket.emit('room:join', { roomCode, heroId, levelIndex });
      }
      return;
    }

    const url = typeof window !== 'undefined' && window.location.origin ? window.location.origin : 'http://localhost:3000';

    this.socket = io(url, {
      transports: ['websocket', 'polling'],
      reconnectionAttempts: 6,
      timeout: 5000
    });

    this.socket.on('connect', () => {
      this.connected = true;
      this.localId = this.socket?.id ?? null;
      this.socket?.emit('room:join', { roomCode: this.roomCode, heroId, levelIndex });
    });

    this.socket.on('connect_error', () => {
      this.connected = false;
    });

    this.socket.on('disconnect', () => {
      this.connected = false;
      this.remotes.clear();
    });

    this.socket.on('room:joined', (data: { id: string; roomCode: string }) => {
      this.localId = data.id;
      this.roomCode = data.roomCode;
    });

    this.socket.on('room:state', (data: { players: RemotePlayerState[] }) => {
      const activeIds = new Set<string>();
      const now = performance.now();
      for (const p of data.players) {
        if (p.id === this.localId) continue;
        activeIds.add(p.id);
        this.remotes.set(p.id, { ...p, lastSeenMs: now });
      }
      for (const id of this.remotes.keys()) {
        if (!activeIds.has(id)) this.remotes.delete(id);
      }
    });

    this.socket.on('player:state', (p: RemotePlayerState) => {
      if (p.id === this.localId) return;
      this.remotes.set(p.id, { ...p, lastSeenMs: performance.now() });
    });

    this.socket.on('player:leave', (data: { id: string }) => {
      this.remotes.delete(data.id);
    });
  }

  public disconnect(): void {
    this.connected = false;
    this.localId = null;
    this.remotes.clear();
    if (this.socket) {
      this.socket.removeAllListeners();
      this.socket.disconnect();
      this.socket = null;
    }
  }

  public broadcastState(state: LocalPlayerBroadcast, nowMs: number): void {
    if (!this.enabled || !this.connected || !this.socket) return;
    // 20 Hz state sync
    if (nowMs - this.lastSendAt < 50) return;
    this.lastSendAt = nowMs;
    this.socket.emit('player:state', state);
  }
}

export const multiplayerClient = new MultiplayerClient();
