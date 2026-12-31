import Phaser from 'phaser';

function makeCanvasTex(
  scene: Phaser.Scene,
  key: string,
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D) => void
): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

/**
 * Generates crisp 16-bit procedural pixel-art textures for interactive level mechanics
 * and enemy hazard FX (moving ferries, crumbling slabs, spikes, rune switches/gates,
 * crystal caches, falling icicles, fireballs, and molten lava pools).
 */
export function generateLevelMechanicsArt(scene: Phaser.Scene): void {
  // Moving Ferry Platform (116x22)
  makeCanvasTex(scene, 'env_moving_plat', 116, 22, (c) => {
    c.fillStyle = '#0c111d';
    c.fillRect(0, 0, 116, 20);
    // Stone top trim
    c.fillStyle = '#6f819c';
    c.fillRect(2, 2, 112, 4);
    c.fillStyle = '#a6bbd6';
    c.fillRect(4, 2, 108, 2);
    // Iron carved body
    c.fillStyle = '#334054';
    c.fillRect(2, 6, 112, 10);
    c.fillStyle = '#202938';
    for (let x = 14; x < 104; x += 22) {
      c.fillRect(x, 8, 2, 8);
    }
    // Bronze brackets at edges
    c.fillStyle = '#9c7840';
    c.fillRect(2, 4, 8, 12);
    c.fillRect(106, 4, 8, 12);
    c.fillStyle = '#e0b76a';
    c.fillRect(4, 6, 4, 3);
    c.fillRect(108, 6, 4, 3);
    // Glowing levitation runes underside
    c.fillStyle = '#32b8ff';
    for (let x = 18; x < 100; x += 22) {
      c.fillRect(x, 15, 14, 3);
      c.fillStyle = '#b8f4ff';
      c.fillRect(x + 3, 15, 8, 2);
      c.fillStyle = '#32b8ff';
    }
  });

  // Crumbling Basalt Slab (96x20)
  makeCanvasTex(scene, 'env_crumble_plat', 96, 20, (c) => {
    c.fillStyle = '#120f17';
    c.fillRect(0, 0, 96, 18);
    c.fillStyle = '#6a5d58';
    c.fillRect(2, 2, 92, 5);
    c.fillStyle = '#998980';
    c.fillRect(4, 2, 88, 2);
    c.fillStyle = '#473c38';
    c.fillRect(2, 7, 92, 9);
    // Deep cracks across the slab
    c.fillStyle = '#171112';
    c.fillRect(20, 2, 2, 10);
    c.fillRect(22, 8, 4, 2);
    c.fillRect(48, 2, 2, 14);
    c.fillRect(46, 10, 6, 2);
    c.fillRect(72, 2, 2, 11);
    c.fillRect(70, 7, 4, 2);
    // Glowing warning amber fissure hints
    c.fillStyle = '#ff9238';
    c.fillRect(48, 12, 2, 2);
    c.fillRect(21, 10, 2, 2);
    c.fillRect(72, 11, 2, 2);
    // Jagged broken underside
    c.fillStyle = '#2b2321';
    for (let x = 6; x < 90; x += 14) {
      c.fillRect(x, 16, 8, 3);
    }
  });

  // Floor Spikes (64x20)
  makeCanvasTex(scene, 'env_spikes', 64, 20, (c) => {
    // Base iron bar
    c.fillStyle = '#0c0f14';
    c.fillRect(0, 16, 64, 4);
    c.fillStyle = '#3a424d';
    c.fillRect(0, 17, 64, 2);
    // 4 sharp serrated spikes
    for (let i = 0; i < 4; i++) {
      const bx = i * 16;
      c.fillStyle = '#0b0d12';
      c.fillRect(bx + 2, 12, 12, 6);
      c.fillRect(bx + 4, 8, 8, 5);
      c.fillRect(bx + 6, 2, 4, 7);
      c.fillStyle = '#738294';
      c.fillRect(bx + 4, 12, 8, 5);
      c.fillRect(bx + 5, 8, 6, 4);
      c.fillRect(bx + 7, 3, 2, 6);
      // Specular bright left edge
      c.fillStyle = '#d4e2f0';
      c.fillRect(bx + 6, 3, 1, 5);
      c.fillRect(bx + 5, 8, 1, 4);
      c.fillRect(bx + 4, 12, 1, 4);
    }
  });

  // Rune Switch OFF (34x44)
  makeCanvasTex(scene, 'env_rune_switch_off', 34, 44, (c) => {
    c.fillStyle = '#0b0e17';
    c.fillRect(4, 34, 26, 10);
    c.fillRect(9, 8, 16, 28);
    c.fillStyle = '#404b5e';
    c.fillRect(6, 36, 22, 6);
    c.fillRect(11, 10, 12, 26);
    c.fillStyle = '#687894';
    c.fillRect(8, 36, 18, 2);
    c.fillRect(12, 10, 4, 24);
    // Dormant crystal gem
    c.fillStyle = '#1b2838';
    c.fillRect(12, 2, 10, 12);
    c.fillStyle = '#3c5670';
    c.fillRect(14, 4, 6, 8);
    // Dormant rune slit
    c.fillStyle = '#243447';
    c.fillRect(15, 18, 4, 12);
  });

  // Rune Switch ON (34x44)
  makeCanvasTex(scene, 'env_rune_switch_on', 34, 44, (c) => {
    c.fillStyle = '#0b0e17';
    c.fillRect(4, 34, 26, 10);
    c.fillRect(9, 8, 16, 28);
    c.fillStyle = '#4d5c73';
    c.fillRect(6, 36, 22, 6);
    c.fillRect(11, 10, 12, 26);
    c.fillStyle = '#85a2c4';
    c.fillRect(8, 36, 18, 2);
    // Lit arcane crystal
    c.fillStyle = '#19b8ff';
    c.fillRect(10, 0, 14, 14);
    c.fillStyle = '#75f0ff';
    c.fillRect(12, 2, 10, 10);
    c.fillStyle = '#ffffff';
    c.fillRect(14, 4, 4, 4);
    // Glowing rune channel
    c.fillStyle = '#42d8ff';
    c.fillRect(15, 16, 4, 16);
    c.fillStyle = '#d4fcff';
    c.fillRect(16, 18, 2, 12);
  });

  // Arcane Rune Gate Barrier (26x132)
  makeCanvasTex(scene, 'env_rune_gate', 26, 132, (c) => {
    // Stone top/bottom anchors
    c.fillStyle = '#0d1018';
    c.fillRect(0, 0, 26, 14);
    c.fillRect(0, 118, 26, 14);
    c.fillStyle = '#4c576b';
    c.fillRect(2, 2, 22, 10);
    c.fillRect(2, 120, 22, 10);
    // Vertical arcane energy pillar
    c.fillStyle = '#7c2fff';
    c.fillRect(5, 14, 16, 104);
    c.fillStyle = '#c87aff';
    c.fillRect(9, 14, 8, 104);
    c.fillStyle = '#f8e6ff';
    c.fillRect(12, 14, 2, 104);
    // Horizontal seal rings
    for (let y = 26; y <= 104; y += 26) {
      c.fillStyle = '#ffe066';
      c.fillRect(2, y, 22, 4);
      c.fillStyle = '#ffffff';
      c.fillRect(6, y + 1, 14, 2);
    }
  });

  // Crystal Cache Relic (34x38)
  makeCanvasTex(scene, 'env_crystal_cache', 34, 38, (c) => {
    c.fillStyle = '#0c1018';
    c.fillRect(4, 28, 26, 10);
    c.fillStyle = '#425066';
    c.fillRect(6, 30, 22, 6);
    // Left shard
    c.fillStyle = '#1888cc';
    c.fillRect(6, 14, 8, 16);
    c.fillStyle = '#6ce6ff';
    c.fillRect(8, 16, 4, 12);
    // Right shard
    c.fillStyle = '#16a360';
    c.fillRect(20, 16, 8, 14);
    c.fillStyle = '#6effaa';
    c.fillRect(22, 18, 4, 10);
    // Center tall shard
    c.fillStyle = '#0e131f';
    c.fillRect(11, 2, 12, 28);
    c.fillStyle = '#24b0ff';
    c.fillRect(12, 4, 10, 26);
    c.fillStyle = '#8ef4ff';
    c.fillRect(14, 6, 6, 20);
    c.fillStyle = '#ffffff';
    c.fillRect(15, 7, 3, 10);
  });

  // Falling Icicle Spear (14x32)
  makeCanvasTex(scene, 'fx_icicle', 14, 32, (c) => {
    c.fillStyle = '#0b1829';
    c.fillRect(1, 0, 12, 12);
    c.fillRect(3, 12, 8, 10);
    c.fillRect(5, 22, 4, 8);
    c.fillStyle = '#38b6ff';
    c.fillRect(2, 2, 10, 10);
    c.fillRect(4, 12, 6, 10);
    c.fillRect(6, 22, 2, 7);
    c.fillStyle = '#b8f4ff';
    c.fillRect(4, 2, 4, 14);
    c.fillRect(5, 16, 2, 8);
    c.fillStyle = '#ffffff';
    c.fillRect(5, 2, 2, 8);
  });

  // Blazing Fireball (20x20)
  makeCanvasTex(scene, 'fx_fireball', 20, 20, (c) => {
    c.fillStyle = '#70130a';
    c.fillRect(3, 3, 14, 14);
    c.fillStyle = '#ff4d24';
    c.fillRect(4, 2, 12, 16);
    c.fillRect(2, 4, 16, 12);
    c.fillStyle = '#ffa833';
    c.fillRect(5, 5, 10, 10);
    c.fillStyle = '#fff08a';
    c.fillRect(7, 7, 6, 6);
    c.fillStyle = '#ffffff';
    c.fillRect(8, 8, 3, 3);
  });

  // Bubbling Lava Pool (76x14)
  makeCanvasTex(scene, 'fx_lava_pool', 76, 14, (c) => {
    c.fillStyle = '#4f0c06';
    c.fillRect(2, 6, 72, 8);
    c.fillStyle = '#e03616';
    c.fillRect(4, 5, 68, 7);
    c.fillStyle = '#ff8c24';
    c.fillRect(8, 4, 60, 5);
    c.fillStyle = '#ffe46b';
    c.fillRect(14, 4, 14, 3);
    c.fillRect(38, 3, 18, 3);
    c.fillRect(60, 5, 8, 2);
  });

  // Health Potion Flask (18x22)
  makeCanvasTex(scene, 'item_hp_potion', 18, 22, (c) => {
    // Cork & neck outline
    c.fillStyle = '#0b0e17';
    c.fillRect(6, 1, 6, 5);
    c.fillRect(5, 5, 8, 4);
    c.fillRect(3, 8, 12, 10);
    c.fillRect(4, 18, 10, 3);
    // Cork
    c.fillStyle = '#b07b42';
    c.fillRect(7, 2, 4, 3);
    // Glass neck rim
    c.fillStyle = '#b8d4e8';
    c.fillRect(6, 6, 6, 2);
    // Ruby potion liquid
    c.fillStyle = '#a81931';
    c.fillRect(4, 10, 10, 8);
    c.fillRect(5, 18, 8, 2);
    c.fillStyle = '#eb3b5a';
    c.fillRect(5, 10, 8, 6);
    c.fillStyle = '#ff7b93';
    c.fillRect(5, 10, 4, 3);
    // Specular glass shine
    c.fillStyle = '#ffffff';
    c.fillRect(5, 11, 2, 3);
    c.fillRect(6, 15, 1, 1);
  });

  // Mana / Cooldown Elixir Flask (18x22)
  makeCanvasTex(scene, 'item_mana_potion', 18, 22, (c) => {
    c.fillStyle = '#0b0e17';
    c.fillRect(6, 1, 6, 5);
    c.fillRect(5, 5, 8, 4);
    c.fillRect(3, 8, 12, 10);
    c.fillRect(4, 18, 10, 3);
    c.fillStyle = '#b07b42';
    c.fillRect(7, 2, 4, 3);
    c.fillStyle = '#c4ebff';
    c.fillRect(6, 6, 6, 2);
    // Sapphire-cyan glowing elixir
    c.fillStyle = '#1254a1';
    c.fillRect(4, 10, 10, 8);
    c.fillRect(5, 18, 8, 2);
    c.fillStyle = '#29b6ff';
    c.fillRect(5, 10, 8, 6);
    c.fillStyle = '#8ef4ff';
    c.fillRect(5, 10, 4, 3);
    c.fillStyle = '#ffffff';
    c.fillRect(5, 11, 2, 3);
    c.fillRect(6, 15, 1, 1);
  });

  generateDeepMasonryVariants(scene);
}

