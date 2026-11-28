# AI Bots & Personalities

Bot logic lives in [`src/server/bot.ts`](../src/server/bot.ts) and is invoked every simulation tick by [`GameWorld.step`](../src/server/world.ts). Bots obey the exact same speed, turn rate, boost drain, and collision rules as human players.

## Population Management

- `GameWorld.maintainBotPopulation` keeps the arena populated up to `TARGET_SNAKE_COUNT` (`22` total snakes including human players).
- Each newly spawned bot receives a random name from `BOT_NAMES`, a random skin from `SKINS`, initial mass between `25` and `69`, and a weighted random `BotPersonality` via `pickBotPersonality()`.

## Decision Loop

Each bot updates its steering whenever its `botDecisionTimer` expires (randomized between `reactionMin` and `reactionMax` per archetype):

1. **Arena Wall Avoidance**: If within `wallMargin + radius × 2` of `WORLD_RADIUS`, steer back toward `(0, 0)` and stop boosting.
2. **Food, Loot & Ability Pre-Scan**: Finds the highest-scoring pellet or ability orb within `foodSearchRadius`, weighting death loot (`isLoot`) by `lootWeight` and treating nearby abilities as high-value pickups. Knowing whether loot/abilities are nearby allows archetypes like `greedy` to drop danger attentiveness when chasing fresh targets.
3. **360° Proximity Radar**: With probability `attentiveness` (or `lootAttentiveness` when loot/abilities are in sight) and when the bot lacks active `Shield` or `Aura Mode` body immunity, scans all rival snake segments within `dangerBase + radius × dangerRadiusMult` in **all directions (360°)** (expanding range by `1.45×` and repulsion by `2.2×` for rivals in `Aura Mode`), summing inverse-distance-squared repulsion vectors away from nearby bodies plus `dodgeNoise`. High-defense bots may trigger a short defensive boost burst if a rival gets closer than `defensiveBoostRange + radius`.
4. **Aggressive Interception**: Archetypes with `huntRange > 0` (`aggressive`) look for the nearest rival head within `huntRange` (and `> 95 px` away), project a lead point `115 px` ahead of that rival's current heading, and steer/boost to cut across their path.
5. **Foraging & Wandering**: Steers toward the best food pellet (boosting for loot at `lootBoostChance`) or smoothly perturbs `botWanderAngle` by `wanderJitter`.

## Personality Profiles

| Personality | Spawn Weight | Reaction | 360° Radar | Attentiveness (Loot) | Food Range (Loot Wt) | Special Behavior | Nameplate Color |
| :--- | :---: | :---: | :---: | :---: | :---: | :--- | :--- |
| **`stupid`** | 25% | 420–680 ms | `90 + 1.1r` | 55% (45%) | 300 px (2.0×) | Heavy wobble (`±0.65`), occasional random boost | Slate gray (`#94a3b8`) |
| **`passive`** | 30% | 240–380 ms | `155 + 1.8r` | 90% (85%) | 420 px (2.2×) | Calm grazer, rarely boosts | Soft green (`#86efac`) |
| **`defensive`** | 20% | 150–250 ms | `215 + 2.4r` | 96% (94%) | 390 px (1.8×) | Wide radar, large wall margin, defensive boost bursts | Sky blue (`#60a5fa`) |
| **`aggressive`** | 15% | 140–230 ms | `145 + 1.6r` | 88% (82%) | 380 px (2.6×) | Intercepts rival heads within `480 px` & boosts to cut off | Coral red (`#fb7185`) |
| **`greedy`** | 10% | 180–280 ms | `140 + 1.5r` | 85% (65%) | 600 px (5.0×) | Long-range loot vulture, boosts eagerly & gets tunnel vision on loot | Gold (`#facc15`) |
