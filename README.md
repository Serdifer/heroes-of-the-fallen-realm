# Heroes of the Fallen Realm

Cooperative 2D pixel-art action platformer for up to 3 players, built with **TypeScript**, **Vite**,
**Phaser 3** and **Socket.IO**. Five heroes, six Acts, one boss per Act.

A private fan project. Not affiliated with or endorsed by any game publisher.

## Play locally

Requires Node.js >= 20.11.

```bash
npm install
npm run dev        # http://127.0.0.1:3000 (solo play needs nothing else)
npm run server     # co-op relay on :3001, proxied by the dev server
```

## Controls

| Key | Action |
| --- | --- |
| `A` / `D` or arrows | Move |
| `Space` | Jump (`S` + `Space` drops through ledges) |
| Left click or `J` | Basic attack |
| `Q` `W` `E` `R` | Abilities (`R` is the ultimate) |
| `Shift` | Movement ability / dodge |
| `F` | Interact: shrines, rune switches, portal |
| `1` `2` `3` | Pick a talent when one is offered |
| `H` | Back to hero select |
| `M` | Mute |

## Co-op

1. On the hero select screen click **MODE: SOLO** to switch to co-op. A room code is generated and
   added to the address bar as `?room=CODE`.
2. Send that URL to your friends. Opening it joins the same room (press `C` to type a code instead).
3. Up to 3 players per room. Whoever arrives first sets the Act; later players join the party there.

What is shared: enemy health and deaths, XP from kills, rune switches and gates, the boss fight
(everyone is pulled into the arena, a fallen player waits until the boss dies or the party wipes),
and moving to the next Act.

What is not: each client simulates enemy movement and attacks against its own hero, so the exact
position of an enemy can differ between screens. Boss minions, potions and XP crystals are per
player. Allies show their real animation and ability effects, but not their projectiles.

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
npm test            # typecheck + level validator + server unit/integration tests
npm run test:e2e    # builds, then drives real Chromium clients through co-op and every hero
```

`test:e2e` needs a Chromium binary (`CHROMIUM_PATH`, default `/usr/bin/chromium`) and is skipped
when there is none.

## Project layout

See [AGENTS.md](AGENTS.md) for the architecture map and the invariants that must not be broken.