interface MasonryPalette {
  key: string;
  mortar: string;
  shades: [string, string, string, string];
  hiTop: string;
  hiLeft: string;
  shBot: string;
  crack: string;
  speckDark: string;
  speckLight: string;
  vein?: string;
  veinGlow?: string;
  moss?: string;
  mossDark?: string;
}

function generateDeepMasonryVariants(scene: Phaser.Scene): void {
  const palettes: MasonryPalette[] = [
    {
      key: 'tile_deep_l1',
      mortar: '#12181c',
      shades: ['#354140', '#2e3838', '#3c4845', '#293232'],
      hiTop: '#566661',
      hiLeft: '#465451',
      shBot: '#1d2424',
      crack: '#171d1d',
      speckDark: '#232b2b',
      speckLight: '#4e5c59',
      moss: '#467a3c',
      mossDark: '#2c5228'
    },
    {
      key: 'tile_deep_l2',
      mortar: '#0d0914',
      shades: ['#261d33', '#1f172b', '#2c223b', '#1b1426'],
      hiTop: '#47365e',
      hiLeft: '#3a2c4f',
      shBot: '#130e1c',
      crack: '#100b17',
      speckDark: '#171121',
      speckLight: '#3c2e52',
      vein: '#8c335e',
      veinGlow: '#d95794'
    },
    {
      key: 'tile_deep_l3',
      mortar: '#0e1926',
      shades: ['#2c4259', '#25384d', '#334d66', '#213245'],
      hiTop: '#6893b8',
      hiLeft: '#4d7396',
      shBot: '#172536',
      crack: '#122030',
      speckDark: '#1d2d40',
      speckLight: '#5882a6',
      vein: '#38a8e0',
      veinGlow: '#a8f0ff',
      moss: '#b8e8ff',
      mossDark: '#69b8e0'
    },
    {
      key: 'tile_deep_l4',
      mortar: '#140c0a',
      shades: ['#2e221e', '#261b18', '#362722', '#211714'],
      hiTop: '#593f34',
      hiLeft: '#47322a',
      shBot: '#17100d',
      crack: '#120b09',
      speckDark: '#1c1310',
      speckLight: '#4f3a31',
      vein: '#a83612',
      veinGlow: '#ff962e'
    }
  ];

  const courses = [
    { y: 0, h: 32, widths: [36, 28, 40, 24] },
    { y: 32, h: 32, widths: [26, 42, 30, 30] },
    { y: 64, h: 32, widths: [40, 24, 34, 30] },
    { y: 96, h: 32, widths: [30, 36, 26, 36] }
  ];

  for (let pi = 0; pi < palettes.length; pi++) {
    const p = palettes[pi];
    makeCanvasTex(scene, p.key, 128, 128, (c) => {
      c.fillStyle = p.mortar;
      c.fillRect(0, 0, 128, 128);

      let seed = 4201 + pi * 997;
      const rand = (): number => {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        return seed / 4294967296;
      };

      for (let ci = 0; ci < courses.length; ci++) {
        const course = courses[ci];
        let x = 0;
        for (let bi = 0; bi < course.widths.length; bi++) {
          const bw = course.widths[bi];
          const by = course.y;
          const bh = course.h;

          c.fillStyle = p.shades[(ci + bi) % p.shades.length];
          c.fillRect(x + 1, by + 1, bw - 2, bh - 2);

          // Chiseled upper-left bevel
          c.fillStyle = p.hiTop;
          c.fillRect(x + 1, by + 1, bw - 3, 2);
          c.fillStyle = p.hiLeft;
          c.fillRect(x + 1, by + 1, 2, bh - 3);

          // Lower-right depth edge
          c.fillStyle = p.shBot;
          c.fillRect(x + 2, by + bh - 3, bw - 3, 2);
          c.fillRect(x + bw - 3, by + 2, 2, bh - 3);

          // Surface weathering speckles
          for (let s = 0; s < 12; s++) {
            const sx = x + 3 + Math.floor(rand() * Math.max(1, bw - 6));
            const sy = by + 3 + Math.floor(rand() * Math.max(1, bh - 6));
            c.fillStyle = rand() > 0.5 ? p.speckDark : p.speckLight;
            c.fillRect(sx, sy, 2, 1);
          }

          // Organic stone cracks
          if ((ci + bi) % 2 === 0) {
            const cx = x + 6 + Math.floor(rand() * Math.max(1, bw - 14));
            c.fillStyle = p.crack;
            c.fillRect(cx, by + 3, 1, 6);
            c.fillRect(cx + 1, by + 8, 2, 5);
            c.fillRect(cx + 3, by + 12, 1, 6);
          }

          // Biome glowing veins (obsidian / frost / volcanic ember!)
          if (p.vein && p.veinGlow && rand() > 0.58) {
            const vx = x + 6 + Math.floor(rand() * Math.max(1, bw - 16));
            const vy = by + 6 + Math.floor(rand() * Math.max(1, bh - 14));
            c.fillStyle = p.vein;
            c.fillRect(vx, vy, 8, 2);
            c.fillRect(vx + 5, vy + 2, 4, 2);
            c.fillStyle = p.veinGlow;
            c.fillRect(vx + 2, vy, 4, 1);
          }

          // Biome moss / snow tufts on mortar seams
          if (p.moss && p.mossDark && rand() > 0.52) {
            const mx = x + 4 + Math.floor(rand() * Math.max(1, bw - 12));
            c.fillStyle = p.moss;
            c.fillRect(mx, by + 1, 6, 2);
            c.fillStyle = p.mossDark;
            c.fillRect(mx + 2, by + 3, 3, 2);
          }

          x += bw;
        }
      }
    });
  }
}
