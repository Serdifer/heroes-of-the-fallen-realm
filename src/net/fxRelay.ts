import type { VFXSystem } from '../systems/VFXSystem';
import type { FxCall } from './MultiplayerClient';

/**
 * VFX calls that take only plain values, so they can be sent as-is and replayed by the other clients.
 * spawnAfterimage / spawnLifeStealOrb take live game objects and stay local.
 */
const RELAYED_METHODS = [
  'spawnDamageNumber',
  'spawnFloatingText',
  'spawnSlashArc',
  'spawnSweepSmear',
  'spawnBurst',
  'spawnShockwave',
  'spawnConeBlast',
  'spawnLaserBeam',
  'spawnDirectionalSparks',
  'spawnAttackGlint',
  'spawnImpactRing'
] as const satisfies ReadonlyArray<keyof VFXSystem>;

const RELAYED = new Set<string>(RELAYED_METHODS);

type FxArg = FxCall[1][number];
const isFxArg = (v: unknown): v is FxArg => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean';

/**
 * Wraps a VFXSystem so every relayable effect it spawns is also reported to `sink`.
 * Hand the wrapper to the local hero: allies then see its slashes, bursts and callouts.
 */
export function tapVfx(vfx: VFXSystem, sink: (call: FxCall) => void): VFXSystem {
  return new Proxy(vfx, {
    get(target, prop) {
      const value: unknown = Reflect.get(target, prop, target);
      if (typeof value !== 'function') return value;
      if (typeof prop !== 'string' || !RELAYED.has(prop)) return value.bind(target);
      return (...args: unknown[]) => {
        if (args.every(isFxArg)) sink([prop, args]);
        return value.apply(target, args);
      };
    }
  });
}

/** Plays effects reported by another client. Unknown method names are ignored. */
export function replayFx(vfx: VFXSystem, calls: FxCall[]): void {
  for (const [method, args] of calls) {
    if (!RELAYED.has(method)) continue;
    const fn = vfx[method as (typeof RELAYED_METHODS)[number]] as (...a: FxArg[]) => void;
    fn.apply(vfx, args);
  }
}
