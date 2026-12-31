import type { EnemyType, HeroId, TalentTierDef } from '../types/game';

export const XP_PER_ENEMY: Record<EnemyType, number> = {
  crawler: 45,
  wisp: 55,
  sentinel: 110
};

export const ACT_START_LEVELS: readonly number[] = [1, 3, 5, 7, 9, 10];

export function getXpForLevel(level: number): number {
  return Math.round(85 + Math.max(0, level - 1) * 40 + Math.pow(Math.max(0, level - 2), 1.45) * 18);
}

export function getEnemyXpReward(type: EnemyType, levelIndex: number, isEliteArchetype: boolean): number {
  return Math.round(XP_PER_ENEMY[type] * (1 + levelIndex * 0.3) * (isEliteArchetype ? 1.25 : 1));
}

export const LEVEL_XP_THRESHOLDS: number[] = [
  0,   // Level 1
  85,  // Level 2 -> Heroic Ultimate Choice! (unlocked right after 1st Bridge Sentinel)
  115, // Level 3 -> Combat Talent Tier
  145, // Level 4 -> Mastery Talent Tier
  180, // Level 5
  220  // Level 6+
];

export const TALENT_TIERS: TalentTierDef[] = [
  {
    unlockLevel: 2,
    title: 'CHOOSE HEROIC ULTIMATE [R]',
    isUltimateTier: true,
    options: [
      {
        id: 'ult_metamorphosis',
        name: 'METAMORPHOSIS',
        shortDesc: 'DEMON FORM +60 HP +35% SPD + WING GLIDE',
        iconKey: 'icon_demon',
        accentColor: 0x52ff88
      },
      {
        id: 'ult_nowhere_to_hide',
        name: 'NOWHERE TO HIDE',
        shortDesc: 'GLOBAL CHARGE + MASSIVE BURST [THE HUNT]',
        iconKey: 'icon_hunt',
        accentColor: 0xff5a75
      }
    ]
  },
  {
    unlockLevel: 3,
    title: 'LEVEL 3 TALENT',
    isUltimateTier: false,
    options: [
      {
        id: 'immolation',
        name: 'IMMOLATION',
        shortDesc: 'W BURNS NEARBY FOES FOR 4S',
        iconKey: 'icon_slash',
        accentColor: 0x6eff98
      },
      {
        id: 'hunters_onslaught',
        name: 'ONSLAUGHT',
        shortDesc: '45% LIFESTEAL + Q/W HEAL',
        iconKey: 'icon_dive',
        accentColor: 0x58dcff
      },
      {
        id: 'sixth_sense',
        name: 'SIXTH SENSE',
        shortDesc: 'E BLOCKS BOLTS +0.8S',
        iconKey: 'icon_evade',
        accentColor: 0x8cc8ff
      }
    ]
  },
  {
    unlockLevel: 4,
    title: 'LEVEL 4 MASTERY',
    isUltimateTier: false,
    options: [
      {
        id: 'friend_or_foe',
        name: 'FRIEND OR FOE',
        shortDesc: 'Q +45% RANGE + +40% DMG',
        iconKey: 'icon_dive',
        accentColor: 0x58dcff
      },
      {
        id: 'unbound',
        name: 'UNBOUND',
        shortDesc: 'W -2S CD + +25% REACH',
        iconKey: 'icon_dash',
        accentColor: 0x6eff98
      },
      {
        id: 'blades_of_azzinoth',
        name: 'FEL FURY',
        shortDesc: '3RD SLASH CRITS +40% DMG',
        iconKey: 'icon_slash',
        accentColor: 0xffe066
      }
    ]
  }
];

