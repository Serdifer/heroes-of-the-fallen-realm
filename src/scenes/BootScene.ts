import Phaser from 'phaser';
import { preloadAssetOverrides, TextureGen } from '../utils/TextureGen';

export class BootScene extends Phaser.Scene {
  constructor() {
    super('BootScene');
  }

  public preload(): void {
    const v = '?v=11';
    // Level 1: Moonlit Ruin Bridge (high-detail 1024x576 1:1 assets)
    this.load.image('bg_moonlit_ruins', '/assets/bg_moonlit_ruins.png');
    this.load.image('bg_moonlit_ruins_wide', '/assets/bg_moonlit_ruins_wide.png?v=14');
    this.load.image('env_bridge_arch', '/assets/env_bridge_arch.png');
    this.load.image('env_moss_wall', `/assets/env_moss_wall.png${v}`);
    this.load.image('env_moss_ledge', '/assets/env_moss_ledge.png');
    this.load.image('env_crystal_lg', '/assets/env_crystal_lg.png');
    this.load.image('env_crystal_sm', '/assets/env_crystal_sm.png');
    this.load.image('env_shrine', '/assets/env_shrine.png');
    this.load.image('env_pillar_col', '/assets/env_pillar_col.png');
    this.load.image('env_portal_l1', '/assets/env_portal_l1.png');

    // Level 2: The Obsidian Sanctum
    this.load.image('bg_obsidian_sanctum_wide', '/assets/bg_obsidian_sanctum_wide.png?v=14');
    this.load.image('l2_bridge_arch', '/assets/l2_bridge_arch.png');
    this.load.image('l2_stone_wall', `/assets/l2_stone_wall.png${v}`);
    this.load.image('l2_stone_ledge', '/assets/l2_stone_ledge.png');
    this.load.image('l2_crystal_lg', '/assets/l2_crystal_lg.png');
    this.load.image('l2_crystal_sm', '/assets/l2_crystal_sm.png');
    this.load.image('l2_shrine', '/assets/l2_shrine.png');
    this.load.image('l2_pillar_col', '/assets/l2_pillar_col.png');
    this.load.image('env_portal_l2', '/assets/env_portal_l2.png');

    // Level 3: The Frozen Spire
    this.load.image('bg_frozen_spire_wide', '/assets/bg_frozen_spire_wide.png?v=14');
    this.load.image('l3_bridge_arch', '/assets/l3_bridge_arch.png');
    this.load.image('l3_stone_wall', `/assets/l3_stone_wall.png${v}`);
    this.load.image('l3_stone_ledge', '/assets/l3_stone_ledge.png');
    this.load.image('l3_crystal_sm', '/assets/l3_crystal_sm.png');
    this.load.image('l3_shrine', '/assets/l3_shrine.png');
    this.load.image('l3_pillar_col', '/assets/l3_pillar_col.png');
    this.load.image('env_portal_l3', '/assets/env_portal_l3.png');

    // Level 4: The Ashen Citadel
    this.load.image('bg_ashen_citadel_wide', '/assets/bg_ashen_citadel_wide.png?v=14');
    this.load.image('l4_bridge_arch', '/assets/l4_bridge_arch.png');
    this.load.image('l4_stone_wall', `/assets/l4_stone_wall.png${v}`);
    this.load.image('l4_stone_ledge', '/assets/l4_stone_ledge.png');
    this.load.image('l4_crystal_sm', '/assets/l4_crystal_sm.png');
    this.load.image('l4_shrine', '/assets/l4_shrine.png');
    this.load.image('l4_pillar_col', '/assets/l4_pillar_col.png');
    this.load.image('env_portal_l4', '/assets/env_portal_l4.png');

    // Level 5 & Level 6: Haunted Crypt & Cursed Spire
    this.load.image('bg_haunted_crypt_wide', `/assets/bg_haunted_crypt_wide.png?v=14`);
    this.load.image('bg_cursed_spire_wide', `/assets/bg_cursed_spire_wide.png?v=14`);
    this.load.image('l5_stone_wall', '/assets/l5_stone_wall.png?v=15');
    this.load.image('l5_stone_ledge', '/assets/l5_stone_ledge.png?v=15');
    this.load.image('l5_bridge_arch', '/assets/l5_bridge_arch.png?v=16');
    this.load.image('l5_pillar_col', '/assets/l5_pillar_col.png?v=16');
    this.load.image('l5_shrine', '/assets/l5_shrine.png?v=16');
    this.load.image('env_portal_l5', '/assets/env_portal_l5.png?v=16');
    this.load.image('l5_crystal_sm', '/assets/l5_crystal_sm.png?v=16');
    this.load.image('l6_stone_wall', '/assets/l6_stone_wall.png?v=15');
    this.load.image('l6_stone_ledge', '/assets/l6_stone_ledge.png?v=15');
    this.load.image('l6_bridge_arch', '/assets/l6_bridge_arch.png?v=16');
    this.load.image('l6_pillar_col', '/assets/l6_pillar_col.png?v=16');
    this.load.image('l6_shrine', '/assets/l6_shrine.png?v=16');
    this.load.image('env_portal_l6', '/assets/env_portal_l6.png?v=16');
    this.load.image('l6_crystal_sm', '/assets/l6_crystal_sm.png?v=16');

    // Phase 2 World Landmarks, Hazards & Pickups (override procedural fallbacks)
    this.load.image('prop_banner', '/assets/prop_banner.png?v=16');
    this.load.image('prop_brazier', '/assets/prop_brazier.png?v=16');
    this.load.image('prop_obelisk', '/assets/prop_obelisk.png?v=16');
    this.load.image('env_spikes', '/assets/env_spikes.png?v=16');
    this.load.image('item_hp_potion', '/assets/item_hp_potion.png?v=16');
    this.load.spritesheet('fx_brazier_flame_sheet', '/assets/fx_brazier_flame_sheet.png?v=16', {
      frameWidth: 28,
      frameHeight: 36
    });

    // Hand-crafted 16-bit deep sub-floor masonry tiles (chunky 256x256, override procedural fallbacks)
    this.load.image('tile_stone_deep', `/assets/tile_stone_deep.png${v}`);
    this.load.image('tile_deep_l1', `/assets/tile_deep_l1.png${v}`);
    this.load.image('tile_deep_l2', `/assets/tile_deep_l2.png${v}`);
    this.load.image('tile_deep_l3', `/assets/tile_deep_l3.png${v}`);
    this.load.image('tile_deep_l4', `/assets/tile_deep_l4.png${v}`);
    this.load.image('tile_deep_l5', `/assets/tile_deep_l5.png${v}`);
    this.load.image('tile_deep_l6', `/assets/tile_deep_l6.png${v}`);

    // Hand-crafted moving & crumbling platforms, rune switches & crystal cache (override procedural fallbacks)
    this.load.image('env_moving_plat', `/assets/env_moving_plat.png${v}`);
    this.load.image('env_crumble_plat', `/assets/env_crumble_plat.png${v}`);
    this.load.image('env_rune_switch_off', `/assets/env_rune_switch_off.png${v}`);
    this.load.image('env_rune_switch_on', `/assets/env_rune_switch_on.png${v}`);
    this.load.image('env_crystal_cache', `/assets/env_crystal_cache.png${v}`);
    this.load.image('env_rune_gate', `/assets/env_rune_gate.png?v=12`);

    // Hero Portraits (Nano Banana processed 48x48)
    this.load.image('hud_portrait_normal', '/assets/hud_portrait_normal.png');
    this.load.image('hud_portrait_demon', '/assets/hud_portrait_demon.png');
    this.load.image('hud_portrait_frost', '/assets/hud_portrait_frost.png');
    this.load.image('hud_portrait_stone', '/assets/hud_portrait_stone.png');
    this.load.image('hud_portrait_archer', '/assets/hud_portrait_archer.png');
    this.load.image('hud_portrait_ranger', '/assets/hud_portrait_ranger.png');
    this.load.image('icon_dive', '/assets/icon_dive.png');
    this.load.image('icon_slash', '/assets/icon_slash.png');
    this.load.image('icon_evade', '/assets/icon_evade.png');
    this.load.image('icon_demon', '/assets/icon_demon.png');
    this.load.image('fx_slash_arc', '/assets/fx_slash_arc.png');

    // Hero 2-5 Ability Icons (Gemini 16-bit 34x34 beveled frames, override HeroSpritesGen fallbacks)
    this.load.image('icon_frost_q', '/assets/icon_frost_q.png?v=15');
    this.load.image('icon_frost_w', '/assets/icon_frost_w.png?v=15');
    this.load.image('icon_frost_e', '/assets/icon_frost_e.png?v=15');
    this.load.image('icon_frost_r', '/assets/icon_frost_r.png?v=15');
    this.load.image('icon_frost_r2', '/assets/icon_frost_r2.png?v=15');
    this.load.image('icon_frost_shift', '/assets/icon_frost_shift.png?v=15');
    this.load.image('icon_stone_q', '/assets/icon_stone_q.png?v=15');
    this.load.image('icon_stone_w', '/assets/icon_stone_w.png?v=15');
    this.load.image('icon_stone_e', '/assets/icon_stone_e.png?v=15');
    this.load.image('icon_stone_r', '/assets/icon_stone_r.png?v=15');
    this.load.image('icon_stone_r2', '/assets/icon_stone_r2.png?v=15');
    this.load.image('icon_stone_shift', '/assets/icon_stone_shift.png?v=15');
    this.load.image('icon_archer_q', '/assets/icon_archer_q.png?v=15');
    this.load.image('icon_archer_w', '/assets/icon_archer_w.png?v=15');
    this.load.image('icon_archer_e', '/assets/icon_archer_e.png?v=15');
    this.load.image('icon_archer_r', '/assets/icon_archer_r.png?v=15');
    this.load.image('icon_archer_r2', '/assets/icon_archer_r2.png?v=15');
    this.load.image('icon_archer_shift', '/assets/icon_archer_shift.png?v=15');
    this.load.image('icon_ranger_q', '/assets/icon_ranger_q.png?v=15');
    this.load.image('icon_ranger_w', '/assets/icon_ranger_w.png?v=15');
    this.load.image('icon_ranger_e', '/assets/icon_ranger_e.png?v=15');
    this.load.image('icon_ranger_r', '/assets/icon_ranger_r.png?v=15');
    this.load.image('icon_ranger_r2', '/assets/icon_ranger_r2.png?v=15');
    this.load.image('icon_ranger_shift', '/assets/icon_ranger_shift.png?v=15');

    // Hero Signature Ability FX & Summons (Gemini 16-bit sheets override HeroSpritesGen fallbacks)
    this.load.image('fx_hyperion_ship', '/assets/fx_hyperion_ship.png?v=15');
    this.load.image('fx_storm_hammer', '/assets/fx_storm_hammer.png?v=15');
    this.load.spritesheet('fx_water_elem_sheet', '/assets/fx_water_elem_sheet.png?v=15', {
      frameWidth: 72,
      frameHeight: 80
    });
    this.load.spritesheet('fx_banshee_sheet', '/assets/fx_banshee_sheet.png?v=15', {
      frameWidth: 76,
      frameHeight: 48
    });
    this.load.spritesheet('fx_shadow_beast_sheet', '/assets/fx_shadow_beast_sheet.png?v=15', {
      frameWidth: 88,
      frameHeight: 68
    });
    this.load.spritesheet('fx_haymaker_fist_sheet', '/assets/fx_haymaker_fist_sheet.png?v=15', {
      frameWidth: 96,
      frameHeight: 72
    });

    // Phase 2 Shadow Hunter, Frost, Stone, Archer, Ranger, Enemy & Boss FX
    this.load.image('icon_hunt', '/assets/icon_hunt.png?v=16');
    this.load.image('fx_hunt_reticle', '/assets/fx_hunt_reticle.png?v=16');
    this.load.image('fx_sweep_smear', '/assets/fx_sweep_smear.png?v=16');
    this.load.spritesheet('fx_sweep_smear_sheet', '/assets/fx_sweep_smear_sheet.png?v=16', {
      frameWidth: 132,
      frameHeight: 68
    });
    this.load.image('fx_evasion_ring', '/assets/fx_evasion_ring.png?v=16');
    this.load.spritesheet('fx_evasion_ring_sheet', '/assets/fx_evasion_ring_sheet.png?v=16', {
      frameWidth: 80,
      frameHeight: 80
    });
    this.load.image('fx_frost_bolt', '/assets/fx_frost_bolt.png?v=16');
    this.load.image('fx_frost_lance', '/assets/fx_frost_lance.png?v=16');
    this.load.image('fx_blizzard_shard', '/assets/fx_blizzard_shard.png?v=16');
    this.load.image('fx_cone_cold', '/assets/fx_cone_cold.png?v=16');
    this.load.spritesheet('fx_cone_cold_sheet', '/assets/fx_cone_cold_sheet.png?v=16', {
      frameWidth: 140,
      frameHeight: 104
    });
    this.load.spritesheet('fx_ring_frost_sheet', '/assets/fx_ring_frost_sheet.png?v=16', {
      frameWidth: 128,
      frameHeight: 92
    });
    this.load.image('fx_hammer_arc', '/assets/fx_hammer_arc.png?v=16');
    this.load.spritesheet('fx_hammer_arc_sheet', '/assets/fx_hammer_arc_sheet.png?v=16', {
      frameWidth: 96,
      frameHeight: 104
    });
    this.load.image('fx_ground_crack', '/assets/fx_ground_crack.png?v=16');
    this.load.image('fx_shockwave', '/assets/fx_shockwave.png?v=16');
    this.load.spritesheet('fx_shockwave_sheet', '/assets/fx_shockwave_sheet.png?v=16', {
      frameWidth: 112,
      frameHeight: 48
    });
    this.load.image('fx_violet_bolt', '/assets/fx_violet_bolt.png?v=16');
    this.load.image('fx_hungering_arrow', '/assets/fx_hungering_arrow.png?v=16');
    this.load.image('fx_caltrop', '/assets/fx_caltrop.png?v=16');
    this.load.image('fx_plasma_round', '/assets/fx_plasma_round.png?v=16');
    this.load.image('fx_pepper_round', '/assets/fx_pepper_round.png?v=16');
    this.load.image('fx_penetrating_round', '/assets/fx_penetrating_round.png?v=16');
    this.load.image('fx_wisp_bolt', '/assets/fx_wisp_bolt.png?v=16');
    this.load.image('fx_fireball', '/assets/fx_fireball.png?v=16');
    this.load.image('fx_icicle', '/assets/fx_icicle.png?v=16');
    this.load.image('fx_mortar_orb', '/assets/fx_mortar_orb.png?v=16');
    this.load.image('fx_lava_pool', '/assets/fx_lava_pool.png?v=16');
    this.load.image('fx_grave_spike', '/assets/fx_grave_spike.png?v=16');
    this.load.image('fx_reaping_wave', '/assets/fx_reaping_wave.png?v=16');
    this.load.image('fx_curse_pillar', '/assets/fx_curse_pillar.png?v=16');
    this.load.image('fx_tribute_rune', '/assets/fx_tribute_rune.png?v=16');
    this.load.image('fx_feather_hazard', '/assets/fx_feather_hazard.png?v=16');
    this.load.image('fx_shadow_raven', '/assets/fx_shadow_raven.png?v=16');

    // High-detail 1:1 Spritesheets — All 5 Heroes
    this.load.spritesheet('shadow_hunter', '/assets/shadow_hunter_sheet.png?v=18', {
      frameWidth: 152,
      frameHeight: 118
    });
    this.load.spritesheet('shadow_hunter_demon', '/assets/shadow_hunter_demon_sheet.png?v=17', {
      frameWidth: 156,
      frameHeight: 136
    });
    this.load.spritesheet('frost_sorceress', '/assets/frost_sorceress_sheet.png?v=16', {
      frameWidth: 116,
      frameHeight: 118
    });
    this.load.spritesheet('stone_guardian', '/assets/stone_guardian_sheet.png?v=16', {
      frameWidth: 116,
      frameHeight: 118
    });
    this.load.spritesheet('demon_archer', '/assets/demon_archer_sheet.png?v=16', {
      frameWidth: 116,
      frameHeight: 118
    });
    this.load.spritesheet('tactical_ranger', '/assets/tactical_ranger_sheet.png?v=16', {
      frameWidth: 116,
      frameHeight: 118
    });

    // Enemy & Custom Boss Spritesheets
    this.load.spritesheet('enemy_sentinel', '/assets/enemy_sentinel_sheet.png?v=19', {
      frameWidth: 100,
      frameHeight: 108
    });
    this.load.spritesheet('enemy_crawler', '/assets/enemy_crawler_sheet.png', {
      frameWidth: 76,
      frameHeight: 48
    });
    this.load.spritesheet('enemy_wisp', '/assets/enemy_wisp_sheet.png', {
      frameWidth: 74,
      frameHeight: 62
    });
    this.load.spritesheet('enemy_assassin', '/assets/enemy_assassin_sheet.png', {
      frameWidth: 88,
      frameHeight: 82
    });
    this.load.spritesheet('enemy_mage', '/assets/enemy_mage_sheet.png', {
      frameWidth: 88,
      frameHeight: 90
    });
    this.load.spritesheet('enemy_knight', '/assets/enemy_knight_sheet.png', {
      frameWidth: 112,
      frameHeight: 100
    });
    this.load.spritesheet('enemy_imp', '/assets/enemy_imp_sheet.png', {
      frameWidth: 80,
      frameHeight: 68
    });
    this.load.spritesheet('enemy_skeleton', '/assets/enemy_skeleton_sheet.png?v=10', {
      frameWidth: 88,
      frameHeight: 82
    });
    this.load.spritesheet('enemy_glacial_goliath', '/assets/enemy_glacial_goliath_sheet.png?v=15', {
      frameWidth: 116,
      frameHeight: 104
    });
    this.load.spritesheet('enemy_void_lancer', '/assets/enemy_void_lancer_sheet.png?v=15', {
      frameWidth: 112,
      frameHeight: 88
    });
    this.load.spritesheet('enemy_cryo_seer', '/assets/enemy_cryo_seer_sheet.png?v=15', {
      frameWidth: 96,
      frameHeight: 92
    });
    this.load.spritesheet('enemy_ember_pyro', '/assets/enemy_ember_pyro_sheet.png?v=15', {
      frameWidth: 96,
      frameHeight: 92
    });
    this.load.spritesheet('boss_malakor', '/assets/boss_malakor_sheet.png?v=10', {
      frameWidth: 148,
      frameHeight: 136
    });
    this.load.spritesheet('boss_vexara', '/assets/boss_vexara_sheet.png?v=10', {
      frameWidth: 148,
      frameHeight: 136
    });
    this.load.spritesheet('boss_ignis', '/assets/boss_ignis_sheet.png?v=10', {
      frameWidth: 148,
      frameHeight: 136
    });
    // Nano Banana 4-frame sheets override the procedural BossSpritesGen keys seamlessly
    this.load.spritesheet('boss_infernal_behemoth', '/assets/boss_infernal_behemoth_sheet.png?v=10', {
      frameWidth: 160,
      frameHeight: 136
    });
    this.load.spritesheet('boss_grave_keeper', '/assets/boss_grave_keeper_sheet.png?v=10', {
      frameWidth: 128,
      frameHeight: 124
    });
    this.load.spritesheet('boss_raven_lord', '/assets/boss_raven_lord_sheet.png?v=10', {
      frameWidth: 168,
      frameHeight: 138
    });
    this.load.spritesheet('boss_kargath', '/assets/boss_kargath_sheet.png?v=10', {
      frameWidth: 152,
      frameHeight: 136
    });
    this.load.spritesheet('boss_webweaver_queen', '/assets/boss_webweaver_queen_sheet.png?v=10', {
      frameWidth: 152,
      frameHeight: 116
    });
    this.load.spritesheet('boss_garden_terror', '/assets/boss_garden_terror_sheet.png?v=10', {
      frameWidth: 148,
      frameHeight: 136
    });
    this.load.spritesheet('boss_sun_guardian', '/assets/boss_sun_guardian_sheet.png?v=10', {
      frameWidth: 132,
      frameHeight: 124
    });

    this.load.audio('vo_not_prepared', '/assets/you_are_not_prepared.mp3');

    preloadAssetOverrides(this);
  }

