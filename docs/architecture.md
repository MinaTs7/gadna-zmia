# Architecture Overview

This project is a single-repo TypeScript application split into three layers under `src/`:

- **`src/shared/`** — Constants, scaling formulas, skins, and typed WebSocket protocol definitions shared by both client and server.
- **`src/server/`** — Authoritative Node.js game server (`ws`) running the world simulation and AI bots.
- **`src/client/`** — Vite + TypeScript browser client using HTML5 Canvas 2D and native `<dialog>` modals.

```mermaid
flowchart LR
    Client["Browser Client (Canvas 2D + NetworkClient)"]
    Server["HTTP / WebSocket Server (src/server/index.ts)"]
    World["GameWorld (30 Hz Simulation)"]
    Bots["Bot AI (src/server/bot.ts)"]

    Client -- "join / input / ping" --> Server
    Server -- "welcome / state (20 Hz) / dead / killfeed / pong" --> Client
    Server <--> World
    World <--> Bots
```

## Server Simulation (`src/server/world.ts`)

- **Fixed-Timestep Tick (30 Hz)**: `src/server/index.ts` steps `GameWorld.step(dt)` 30 times per second (with `dt` clamped to `<= 0.1s` to prevent large jumps).
- **Arc-Length Path Resampling**: Each snake moves continuously along its `angle` at `BASE_SPEED` (`205 px/s`) or `BOOST_SPEED` (`365 px/s`). Every tick, the new head position is prepended to `snake.path`, and `snake.segments` is resampled at fixed arc-length spacing (`getSegmentSpacing(radius)`) for `getTargetSegmentCount(mass)` segments. Excess path history is trimmed. This keeps segment spacing uniform during sharp turns and boosts.
- **Mass & Scaling (`src/shared/constants.ts`)**:
  - `WORLD_RADIUS = 4800`
  - `getSnakeRadius(mass)` scales segment radius smoothly up to `34 px`.
  - `getTurnSpeed(mass)` scales turn speed from `4.6 rad/s` down to `2.4 rad/s` for giant snakes.
  - Boosting requires `mass > MIN_BOOST_MASS` (`18`), drains `7.5 mass/s`, and drops trail pellets every `0.22 s`.
- **Food Magnetism, Abilities & Loot**:
  - Ambient food is replenished up to `TARGET_FOOD_COUNT` (`1400`), capped at `MAX_FOOD_COUNT` (`2600`).
  - Pellets within `radius + FOOD_MAGNET_RADIUS` (`68 px`, or `240 px` with **Magnet**) are pulled toward the snake's head before being consumed.
  - Up to `TARGET_ABILITY_COUNT` (`16`) random ability orbs spawn across the arena (`ABILITY_RESPAWN_INTERVAL = 2.0 s`):
    - **Magnet** (`8.0 s`): expands food magnet radius to `240 px` and pull speed to `560 px/s`.
    - **Shield** (`7.5 s`): prevents death when colliding with other snakes; arena wall remains lethal.
    - **Speed Boost** (`5.5 s`): moves at `435 px/s` without draining mass.
    - **Aura Mode** (`2.5 s`): any segment-to-segment touch eliminates non-shielded, non-aura snakes; arena wall remains lethal.
  - Dead snakes convert `65%` of their mass into glowing loot pellets along their body path using their skin colors.
- **Collisions**:
  - Crossing your own body is **safe** (matching Slither.io).
  - Hitting the circular arena wall (`hypot(x, y) + radius > WORLD_RADIUS`) is always lethal (even with Shield or Aura Mode).
  - Hitting another snake's segments (`dist <= (r1 + r2) * 0.78`) is lethal unless protected by **Shield** or **Aura Mode**; snakes in **Aura Mode** eliminate any non-shielded, non-aura snake on segment contact (`dist <= (r1 + r2) * 0.85`).
- **Viewport Culling (20 Hz)**:
  - `GameWorld.buildStateMessage` sends each client only the snakes (via AABB overlap), food pellets, and ability orbs inside their zoomed camera window plus `VIEWPORT_CULL_MARGIN` (`320 px`), with coordinates rounded to 1 decimal place.

## Client Rendering & Networking (`src/client/`)

- **Interpolation (`src/client/network.ts`)**: `NetworkClient` stores the previous and latest `state` snapshots and linearly interpolates camera coordinates, segment positions, and shortest-arc heading angles over the `50 ms` snapshot interval (`1000 / SNAPSHOT_RATE`).
- **Canvas 2D Renderer (`src/client/renderer.ts`)**:
  - Pre-renders a seamless hexagonal tile onto an offscreen canvas (`CanvasPattern`) for single-call background fills.
  - Dynamically zooms out as player mass increases (`targetZoom` down to `0.58`).
  - Renders food pellets with sinusoidal pulsing, snakes tail-to-head with glossy highlights and boost auras, directional eyes, personality-colored nameplates, pulsing red arena border, and a circular radar minimap.
- **Modals & HUD (`index.html`, `src/client/main.ts`, `src/client/style.css`)**:
  - The kill feed (`#kill-feed`) shows the 5 most recent `killfeed` events below the stat pills; each entry fades out after 6 s, and entries involving the local player are highlighted (cyan for your kills, red for your death).
  - Lobby and game-over overlays use native `<dialog>` elements opened via `showModal()` with `closedby="none"` and a `cancel` listener fallback so `Esc` cannot leave a player stranded without a snake.

## Key Invariants

- **`src/shared/constants.ts`** is the single source of truth for arena dimensions, physics speeds, turn rates, scaling formulas, skins, and tick/snapshot rates.
- **Arc-length body sampling**: Snake segments are always resampled at fixed arc-length spacing along the path buffer so boosting and turning never stretch or bunch segments.
- **No self-collision**: Crossing your own body is always safe; only arena boundary and head-to-other-body collisions are lethal.
- **Native `<dialog>` modals**: Always open modals with `showModal()`, never add redundant `role="dialog"` or `aria-modal`, and always scope `display` rules to `dialog[open]`.

