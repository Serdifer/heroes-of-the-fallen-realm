# Heroes of the Fallen Realm

Cooperative 2D pixel-art action platformer for up to 3 players, built with **TypeScript**, **Vite**,
**Phaser 3** and **Socket.IO**. Five heroes, six Acts, one boss per Act.

A private fan project. Not affiliated with or endorsed by any game publisher.

## Play locally

Requires Node.js >= 22.18 (the server runs the TypeScript simulation in `src/sim` directly).

```bash
npm install
npm run dev        # http://127.0.0.1:3000 (solo play needs nothing else)
npm run server     # co-op server on :3001, proxied by the dev server
```

## Controls

| Action | Keyboard / mouse | Gamepad (standard mapping) | Touch |
| --- | --- | --- | --- |
| Move | `A` / `D` or arrows | Left stick or d-pad | Thumb pad |
| Jump, respawn, confirm | `Space` (`S` + `Space` drops through ledges) | `A` | `JUMP` |
| Basic attack | Left click or `J` | `X` | `ATK`, or tap the playfield to aim |
| Abilities (`R` is the ultimate) | `Q` `W` `E` `R` | `LB` `RB` `LT` `RT` | `Q` `W` `E` `R` |
| Movement ability / dodge | `Shift` | `B` | `DASH` |
| Interact: shrines, switches, portal | `F` | `Y` | `F` |
| Pick a talent | `1` `2` `3` or click | `Select` + `X` / `Y` / `B` | Tap the card |
| Back to hero select | `H` | `Start` | Tap `HEROES` |
| Mute | `M` | | Tap the audio button |

Mouse players aim at the cursor. On a gamepad abilities go where the hero faces, or where the right
stick points. The on-screen controls appear on phones and tablets (any device whose main pointer is
touch); add `?touch=1` or `?touch=0` to the URL to force them on or off.

## Co-op

1. On the hero select screen click **MODE: SOLO** to switch to co-op. A room code is generated and
   added to the address bar as `?room=CODE`.
2. Send that URL to your friends. Opening it joins the same room (press `C` to type a code instead).
3. Up to 3 players per room. Whoever arrives first sets the Act; later players join the party there.

The server runs the enemies. Everyone sees the same enemy in the same place doing the same thing:
movement, targets, attacks, health, deaths, ambushes, boss phases and minions, rune switches and
gates, the boss fight (everyone is pulled into the arena, a fallen player waits until the boss dies
or the party wipes) and moving to the next Act.

Each player still owns their hero: movement is local and instant, and whether an enemy projectile
or a boss hazard hits you is decided on your screen. Potions and XP crystals are per player. Allies
show their real animation and ability effects, but not their projectiles.

It is built for friends, not for strangers: the server trusts the damage a client says it dealt.

## Deploy on a Linux server

```bash
git clone <repo> /opt/heroes-of-the-fallen-realm
cd /opt/heroes-of-the-fallen-realm
docker compose up --detach --build      # serves game + co-op on port 30310
```

- `HOTFR_PORT` changes the published port.
- `sudo systemd/install.sh` installs a unit that starts the compose project at boot. Optional
  overrides go in `/etc/default/heroes-of-the-fallen-realm`.
- Put it behind HTTPS (reverse proxy or CDN) with WebSocket upgrade enabled for `/socket.io`.
  Hashed bundles and `?v=` sprites are served `immutable`; HTML is `no-cache`.
- `GET /health` returns `{ "ok": true, "rooms": <n> }`.

Without Docker: `npm ci && npm run build && npm run server` (`PORT` and `HOST` are honoured).

## Tests

```bash
npm test            # typecheck + level validator + simulation and server tests
npm run test:e2e    # builds, then drives real Chromium clients: co-op, every hero, bosses, touch, gamepad
```

`test:e2e` needs a Chromium binary (`CHROMIUM_PATH`, default `/usr/bin/chromium`) and is skipped
when there is none.

## Project layout

See [AGENTS.md](AGENTS.md) for the architecture map and the invariants that must not be broken.
