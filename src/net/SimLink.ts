import type { EnemySnap, SimCommand, SimEvent, SimFullState, SimPlayer } from '../sim/protocol';
import { WorldSim } from '../sim/world';
import { multiplayerClient, type FxCall } from './MultiplayerClient';

export interface SimLinkHandlers {
  onEvent: (event: SimEvent) => void;
  onSnapshot: (snaps: EnemySnap[]) => void;
  onFull: (state: SimFullState) => void;
}

/**
 * Where the enemy simulation for the current Act runs. The scene talks to it the same way
 * whether it lives in this browser tab (solo) or on the server (co-op).
 */
export interface SimLink {
  /** True when the simulation runs on the server and positions arrive with network delay. */
  readonly remote: boolean;
  /** The id the simulation uses for the local hero. */
  readonly localId: string;
  update(dtMs: number, player: Omit<SimPlayer, 'id'>): void;
  send(command: SimCommand): void;
  dispose(): void;
}

const HELLO_RETRY_MS = 1500;

class LocalSimLink implements SimLink {
  public readonly remote = false;
  public readonly localId = 'local';
  private world: WorldSim;

  constructor(
    levelIndex: number,
    private handlers: SimLinkHandlers
  ) {
    this.world = new WorldSim(levelIndex);
  }

  public update(dtMs: number, player: Omit<SimPlayer, 'id'>): void {
    this.world.setPlayer({ ...player, id: this.localId });
    this.world.step(dtMs);
    this.flush();
    this.handlers.onSnapshot(this.world.snapshot());
  }

  public send(command: SimCommand): void {
    this.world.command(this.localId, command);
    this.flush();
  }

  private flush(): void {
    for (const event of this.world.drainEvents()) this.handlers.onEvent(event);
  }

  public dispose(): void {}
}

class RemoteSimLink implements SimLink {
  public readonly remote = true;
  public readonly localId: string;
  /** Nothing is applied until the full state arrives, so events are never applied to a stale world. */
  private synced = false;
  private sinceHelloMs = 0;

  constructor(
    private levelIndex: number,
    handlers: SimLinkHandlers,
    onRemoteFx: (fx: FxCall[]) => void
  ) {
    this.localId = multiplayerClient.getLocalId() ?? '';
    multiplayerClient.setHandlers({
      onRemoteFx,
      onSimFull: (lv, state) => {
        if (lv !== this.levelIndex) return;
        this.synced = true;
        handlers.onFull(state);
      },
      onSimEvents: (lv, events) => {
        if (lv !== this.levelIndex || !this.synced) return;
        for (const event of events) handlers.onEvent(event);
      },
      onSimSnapshot: (lv, snaps) => {
        if (lv === this.levelIndex && this.synced) handlers.onSnapshot(snaps);
      }
    });
    multiplayerClient.requestSimState(levelIndex);
  }

  /** The hero's state reaches the server with the regular 20 Hz broadcast; only the handshake is driven here. */
  public update(dtMs: number): void {
    if (this.synced) return;
    this.sinceHelloMs += dtMs;
    if (this.sinceHelloMs >= HELLO_RETRY_MS) {
      this.sinceHelloMs = 0;
      multiplayerClient.requestSimState(this.levelIndex);
    }
  }

  public send(command: SimCommand): void {
    multiplayerClient.sendSimCommand(this.levelIndex, command);
  }

  public dispose(): void {
    multiplayerClient.setHandlers(null);
  }
}

export function createSimLink(
  levelIndex: number,
  handlers: SimLinkHandlers,
  onRemoteFx: (fx: FxCall[]) => void
): SimLink {
  return multiplayerClient.isOnline()
    ? new RemoteSimLink(levelIndex, handlers, onRemoteFx)
    : new LocalSimLink(levelIndex, handlers);
}
