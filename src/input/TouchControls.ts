import { virtualInput, type VButton } from './VirtualInput';

const BUTTONS: Array<{ button: VButton; label: string; name: string; cls: string }> = [
  { button: 'attack', label: 'ATK', name: 'Attack', cls: 'tc-attack' },
  { button: 'jump', label: 'JUMP', name: 'Jump', cls: 'tc-jump' },
  { button: 'shift', label: 'DASH', name: 'Dash', cls: 'tc-dash' },
  { button: 'q', label: 'Q', name: 'Ability Q', cls: 'tc-q' },
  { button: 'w', label: 'W', name: 'Ability W', cls: 'tc-w' },
  { button: 'e', label: 'E', name: 'Ability E', cls: 'tc-e' },
  { button: 'r', label: 'R', name: 'Ultimate R', cls: 'tc-r' },
  { button: 'interact', label: 'F', name: 'Interact', cls: 'tc-use' }
];

/** Phones and tablets: touch is the main pointer, or a touch screen too small for comfortable keys. */
export function wantsTouchControls(): boolean {
  const forced = new URLSearchParams(window.location.search).get('touch');
  if (forced !== null) return forced !== '0';
  if (window.matchMedia('(pointer: coarse)').matches) return true;
  return navigator.maxTouchPoints > 0 && Math.min(window.screen.width, window.screen.height) <= 820;
}

/**
 * On-screen pad and buttons drawn over the canvas as DOM elements, so they stay finger-sized
 * whatever the canvas scale and never fight Phaser for multi-touch.
 */
class TouchControls {
  private root: HTMLElement | null = null;

  /** Builds the overlay once. Safe to call on devices that do not need it: it does nothing there. */
  public install(): void {
    if (this.root || !wantsTouchControls()) return;

    const root = document.createElement('div');
    root.id = 'touch-controls';
    root.hidden = true;
    root.addEventListener('contextmenu', (e) => e.preventDefault());

    root.append(this.buildStick());
    const cluster = document.createElement('div');
    cluster.className = 'tc-cluster';
    for (const spec of BUTTONS) cluster.append(this.buildButton(spec));
    root.append(cluster);
    // iPhone Safari has no element fullscreen.
    if ('requestFullscreen' in document.documentElement) root.append(this.buildFullscreenButton());

    document.body.append(root);
    document.body.classList.add('touch-ui');
    this.root = root;

    // Fingers still down when the tab is hidden never report their release.
    document.addEventListener('visibilitychange', () => {
      if (document.hidden) virtualInput.releaseAllTouch();
    });
  }

  /** Only the game scene needs the controls; menus are tapped directly. */
  public setVisible(visible: boolean): void {
    if (!this.root) return;
    this.root.hidden = !visible;
    if (!visible) virtualInput.releaseAllTouch();
  }

  private buildButton(spec: { button: VButton; label: string; name: string; cls: string }): HTMLElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = `tc-btn ${spec.cls}`;
    el.textContent = spec.label;
    el.setAttribute('aria-label', spec.name);

    const set = (down: boolean): void => {
      el.classList.toggle('is-down', down);
      virtualInput.setTouch(spec.button, down);
    };
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      el.setPointerCapture(e.pointerId);
      set(true);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      el.addEventListener(type, () => set(false));
    }
    return el;
  }

  /** Thumb pad: slide left or right to run, pull down to crouch or drop through ledges. */
  private buildStick(): HTMLElement {
    const pad = document.createElement('div');
    pad.className = 'tc-stick';
    pad.setAttribute('role', 'group');
    pad.setAttribute('aria-label', 'Move');
    const knob = document.createElement('div');
    knob.className = 'tc-knob';
    pad.append(knob);

    let activePointer: number | null = null;
    const apply = (e: PointerEvent | null): void => {
      let nx = 0;
      let ny = 0;
      if (e) {
        const rect = pad.getBoundingClientRect();
        const radius = rect.width / 2;
        nx = Math.max(-1, Math.min(1, (e.clientX - (rect.left + radius)) / radius));
        ny = Math.max(-1, Math.min(1, (e.clientY - (rect.top + radius)) / radius));
      }
      knob.style.translate = `${nx * 34}% ${ny * 34}%`;
      virtualInput.setTouch('left', nx < -0.28);
      virtualInput.setTouch('right', nx > 0.28);
      virtualInput.setTouch('down', ny > 0.55);
    };

    pad.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      activePointer = e.pointerId;
      pad.setPointerCapture(e.pointerId);
      apply(e);
    });
    pad.addEventListener('pointermove', (e) => {
      if (e.pointerId === activePointer) apply(e);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
      pad.addEventListener(type, (e) => {
        if (e.pointerId !== activePointer) return;
        activePointer = null;
        apply(null);
      });
    }
    return pad;
  }

  private buildFullscreenButton(): HTMLElement {
    const el = document.createElement('button');
    el.type = 'button';
    el.className = 'tc-btn tc-fullscreen';
    el.textContent = 'FULL';
    el.setAttribute('aria-label', 'Toggle fullscreen');
    el.addEventListener('click', () => {
      if (document.fullscreenElement) {
        void document.exitFullscreen();
        return;
      }
      void document.documentElement
        .requestFullscreen()
        // Not every browser can lock orientation; landscape is a nicety, not a requirement.
        .then(() => (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> }).lock?.('landscape'))
        .catch(() => undefined);
    });
    return el;
  }
}

export const touchControls = new TouchControls();
