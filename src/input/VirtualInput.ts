/**
 * Buttons that do not come from the keyboard: on-screen touch controls and gamepads.
 * Scenes read these next to their keyboard keys, so every device drives the same actions.
 */
export type VButton =
  | 'left'
  | 'right'
  | 'down'
  | 'jump'
  | 'attack'
  | 'q'
  | 'w'
  | 'e'
  | 'r'
  | 'shift'
  | 'interact'
  | 'talent1'
  | 'talent2'
  | 'talent3'
  | 'menu';

export type InputDevice = 'mouse' | 'touch' | 'gamepad';

const STICK_DEADZONE = 0.35;
const AIM_DEADZONE = 0.4;
/** A press nobody read (another scene was active) must not fire seconds later. */
const EDGE_TTL_MS = 300;

/** Standard-mapping gamepad buttons (https://w3c.github.io/gamepad/#remapping). */
const PAD = { A: 0, B: 1, X: 2, Y: 3, LB: 4, RB: 5, LT: 6, RT: 7, SELECT: 8, START: 9, DOWN: 13, LEFT: 14, RIGHT: 15 } as const;

class VirtualInput {
  private touch = new Set<VButton>();
  private pad = new Set<VButton>();
  private held = new Set<VButton>();
  private pressedAt = new Map<VButton, number>();
  private releasedAt = new Map<VButton, number>();
  private padAim: { x: number; y: number } | null = null;
  private lastDevice: InputDevice = 'mouse';

  /** The device used most recently; decides how abilities are aimed and which hints are shown. */
  public get device(): InputDevice {
    return this.lastDevice;
  }

  /** Right-stick direction, when a gamepad is aiming. */
  public get aim(): { x: number; y: number } | null {
    return this.lastDevice === 'gamepad' ? this.padAim : null;
  }

  public noteMouse(): void {
    this.lastDevice = 'mouse';
  }

  public setTouch(button: VButton, down: boolean): void {
    if (down) this.touch.add(button);
    else this.touch.delete(button);
    this.lastDevice = 'touch';
    this.sync();
  }

  public releaseAllTouch(): void {
    this.touch.clear();
    this.sync();
  }

  public isDown(button: VButton): boolean {
    return this.held.has(button);
  }

  /** True once per press. */
  public justDown(button: VButton): boolean {
    return this.consume(this.pressedAt, button);
  }

  /** True once per release. */
  public justUp(button: VButton): boolean {
    return this.consume(this.releasedAt, button);
  }

  private consume(edges: Map<VButton, number>, button: VButton): boolean {
    const at = edges.get(button);
    if (at === undefined) return false;
    edges.delete(button);
    return performance.now() - at <= EDGE_TTL_MS;
  }

  private sync(): void {
    const now = performance.now();
    const next = new Set<VButton>([...this.touch, ...this.pad]);
    for (const b of next) if (!this.held.has(b)) this.pressedAt.set(b, now);
    for (const b of this.held) if (!next.has(b)) this.releasedAt.set(b, now);
    this.held = next;
  }

  /** Reads the first connected gamepad. Call once per frame. */
  public poll(): void {
    const pads = typeof navigator.getGamepads === 'function' ? navigator.getGamepads() : [];
    const gp = Array.from(pads).find((p) => p && p.connected) ?? null;
    if (!gp) {
      if (this.pad.size > 0) {
        this.pad.clear();
        this.padAim = null;
        this.sync();
      }
      return;
    }

    const btn = (i: number): boolean => Boolean(gp.buttons[i]?.pressed) || (gp.buttons[i]?.value ?? 0) > 0.5;
    const axis = (i: number): number => gp.axes[i] ?? 0;
    const next = new Set<VButton>();

    if (axis(0) < -STICK_DEADZONE || btn(PAD.LEFT)) next.add('left');
    if (axis(0) > STICK_DEADZONE || btn(PAD.RIGHT)) next.add('right');
    if (axis(1) > 0.6 || btn(PAD.DOWN)) next.add('down');
    if (btn(PAD.A)) next.add('jump');
    if (btn(PAD.LB)) next.add('q');
    if (btn(PAD.RB)) next.add('w');
    if (btn(PAD.LT)) next.add('e');
    if (btn(PAD.RT)) next.add('r');
    if (btn(PAD.START)) next.add('menu');
    // Holding SELECT turns the face buttons into talent picks.
    if (btn(PAD.SELECT)) {
      if (btn(PAD.X)) next.add('talent1');
      if (btn(PAD.Y)) next.add('talent2');
      if (btn(PAD.B)) next.add('talent3');
    } else {
      if (btn(PAD.X)) next.add('attack');
      if (btn(PAD.Y)) next.add('interact');
      if (btn(PAD.B)) next.add('shift');
    }

    const ax = axis(2);
    const ay = axis(3);
    this.padAim = Math.hypot(ax, ay) > AIM_DEADZONE ? { x: ax, y: ay } : null;
    if (next.size > 0 || this.padAim) this.lastDevice = 'gamepad';

    this.pad = next;
    this.sync();
  }
}

export const virtualInput = new VirtualInput();
