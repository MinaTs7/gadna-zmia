# WebSocket Wire Protocol

All real-time communication occurs over a JSON WebSocket connection at `/ws`. Type definitions live in [`src/shared/protocol.ts`](../src/shared/protocol.ts).

## Client → Server (`ClientMessage`)

### `join`
Spawns (or respawns) the client's snake in the arena.

```json
{
  "type": "join",
  "name": "PlayerOne",
  "skinId": "neon-cyan"
}
```

- `name`: Trimmed and truncated to 18 characters on the server (defaults to `"Anonymous"` if empty).
- `skinId`: Must match an ID from `SKINS` in `src/shared/constants.ts`; invalid IDs fall back to a random skin.

### `input`
Sent by the client up to ~30 times per second while alive.

```json
{
  "type": "input",
  "angle": 1.234,
  "boosting": false
}
```

- `angle`: Desired heading in radians (`Math.atan2(dy, dx)` from screen center).
- `boosting`: `true` while the player holds click, `Space`, `W`, `ArrowUp`, or touch.

### `ping`
Latency probe sent every 2 seconds.

```json
{
  "type": "ping",
  "t": 1732790000123.4
}
```

---

## Server → Client (`ServerMessage`)

### `welcome`
Sent once immediately after WebSocket connection.

```json
{
  "type": "welcome",
  "id": "p_1",
  "worldRadius": 4800
}
```

### `state`
Broadcast at `SNAPSHOT_RATE` (`20 Hz`) with viewport-culled entities around the player's camera (or last death position while in a modal).

```json
{
  "type": "state",
  "tick": 420,
  "selfId": "p_1",
  "cameraX": 120.4,
  "cameraY": -88.1,
  "snakes": [
    {
      "id": "bot_3",
      "name": "ViperX",
      "skinId": "plasma",
      "angle": 0.412,
      "radius": 15.2,
      "mass": 42.5,
      "boosting": false,
      "botPersonality": "aggressive",
      "abilities": { "shield": 6.4 },
      "points": [120.4, -88.1, 113.2, -91.0]
    }
  ],
  "foods": [
    {
      "id": 981,
      "x": 145.0,
      "y": -70.5,
      "value": 2.4,
      "color": "#ff595e",
      "isLoot": true
    }
  ],
  "abilities": [
    {
      "id": 12,
      "type": "aura",
      "x": 210.0,
      "y": -40.5
    }
  ],
  "leaderboard": [
    { "id": "p_1", "name": "PlayerOne", "length": 450, "isBot": false }
  ],
  "minimap": [
    { "x": 0.025, "y": -0.018, "isSelf": true, "isLeader": true }
  ],
  "playerCount": 1,
  "totalSnakes": 22,
  "selfRank": 1,
  "selfKills": 2
}
```

- `snakes[].points`: Flattened `[x0, y0, x1, y1, ...]` coordinates starting from the head (`index 0`).
- `snakes[].botPersonality`: Present only on bot snakes (`"stupid" | "passive" | "defensive" | "aggressive" | "greedy"`); omitted for human players.
- `snakes[].abilities`: Optional map of active ability timers in seconds (`"magnet" | "shield" | "speed" | "aura"`), omitted when no abilities are active.
- `abilities[]`: Visible arena ability pickups (`type`: `"magnet" | "shield" | "speed" | "aura"`).
- `minimap[].x` / `y`: Normalized arena coordinates in `[-1, 1]`.

### `dead`
Sent when the client's snake collides with the arena wall or another snake's body.

```json
{
  "type": "dead",
  "summary": {
    "finalLength": 840,
    "survivalSeconds": 95,
    "kills": 3,
    "killedBy": "NeonFang",
    "bestRank": 2
  }
}
```

### `killfeed`
Broadcast to **every** connected client whenever a snake is eliminated by another snake (including Aura Mode eliminations), or when a human player hits the arena wall (bot wall deaths are not announced, to keep the feed readable).

```json
{
  "type": "killfeed",
  "entry": {
    "killerId": "bot_7",
    "killerName": "NeonFang",
    "victimId": "p_1",
    "victimName": "PlayerOne",
    "victimLength": 840
  }
}
```

- `killerId` / `killerName`: `null` when the victim hit the arena wall.
- `victimLength`: The victim's displayed length (`massToLength(mass)`) at the moment of death.
- Clients compare `killerId` / `victimId` against the `welcome` id to highlight their own kills and deaths.

### `pong`
Echoes the client's `ping` timestamp `t`.

```json
{
  "type": "pong",
  "t": 1732790000123.4
}
```