export const HERO_TALENT_TREES: Record<HeroId, TalentTierDef[]> = {
  shadow_hunter: TALENT_TIERS,
  frost_sorceress: [
    {
      unlockLevel: 2,
      title: 'CHOOSE HEROIC ULTIMATE [R]',
      isUltimateTier: true,
      options: [
        {
          id: 'ult_water_elemental',
          name: 'WATER ELEMENTAL',
          shortDesc: 'SUMMON FROST ALLY 12S + CHILLS FOES',
          iconKey: 'icon_frost_r',
          accentColor: 0x6ceeff
        },
        {
          id: 'ult_ring_of_frost',
          name: 'RING OF FROST',
          shortDesc: 'ICE RING BURST + 2.2S FREEZE STUN',
          iconKey: 'icon_frost_r2',
          accentColor: 0x9cf7ff
        }
      ]
    },
    {
      unlockLevel: 3,
      title: 'LEVEL 3 TALENT',
      isUltimateTier: false,
      options: [
        {
          id: 'fs_ice_lance',
          name: 'ICE LANCE',
          shortDesc: 'Q VS CHILLED CUTS Q CD BY 2.5S',
          iconKey: 'icon_frost_q',
          accentColor: 0x7ceeff
        },
        {
          id: 'fs_frost_armor',
          name: 'FROST ARMOR',
          shortDesc: '+35 MAX HP + CHILLS ATTACKERS',
          iconKey: 'icon_frost_shift',
          accentColor: 0x8cc8ff
        },
        {
          id: 'fs_fingers_of_frost',
          name: 'ARCANE CHILL',
          shortDesc: 'BASIC BOLTS CHILL + +15% FROSTBITE',
          iconKey: 'icon_frost_w',
          accentColor: 0x58dcff
        }
      ]
    },
    {
      unlockLevel: 4,
      title: 'LEVEL 4 MASTERY',
      isUltimateTier: false,
      options: [
        {
          id: 'fs_snowstorm',
          name: 'SNOWSTORM',
          shortDesc: 'W +1 EXTRA WAVE + +30% RADIUS',
          iconKey: 'icon_frost_w',
          accentColor: 0x6ceeff
        },
        {
          id: 'fs_northern_exposure',
          name: 'SHATTER CONE',
          shortDesc: 'E +40% DMG + STUNS CHILLED 1.2S',
          iconKey: 'icon_frost_e',
          accentColor: 0xb8f4ff
        },
        {
          id: 'fs_deep_chill',
          name: 'DEEP CHILL',
          shortDesc: 'FROSTBITE +65% DMG + CHILL HEALS 5',
          iconKey: 'icon_frost_q',
          accentColor: 0xffe066
        }
      ]
    }
  ],
  stone_guardian: [
    {
      unlockLevel: 2,
      title: 'CHOOSE HEROIC ULTIMATE [R]',
      isUltimateTier: true,
      options: [
        {
          id: 'ult_avatar',
          name: 'AVATAR',
          shortDesc: 'STONE GIANT +90 HP + +35% HAMMER DMG',
          iconKey: 'icon_stone_r',
          accentColor: 0xffd26b
        },
        {
          id: 'ult_haymaker',
          name: 'HAYMAKER',
          shortDesc: 'COLOSSAL STRIKE + MEGA KNOCKBACK + STUN',
          iconKey: 'icon_stone_r2',
          accentColor: 0xff8c42
        }
      ]
    },
    {
      unlockLevel: 3,
      title: 'LEVEL 3 TALENT',
      isUltimateTier: false,
      options: [
        {
          id: 'sg_perfect_storm',
          name: 'PERFECT STORM',
          shortDesc: 'Q PIERCES FOES + +35% HAMMER DMG',
          iconKey: 'icon_stone_q',
          accentColor: 0xffcb59
        },
        {
          id: 'sg_third_wind',
          name: 'THIRD WIND',
          shortDesc: 'REGEN 1.5S FASTER + 2X HEAL RATE',
          iconKey: 'icon_stone_shift',
          accentColor: 0x7dffaa
        },
        {
          id: 'sg_reverberation',
          name: 'REVERBERATION',
          shortDesc: 'W CLAP FIRES 2ND ECHO SLAM 0.9S',
          iconKey: 'icon_stone_w',
          accentColor: 0xffe066
        }
      ]
    },
    {
      unlockLevel: 4,
      title: 'LEVEL 4 MASTERY',
      isUltimateTier: false,
      options: [
        {
          id: 'sg_heavy_impact',
          name: 'HEAVY IMPACT',
          shortDesc: 'E TOSS STUNS 1.2S + +40% SLAM DMG',
          iconKey: 'icon_stone_e',
          accentColor: 0xffb84d
        },
        {
          id: 'sg_healing_static',
          name: 'HEALING STATIC',
          shortDesc: 'W CLAP HEALS 14 HP PER FOE HIT',
          iconKey: 'icon_stone_w',
          accentColor: 0x7dffaa
        },
        {
          id: 'sg_give_em_the_axe',
          name: 'GIVE EM THE AXE',
          shortDesc: '+55% BASIC DMG VS STUN OR SLOW',
          iconKey: 'icon_stone_q',
          accentColor: 0xffe066
        }
      ]
    }
  ],
  demon_archer: [
    {
      unlockLevel: 2,
      title: 'CHOOSE HEROIC ULTIMATE [R]',
      isUltimateTier: true,
      options: [
        {
          id: 'ult_strafe',
          name: 'STRAFE',
          shortDesc: 'MOBILE 4S BOLT STORM AT NEAR FOES',
          iconKey: 'icon_archer_r',
          accentColor: 0xff6bff
        },
        {
          id: 'ult_rain_of_vengeance',
          name: 'VENGEANCE RAIN',
          shortDesc: '2 SHADOW BEAST WAVES + 1.5S STUN',
          iconKey: 'icon_archer_r2',
          accentColor: 0xff4d7a
        }
      ]
    },
    {
      unlockLevel: 3,
      title: 'LEVEL 3 TALENT',
      isUltimateTier: false,
      options: [
        {
          id: 'da_puncturing_arrow',
          name: 'PUNCTURE ARROW',
          shortDesc: 'Q +2 BOUNCES + +30% ARROW DMG',
          iconKey: 'icon_archer_q',
          accentColor: 0xd96bff
        },
        {
          id: 'da_arsenal',
          name: 'ARSENAL',
          shortDesc: 'W 7 BOLTS + EXPLOSIVE GRENADE',
          iconKey: 'icon_archer_w',
          accentColor: 0xff7a90
        },
        {
          id: 'da_tempered_by_discipline',
          name: 'DISCIPLINE',
          shortDesc: 'AT 10 HATRED BOLTS HEAL 4 HP',
          iconKey: 'icon_archer_e',
          accentColor: 0x7dffaa
        }
      ]
    },
    {
      unlockLevel: 4,
      title: 'LEVEL 4 MASTERY',
      isUltimateTier: false,
      options: [
        {
          id: 'da_creed_of_the_hunter',
          name: 'HUNTER CREED',
          shortDesc: '+25% ATK SPD + +30% HATRED DMG',
          iconKey: 'icon_archer_r',
          accentColor: 0xffe066
        },
        {
          id: 'da_caltrops',
          name: 'CALTROPS',
          shortDesc: 'E VAULT -3S CD + 3 EXPLOSIVE TRAPS',
          iconKey: 'icon_archer_e',
          accentColor: 0xff85c0
        },
        {
          id: 'da_frost_shot',
          name: 'FROST SHOT',
          shortDesc: 'W CHILLS FOES + +35% BOLT DMG',
          iconKey: 'icon_archer_w',
          accentColor: 0x7ceeff
        }
      ]
    }
  ],
  tactical_ranger: [
    {
      unlockLevel: 2,
      title: 'CHOOSE HEROIC ULTIMATE [R]',
      isUltimateTier: true,
      options: [
        {
          id: 'ult_hyperion',
          name: 'HYPERION',
          shortDesc: 'BATTLECRUISER FLYOVER + LASER BARRAGE',
          iconKey: 'icon_ranger_r',
          accentColor: 0xffb86c
        },
        {
          id: 'ult_raiders',
          name: 'BANSHEE RAIDER',
          shortDesc: 'ESCORT GUNSHIP FIRES MISSILES 14S',
          iconKey: 'icon_ranger_r2',
          accentColor: 0x6ceeff
        }
      ]
    },
    {
      unlockLevel: 3,
      title: 'LEVEL 3 TALENT',
      isUltimateTier: false,
      options: [
        {
          id: 'tr_exterminator',
          name: 'PEPPER BURST',
          shortDesc: 'EVERY 3RD SHOT PEPPER + +45% RADIUS',
          iconKey: 'icon_ranger_w',
          accentColor: 0xffae33
        },
        {
          id: 'tr_ace_in_the_hole',
          name: 'ACE IN THE HOLE',
          shortDesc: '+35% DMG VS SLOW OR STUN + Q SLOWS',
          iconKey: 'icon_ranger_q',
          accentColor: 0x7ceeff
        },
        {
          id: 'tr_fight_or_flight',
          name: 'FIGHT OR FLIGHT',
          shortDesc: 'E HEAL +20 HP + 3S 35% ARMOR',
          iconKey: 'icon_ranger_e',
          accentColor: 0x85ffac
        }
      ]
    },
    {
      unlockLevel: 4,
      title: 'LEVEL 4 MASTERY',
      isUltimateTier: false,
      options: [
        {
          id: 'tr_heavy_slugs',
          name: 'HEAVY SLUGS',
          shortDesc: 'Q -2.5S CD + STUNS FOES 1.1S',
          iconKey: 'icon_ranger_q',
          accentColor: 0xff8c42
        },
        {
          id: 'tr_giddy_up',
          name: 'GIDDY UP!',
          shortDesc: 'W INSPIRE +2.5S + +20% ATK SPD',
          iconKey: 'icon_ranger_w',
          accentColor: 0xffe47a
        },
        {
          id: 'tr_behemoth_armor',
          name: 'BEHEMOTH ARMOR',
          shortDesc: '+45 MAX HP + PEPPER HITS HEAL 5',
          iconKey: 'icon_ranger_shift',
          accentColor: 0x7dffaa
        }
      ]
    }
  ]
};

export function getTalentTiersForHero(heroId: HeroId): TalentTierDef[] {
  return HERO_TALENT_TREES[heroId] ?? TALENT_TIERS;
}
