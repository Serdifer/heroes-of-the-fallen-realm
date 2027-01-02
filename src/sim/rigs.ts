import type { BossVariant, EnemyArchetype, EnemyType } from '../types/game';

/**
 * Sprite sheet + hitbox metrics for every enemy look. Shared by the simulation (which needs the
 * foot offset and body width) and by the client view (which needs the texture and animations).
 */
export interface Rig {
  texKey: string;
  walkAnim: string;
  windupAnim: string;
  attackAnim: string;
  hurtAnim: string;
  /** Distance from the sprite centre down to the feet, in unscaled pixels. 0 for floating enemies. */
  footOffset: number;
  bodyW: number;
  bodyH: number;
  offX: number;
  offY: number;
  /** Set for boss art, which ships at its own scale. */
  bossScale?: number;
}

function rig(
  texKey: string,
  anims: [walk: string, windup: string, attack: string, hurt: string],
  footOffset: number,
  bodyW: number,
  bodyH: number,
  offX: number,
  offY: number,
  bossScale?: number
): Rig {
  const [walkAnim, windupAnim, attackAnim, hurtAnim] = anims;
  return { texKey, walkAnim, windupAnim, attackAnim, hurtAnim, footOffset, bodyW, bodyH, offX, offY, bossScale };
}

const std = (p: string): [string, string, string, string] => [`${p}_walk`, `${p}_windup`, `${p}_attack`, `${p}_hurt`];

const BOSS_RIGS: Record<BossVariant, Rig> = {
  bridge_warden: rig('boss_kargath', std('kargath'), 64, 72, 98, 40, 34, 2.0),
  obsidian_overlord: rig('boss_malakor', std('malakor'), 64, 54, 96, 47, 36, 1.98),
  glacial_archon: rig('boss_vexara', std('vexara'), 62, 56, 102, 46, 18, 2.0),
  infernal_behemoth: rig('boss_infernal_behemoth', std('behemoth'), 64, 80, 98, 40, 34, 2.0),
  grave_keeper: rig('boss_grave_keeper', std('gravekeeper'), 60, 52, 100, 38, 20, 1.98),
  raven_lord: rig('boss_raven_lord', std('ravenlord'), 65, 46, 108, 61, 26, 1.95),
  webweaver_queen: rig('boss_webweaver_queen', std('webweaver'), 54, 92, 74, 30, 36, 1.98),
  garden_terror: rig('boss_garden_terror', std('gardenterror'), 64, 72, 100, 38, 32, 1.98),
  sun_temple_guardian: rig('boss_sun_guardian', std('sunguardian'), 60, 58, 88, 37, 24, 1.98)
};

const KNIGHT = rig('enemy_knight', std('knight'), 47, 44, 76, 34, 21);
const IMP = rig('enemy_imp', std('imp'), 31, 36, 48, 22, 17);

const ARCHETYPE_RIGS: Partial<Record<EnemyArchetype, Rig>> = {
  glacial_goliath: rig('enemy_glacial_goliath', std('goliath'), 48, 54, 82, 31, 18),
  void_lancer: rig('enemy_void_lancer', std('lancer'), 40, 38, 62, 37, 22),
  cryo_seer: rig('enemy_cryo_seer', std('cryoseer'), 0, 38, 62, 29, 15),
  ember_pyromancer: rig('enemy_ember_pyro', std('emberpyro'), 0, 38, 62, 29, 15),
  shadow_stalker: rig('enemy_assassin', std('assassin'), 38, 36, 60, 26, 19),
  crypt_skeleton: rig('enemy_skeleton', std('skeleton'), 38, 34, 58, 27, 21),
  blood_acolyte: rig('enemy_mage', std('mage'), 0, 36, 58, 26, 16),
  obsidian_bulwark: KNIGHT,
  frost_knight: KNIGHT,
  infernal_knight: KNIGHT,
  frost_hopper: IMP,
  cinder_imp: IMP
};

const TYPE_RIGS: Record<EnemyType, Rig> = {
  crawler: rig('enemy_crawler', ['crawler_walk', 'crawler_windup', 'crawler_lunge', 'crawler_hurt'], 21, 48, 32, 14, 13),
  wisp: rig('enemy_wisp', ['wisp_float', 'wisp_charge', 'wisp_cast', 'wisp_hurt'], 0, 34, 40, 20, 11),
  sentinel: rig('enemy_sentinel', ['sentinel_walk', 'sentinel_windup', 'sentinel_slam', 'sentinel_hurt'], 51, 46, 74, 27, 31)
};

export function resolveRig(type: EnemyType, archetype: EnemyArchetype, bossVariant: BossVariant | null): Rig {
  if (bossVariant) return BOSS_RIGS[bossVariant];
  return ARCHETYPE_RIGS[archetype] ?? TYPE_RIGS[type];
}
