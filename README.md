# SLITHER.IO — Neon Multiplayer Arena

A real-time multiplayer **Slither.io** clone built with **TypeScript**, **Vite**, **HTML5 Canvas 2D**, and an authoritative **Node.js + WebSocket (`ws`)** server populated with personality-driven AI bots.

## Features

- **Real-time multiplayer** over WebSockets (`/ws`) with viewport-culled snapshots (20 Hz) and client-side interpolation at display refresh rate.
- **Smooth Slither.io physics**: circular arena (`radius = 4800`), arc-length path-sampled snake bodies, dynamic camera zoom, food magnetism, boost mass drain with trail pellets, and safe self-crossing.
- **Random arena abilities**: 4 power-ups (`Magnet`, `Shield`, `Speed Boost`, `Aura Mode`) spawn across the arena with visual effects and live HUD countdowns:
  - **Magnet** (`8.0s`): greatly expands food pull radius (`240 px`) and pull speed.
  - **Shield** (`7.5s`): protects you from dying when bumping into other snakes (arena boundary is still lethal).
  - **Speed Boost** (`5.5s`): high-speed surge (`435 px/s`) with zero mass drain.
  - **Aura Mode** (`2.5s`): eliminates any non-shielded, non-aura snake you touch in any way (arena boundary is still lethal).
- **5 AI bot personalities** (`stupid`, `passive`, `defensive`, `aggressive`, `greedy`) with a 360° proximity radar and color-coded nameplates.
- **10 neon skins** selectable from an accessible native `<dialog>` lobby modal, plus a live Top 10 leaderboard, circular radar minimap, ping display, and game-over summary.
- **Live kill feed** in the top-left corner announcing who eliminated whom (with the victim's length); your own kills glow cyan and your death glows red.

## Quick Start

### Prerequisites

- Node.js 20+ and npm

### Development

```bash
npm install
npm run dev
```

This runs both the WebSocket game server (`http://localhost:3001`) and the Vite dev server (`http://localhost:5173`, which proxies `/ws` to `:3001`). Open **http://localhost:5173** in one or more browser tabs to play.

### Production

```bash
npm run build
npm start
```

The Node server serves the built `dist/` bundle and WebSocket endpoint on `PORT` (defaults to `3001`).

## Controls

| Action | Input |
| :--- | :--- |
| **Steer** | Move mouse cursor or drag touch point |
| **Boost** | Hold **Left Click**, **Space**, **W**, **Up Arrow**, or touch |

## Nameplate Color Legend

| Color | Entity |
| :--- | :--- |
| Cyan (`#00f5d4`) | You |
| White (`#ffffff`) | Other human players |
| Slate gray (`#94a3b8`) | `stupid` bot |
| Soft green (`#86efac`) | `passive` bot |
| Sky blue (`#60a5fa`) | `defensive` bot |
| Coral red (`#fb7185`) | `aggressive` bot |
| Gold (`#facc15`) | `greedy` bot |

## Documentation

- [Architecture Overview](docs/architecture.md) — Server simulation, snake physics, viewport culling, and Canvas 2D renderer.
- [WebSocket Protocol](docs/protocol.md) — Client-to-server and server-to-client message schemas.
- [AI Bots & Personalities](docs/bots.md) — 360° radar mechanics, archetypes, and tuning parameters.
- [Agent Guidelines](AGENTS.md) — Conventions, invariants, and documentation maintenance rules.

## License

Licensed under the **GNU General Public License v3.0** — see [LICENSE](LICENSE) for full details.