  public create(): void {
    TextureGen.generateAll(this);
    this.registerAnimations();
    this.scene.start('TitleScene');
  }

  private registerAnimations(): void {
    const createAnim = (key: string, texture: string, frames: number[], frameRate: number, repeat = -1): void => {
      if (this.anims.exists(key)) return;
      this.anims.create({
        key,
        frames: frames.map((frame) => ({ key: texture, frame })),
        frameRate,
        repeat
      });
    };

    createAnim('sh_idle', 'shadow_hunter', [0], 4, -1);
    createAnim('sh_run', 'shadow_hunter', [1, 2, 3, 4], 9, -1);
    createAnim('sh_jump', 'shadow_hunter', [5], 6, 0);
    createAnim('sh_fall', 'shadow_hunter', [6], 6, -1);
    createAnim('sh_dive', 'shadow_hunter', [7], 12, -1);
    createAnim('sh_attack_right', 'shadow_hunter', [8, 9, 10], 9, 0);
    createAnim('sh_attack_left', 'shadow_hunter', [11, 12, 13], 9, 0);
    createAnim('sh_dash', 'shadow_hunter', [14], 12, 0);
    createAnim('sh_hunt', 'shadow_hunter', [15], 12, -1);
    createAnim('sh_hurt', 'shadow_hunter', [6], 8, 0);

    createAnim('demon_idle', 'shadow_hunter_demon', [0], 4, -1);
    createAnim('demon_run', 'shadow_hunter_demon', [1, 2, 3, 4], 7, -1);
    createAnim('demon_jump', 'shadow_hunter_demon', [5], 6, 0);
    createAnim('demon_fall', 'shadow_hunter_demon', [5], 6, -1);
    createAnim('demon_attack_right', 'shadow_hunter_demon', [7, 8, 9], 9, 0);
    createAnim('demon_attack_left', 'shadow_hunter_demon', [10, 11, 12], 9, 0);
    createAnim('demon_dive', 'shadow_hunter_demon', [5], 10, -1);
    createAnim('demon_dash', 'shadow_hunter_demon', [1], 10, 0);
    createAnim('demon_hunt', 'shadow_hunter_demon', [1], 10, -1);
    createAnim('demon_hurt', 'shadow_hunter_demon', [0], 8, 0);

    // Hero 2: The Frost Sorceress (10-frame sheet: 0-5 core + 6-9 Q/W/E/SHIFT)
    createAnim('fs_idle', 'frost_sorceress', [0], 4, -1);
    createAnim('fs_run', 'frost_sorceress', [1, 2], 8, -1);
    createAnim('fs_jump', 'frost_sorceress', [3], 6, 0);
    createAnim('fs_fall', 'frost_sorceress', [3], 6, -1);
    createAnim('fs_cast', 'frost_sorceress', [4, 5, 5, 0], 13, 0);
    createAnim('fs_q', 'frost_sorceress', [6, 6, 0], 10, 0);
    createAnim('fs_w', 'frost_sorceress', [7, 7, 0], 8, 0);
    createAnim('fs_e', 'frost_sorceress', [8, 8, 0], 10, 0);
    createAnim('fs_shift', 'frost_sorceress', [9], 10, -1);
    createAnim('fs_hurt', 'frost_sorceress', [3], 8, 0);

    // Hero 3: The Stone Guardian (10-frame sheet: 0-5 core + 6-9 Q/W/E/SHIFT)
    createAnim('sg_idle', 'stone_guardian', [0], 4, -1);
    createAnim('sg_run', 'stone_guardian', [1, 2], 8, -1);
    createAnim('sg_jump', 'stone_guardian', [3], 6, 0);
    createAnim('sg_fall', 'stone_guardian', [3], 6, -1);
    createAnim('sg_attack', 'stone_guardian', [4, 5, 5, 0], 12, 0);
    createAnim('sg_q', 'stone_guardian', [6, 6, 0], 10, 0);
    createAnim('sg_w', 'stone_guardian', [7, 7, 0], 8, 0);
    createAnim('sg_e', 'stone_guardian', [8], 10, -1);
    createAnim('sg_shift', 'stone_guardian', [9], 10, -1);
    createAnim('sg_hurt', 'stone_guardian', [1], 8, 0);

    // Hero 4: The Demon Archer (10-frame sheet: 0-5 core + 6-9 Q/W/E/R)
    createAnim('da_idle', 'demon_archer', [0], 4, -1);
    createAnim('da_run', 'demon_archer', [1, 2], 10, -1);
    createAnim('da_jump', 'demon_archer', [3], 6, 0);
    createAnim('da_fall', 'demon_archer', [3], 6, -1);
    createAnim('da_shoot', 'demon_archer', [4, 5, 5, 0], 14, 0);
    createAnim('da_q', 'demon_archer', [6, 6, 0], 10, 0);
    createAnim('da_w', 'demon_archer', [7, 7, 0], 10, 0);
    createAnim('da_vault', 'demon_archer', [8], 12, -1);
    createAnim('da_strafe', 'demon_archer', [9, 5], 12, -1);
    createAnim('da_hurt', 'demon_archer', [1], 8, 0);

    // Hero 5: The Tactical Ranger (10-frame sheet: 0-5 core + 6-9 Q/W/E/SHIFT)
    createAnim('tr_idle', 'tactical_ranger', [0], 4, -1);
    createAnim('tr_run', 'tactical_ranger', [1, 2], 9, -1);
    createAnim('tr_jump', 'tactical_ranger', [3], 6, 0);
    createAnim('tr_fall', 'tactical_ranger', [3], 6, -1);
    createAnim('tr_shoot', 'tactical_ranger', [4, 5, 5, 0], 14, 0);
    createAnim('tr_q', 'tactical_ranger', [6, 6, 0], 10, 0);
    createAnim('tr_w', 'tactical_ranger', [7, 7, 0], 8, 0);
    createAnim('tr_e', 'tactical_ranger', [8, 8, 0], 8, 0);
    createAnim('tr_slide', 'tactical_ranger', [9], 10, -1);
    createAnim('tr_hurt', 'tactical_ranger', [1], 8, 0);

    // New Enemy & Custom Boss Rigs
    createAnim('assassin_walk', 'enemy_assassin', [0], 6, -1);
    createAnim('assassin_windup', 'enemy_assassin', [1], 6, -1);
    createAnim('assassin_attack', 'enemy_assassin', [2], 10, 0);
    createAnim('assassin_hurt', 'enemy_assassin', [1], 8, 0);

    createAnim('mage_walk', 'enemy_mage', [0, 1], 5, -1);
    createAnim('mage_windup', 'enemy_mage', [1], 6, -1);
    createAnim('mage_attack', 'enemy_mage', [2], 8, 0);
    createAnim('mage_hurt', 'enemy_mage', [0], 8, 0);

    createAnim('knight_walk', 'enemy_knight', [0], 4, -1);
    createAnim('knight_windup', 'enemy_knight', [1], 6, -1);
    createAnim('knight_attack', 'enemy_knight', [2], 8, 0);
    createAnim('knight_hurt', 'enemy_knight', [0], 8, 0);

    createAnim('imp_walk', 'enemy_imp', [0, 1], 7, -1);
    createAnim('imp_windup', 'enemy_imp', [1], 8, -1);
    createAnim('imp_attack', 'enemy_imp', [2], 10, 0);
    createAnim('imp_hurt', 'enemy_imp', [0], 8, 0);

    createAnim('skeleton_walk', 'enemy_skeleton', [0], 6, -1);
    createAnim('skeleton_windup', 'enemy_skeleton', [1], 6, -1);
    createAnim('skeleton_attack', 'enemy_skeleton', [2], 10, 0);
    createAnim('skeleton_hurt', 'enemy_skeleton', [0], 8, 0);

    createAnim('goliath_walk', 'enemy_glacial_goliath', [0, 1], 6, -1);
    createAnim('goliath_windup', 'enemy_glacial_goliath', [2], 6, -1);
    createAnim('goliath_attack', 'enemy_glacial_goliath', [3], 8, 0);
    createAnim('goliath_hurt', 'enemy_glacial_goliath', [2], 8, 0);

    createAnim('lancer_walk', 'enemy_void_lancer', [0, 1], 9, -1);
    createAnim('lancer_windup', 'enemy_void_lancer', [2], 6, -1);
    createAnim('lancer_attack', 'enemy_void_lancer', [3], 10, 0);
    createAnim('lancer_hurt', 'enemy_void_lancer', [2], 8, 0);

    createAnim('cryoseer_walk', 'enemy_cryo_seer', [0, 1], 5, -1);
    createAnim('cryoseer_windup', 'enemy_cryo_seer', [2], 6, -1);
    createAnim('cryoseer_attack', 'enemy_cryo_seer', [3], 8, 0);
    createAnim('cryoseer_hurt', 'enemy_cryo_seer', [0], 8, 0);

    createAnim('emberpyro_walk', 'enemy_ember_pyro', [0, 1], 5, -1);
    createAnim('emberpyro_windup', 'enemy_ember_pyro', [2], 6, -1);
    createAnim('emberpyro_attack', 'enemy_ember_pyro', [3], 8, 0);
    createAnim('emberpyro_hurt', 'enemy_ember_pyro', [0], 8, 0);

    createAnim('malakor_walk', 'boss_malakor', [0], 4, -1);
    createAnim('malakor_windup', 'boss_malakor', [1], 6, -1);
    createAnim('malakor_attack', 'boss_malakor', [2], 8, 0);
    createAnim('malakor_hurt', 'boss_malakor', [0], 8, 0);

    createAnim('ignis_walk', 'boss_ignis', [0], 4, -1);
    createAnim('ignis_windup', 'boss_ignis', [1], 6, -1);
    createAnim('ignis_attack', 'boss_ignis', [2], 8, 0);
    createAnim('ignis_hurt', 'boss_ignis', [0], 8, 0);

    // Nano Banana & Procedural Boss Rigs
    createAnim('vexara_walk', 'boss_vexara', [0], 4, -1);
    createAnim('vexara_windup', 'boss_vexara', [1], 6, -1);
    createAnim('vexara_attack', 'boss_vexara', [2], 8, 0);
    createAnim('vexara_hurt', 'boss_vexara', [3], 8, 0);

    createAnim('behemoth_walk', 'boss_infernal_behemoth', [0], 4, -1);
    createAnim('behemoth_windup', 'boss_infernal_behemoth', [1], 6, -1);
    createAnim('behemoth_attack', 'boss_infernal_behemoth', [2], 8, 0);
    createAnim('behemoth_hurt', 'boss_infernal_behemoth', [3], 8, 0);

    createAnim('gravekeeper_walk', 'boss_grave_keeper', [0], 4, -1);
    createAnim('gravekeeper_windup', 'boss_grave_keeper', [1], 6, -1);
    createAnim('gravekeeper_attack', 'boss_grave_keeper', [2], 8, 0);
    createAnim('gravekeeper_hurt', 'boss_grave_keeper', [3], 8, 0);

    createAnim('ravenlord_walk', 'boss_raven_lord', [0], 4, -1);
    createAnim('ravenlord_windup', 'boss_raven_lord', [1], 6, -1);
    createAnim('ravenlord_attack', 'boss_raven_lord', [2], 8, 0);
    createAnim('ravenlord_hurt', 'boss_raven_lord', [3], 8, 0);

    createAnim('kargath_walk', 'boss_kargath', [0], 4, -1);
    createAnim('kargath_windup', 'boss_kargath', [1], 6, -1);
    createAnim('kargath_attack', 'boss_kargath', [2], 8, 0);
    createAnim('kargath_hurt', 'boss_kargath', [3], 8, 0);

    createAnim('webweaver_walk', 'boss_webweaver_queen', [0], 4, -1);
    createAnim('webweaver_windup', 'boss_webweaver_queen', [1], 6, -1);
    createAnim('webweaver_attack', 'boss_webweaver_queen', [2], 8, 0);
    createAnim('webweaver_hurt', 'boss_webweaver_queen', [3], 8, 0);

    createAnim('gardenterror_walk', 'boss_garden_terror', [0], 4, -1);
    createAnim('gardenterror_windup', 'boss_garden_terror', [1], 6, -1);
    createAnim('gardenterror_attack', 'boss_garden_terror', [2], 8, 0);
    createAnim('gardenterror_hurt', 'boss_garden_terror', [3], 8, 0);

    createAnim('sunguardian_walk', 'boss_sun_guardian', [0], 4, -1);
    createAnim('sunguardian_windup', 'boss_sun_guardian', [1], 6, -1);
    createAnim('sunguardian_attack', 'boss_sun_guardian', [2], 8, 0);
    createAnim('sunguardian_hurt', 'boss_sun_guardian', [3], 8, 0);

    createAnim('sentinel_walk', 'enemy_sentinel', [0], 4, -1);
    createAnim('sentinel_windup', 'enemy_sentinel', [1], 6, -1);
    createAnim('sentinel_slam', 'enemy_sentinel', [2], 8, 0);
    createAnim('sentinel_hurt', 'enemy_sentinel', [0], 8, 0);

    createAnim('crawler_walk', 'enemy_crawler', [0, 1], 8, -1);
    createAnim('crawler_windup', 'enemy_crawler', [0], 8, -1);
    createAnim('crawler_lunge', 'enemy_crawler', [2], 10, 0);
    createAnim('crawler_hurt', 'enemy_crawler', [0], 8, 0);

    createAnim('wisp_float', 'enemy_wisp', [0, 1], 6, -1);
    createAnim('wisp_charge', 'enemy_wisp', [1, 2], 10, -1);
    createAnim('wisp_cast', 'enemy_wisp', [2], 8, 0);
    createAnim('wisp_hurt', 'enemy_wisp', [0], 8, 0);

    // Animated 4-frame Hero Ability FX Spritesheets
    createAnim('fx_water_elem_anim', 'fx_water_elem_sheet', [0, 1, 2, 3], 9, -1);
    createAnim('fx_shadow_beast_anim', 'fx_shadow_beast_sheet', [0, 1, 2, 3], 14, -1);
    createAnim('fx_banshee_anim', 'fx_banshee_sheet', [0, 1, 2, 3], 14, -1);
    createAnim('fx_haymaker_anim', 'fx_haymaker_fist_sheet', [0, 1, 2, 3], 14, 0);
    createAnim('fx_ring_frost_anim', 'fx_ring_frost_sheet', [0, 1, 2, 3], 12, 0);
    createAnim('fx_brazier_flame_anim', 'fx_brazier_flame_sheet', [0, 1, 2, 3], 10, -1);
    createAnim('fx_cone_cold_anim', 'fx_cone_cold_sheet', [0, 1, 2, 3], 14, 0);
    createAnim('fx_sweep_smear_anim', 'fx_sweep_smear_sheet', [0, 1, 2, 3], 16, 0);
    createAnim('fx_evasion_ring_anim', 'fx_evasion_ring_sheet', [0, 1, 2, 3], 12, -1);
    createAnim('fx_hammer_arc_anim', 'fx_hammer_arc_sheet', [0, 1, 2, 3], 16, 0);
    createAnim('fx_shockwave_anim', 'fx_shockwave_sheet', [0, 1, 2, 3], 16, 0);
  }
}
