import {
  ABILITY_DEFINITIONS,
  ABILITY_MAGNET_PULL_SPEED,
  ABILITY_MAGNET_RADIUS,
  ABILITY_PICKUP_RADIUS,
  ABILITY_RESPAWN_INTERVAL,
  ABILITY_SPEED_BOOST_SPEED,
  ABILITY_TYPES,
  BASE_SPEED,
  BOOST_DROP_INTERVAL,
  BOOST_MASS_LOSS_PER_SEC,
  BOOST_SPEED,
  BOT_NAMES,
  FOOD_COLORS,
  FOOD_MAGNET_RADIUS,
  INITIAL_MASS,
  MAX_FOOD_COUNT,
  MIN_BOOST_MASS,
  SKINS,
  TARGET_ABILITY_COUNT,
  TARGET_FOOD_COUNT,
  TARGET_SNAKE_COUNT,
  VIEWPORT_CULL_MARGIN,
  WORLD_RADIUS,
  getSegmentSpacing,
  getSnakeRadius,
  getTargetSegmentCount,
  getTurnSpeed,
  massToLength,
} from '../shared/constants.js';
import type {
  AbilitySnapshot,
  AbilityType,
  ActiveAbilities,
  DeathSummary,
  FoodSnapshot,
  KillFeedEntry,
  LeaderboardEntry,
  MinimapDot,
  Point,
  ServerMessage,
  SnakeSnapshot,
} from '../shared/protocol.js';
import { type BotPersonality, pickBotPersonality, updateBotSteering } from './bot.js';

export interface SnakeEntity {
  id: string;
  name: string;
  skinId: string;
  isBot: boolean;
  x: number;
  y: number;
  angle: number;
  targetAngle: number;
  mass: number;
  boosting: boolean;
  wantsBoost: boolean;
  alive: boolean;
  boostDropTimer: number;
  spawnTime: number;
  kills: number;
  bestRank: number;
  /** Dense head-to-tail polyline for smooth arc-length segment sampling */
  path: Point[];
  /** Sampled evenly-spaced body segments starting at head (index 0) */
  segments: Point[];
  /** Bounding box for fast viewport culling & collision pre-checks */
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  /** Bot-specific persistent AI memory */
  botPersonality: BotPersonality;
  botWanderAngle: number;
  botDecisionTimer: number;
  botBoostTimer: number;
  /** Remaining duration (seconds) for each ability */
  abilities: Record<AbilityType, number>;
}

export interface FoodEntity {
  id: number;
  x: number;
  y: number;
  value: number;
  color: string;
  isLoot: boolean;
}

export interface AbilityEntity {
  id: number;
  type: AbilityType;
  x: number;
  y: number;
}

export interface DeathEvent {
  snakeId: string;
  summary: DeathSummary;
  x: number;
  y: number;
  /** Kill feed entry, or null when the death is not worth announcing (a bot hitting the wall) */
  feed: KillFeedEntry | null;
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function randomInCircle(maxRadius: number): Point {
  const r = Math.sqrt(Math.random()) * maxRadius;
  const theta = Math.random() * Math.PI * 2;
  return { x: Math.cos(theta) * r, y: Math.sin(theta) * r };
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function serializeActiveAbilities(abilities: Record<AbilityType, number>): ActiveAbilities | undefined {
  let active: ActiveAbilities | undefined;
  for (const type of ABILITY_TYPES) {
    const remaining = abilities[type];
    if (remaining > 0) {
      if (!active) active = {};
      active[type] = round1(remaining);
    }
  }
  return active;
}

export class GameWorld {
  public tick = 0;
  public snakes = new Map<string, SnakeEntity>();
  public foods = new Map<number, FoodEntity>();
  public abilities = new Map<number, AbilityEntity>();
  private nextFoodId = 1;
  private nextAbilityId = 1;
  private abilitySpawnTimer = 0;
  private nextBotId = 1;
  private leaderboard: LeaderboardEntry[] = [];
  private minimap: MinimapDot[] = [];

  constructor() {
    this.replenishFood();
    this.replenishAbilities(0, true);
    this.maintainBotPopulation();
  }

  public spawnSnake(
    id: string,
    rawName: string,
    skinId: string,
    isBot: boolean,
    initialMass = INITIAL_MASS
  ): SnakeEntity {
    const cleanName = (rawName || 'Anonymous').trim().slice(0, 18) || 'Anonymous';
    const validSkin = SKINS.some((s) => s.id === skinId)
      ? skinId
      : SKINS[Math.floor(Math.random() * SKINS.length)].id;

    // Try a few random positions to avoid spawning directly on top of another snake
    let spawn = randomInCircle(WORLD_RADIUS * 0.72);
    for (let attempt = 0; attempt < 12; attempt++) {
      const candidate = randomInCircle(WORLD_RADIUS * 0.72);
      if (this.isSafeSpawn(candidate.x, candidate.y, 180)) {
        spawn = candidate;
        break;
      }
    }

    const angle = Math.random() * Math.PI * 2;
    const radius = getSnakeRadius(initialMass);
    const segCount = getTargetSegmentCount(initialMass);
    const spacing = getSegmentSpacing(radius);

    const path: Point[] = [];
    const segments: Point[] = [];
    for (let i = 0; i < segCount; i++) {
      const px = spawn.x - Math.cos(angle) * spacing * i;
      const py = spawn.y - Math.sin(angle) * spacing * i;
      path.push({ x: px, y: py });
      segments.push({ x: px, y: py });
    }

    const snake: SnakeEntity = {
      id,
      name: cleanName,
      skinId: validSkin,
      isBot,
      x: spawn.x,
      y: spawn.y,
      angle,
      targetAngle: angle,
      mass: initialMass,
      boosting: false,
      wantsBoost: false,
      alive: true,
      boostDropTimer: 0,
      spawnTime: Date.now(),
      kills: 0,
      bestRank: Math.max(1, this.snakes.size + 1),
      path,
      segments,
      minX: spawn.x,
      maxX: spawn.x,
      minY: spawn.y,
      maxY: spawn.y,
      botPersonality: isBot ? pickBotPersonality() : 'passive',
      botWanderAngle: angle,
      botDecisionTimer: 0,
      botBoostTimer: 0,
      abilities: { magnet: 0, shield: 0, speed: 0, aura: 0 },
    };

    this.recomputeBounds(snake);
    this.snakes.set(id, snake);
    return snake;
  }

  public removeSnake(id: string): void {
    this.snakes.delete(id);
  }

  public setPlayerInput(id: string, angle: number, boosting: boolean): void {
    const snake = this.snakes.get(id);
    if (!snake || !snake.alive) return;
    if (Number.isFinite(angle)) {
      snake.targetAngle = angle;
    }
    snake.wantsBoost = Boolean(boosting);
  }

  public step(dt: number): DeathEvent[] {
    this.tick++;
    const deaths: DeathEvent[] = [];

    // 1. Update AI bots
    for (const snake of this.snakes.values()) {
      if (snake.alive && snake.isBot) {
        updateBotSteering(snake, this, dt);
      }
    }

    // 2. Tick active abilities, move all snakes & handle boost mass drain
    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;

      for (const type of ABILITY_TYPES) {
        if (snake.abilities[type] > 0) {
          snake.abilities[type] = Math.max(0, snake.abilities[type] - dt);
        }
      }

      const hasSpeedBoost = snake.abilities.speed > 0;
      const canBoost = !hasSpeedBoost && snake.wantsBoost && snake.mass > MIN_BOOST_MASS;
      snake.boosting = canBoost;

      const turnSpeed = getTurnSpeed(snake.mass);
      const diff = normalizeAngle(snake.targetAngle - snake.angle);
      const maxStep = turnSpeed * dt;
      if (Math.abs(diff) <= maxStep) {
        snake.angle = snake.targetAngle;
      } else {
        snake.angle = normalizeAngle(snake.angle + Math.sign(diff) * maxStep);
      }

      const speed = hasSpeedBoost
        ? ABILITY_SPEED_BOOST_SPEED
        : snake.boosting
          ? BOOST_SPEED
          : BASE_SPEED;
      snake.x += Math.cos(snake.angle) * speed * dt;
      snake.y += Math.sin(snake.angle) * speed * dt;

      if (snake.boosting) {
        const loss = BOOST_MASS_LOSS_PER_SEC * dt;
        snake.mass = Math.max(MIN_BOOST_MASS, snake.mass - loss);
        snake.boostDropTimer += dt;
        if (snake.boostDropTimer >= BOOST_DROP_INTERVAL) {
          snake.boostDropTimer -= BOOST_DROP_INTERVAL;
          const tail = snake.segments[snake.segments.length - 1] ?? { x: snake.x, y: snake.y };
          const skin = SKINS.find((s) => s.id === snake.skinId);
          const color = skin ? skin.colors[0] : FOOD_COLORS[0];
          this.spawnFood(
            tail.x + (Math.random() - 0.5) * 10,
            tail.y + (Math.random() - 0.5) * 10,
            1.2,
            color,
            true
          );
        }
      } else {
        snake.boostDropTimer = 0;
      }

      // Prepend new head to path & resample body segments
      snake.path.unshift({ x: snake.x, y: snake.y });
      this.resampleSegments(snake);
      this.recomputeBounds(snake);
    }

    // 3. Eat food (with normal or Magnet-boosted pull) & collect ability orbs
    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const radius = getSnakeRadius(snake.mass);
      const eatDistSq = (radius + 12) * (radius + 12);
      const hasMagnet = snake.abilities.magnet > 0;
      const magnetRadius = hasMagnet ? ABILITY_MAGNET_RADIUS : FOOD_MAGNET_RADIUS;
      const pullSpeed = hasMagnet ? ABILITY_MAGNET_PULL_SPEED : 280;
      const magnetDistSq = (radius + magnetRadius) * (radius + magnetRadius);

      for (const food of this.foods.values()) {
        const dx = snake.x - food.x;
        const dy = snake.y - food.y;
        const distSq = dx * dx + dy * dy;

        if (distSq <= eatDistSq) {
          snake.mass += food.value;
          this.foods.delete(food.id);
        } else if (distSq <= magnetDistSq) {
          const dist = Math.sqrt(distSq) || 1;
          const pull = pullSpeed * dt;
          food.x += (dx / dist) * pull;
          food.y += (dy / dist) * pull;
        }
      }

      const abilityPickupSq = (radius + ABILITY_PICKUP_RADIUS) * (radius + ABILITY_PICKUP_RADIUS);
      for (const ability of this.abilities.values()) {
        const dx = snake.x - ability.x;
        const dy = snake.y - ability.y;
        if (dx * dx + dy * dy <= abilityPickupSq) {
          snake.abilities[ability.type] = ABILITY_DEFINITIONS[ability.type].duration;
          this.abilities.delete(ability.id);
        }
      }
    }

    // 4. Collisions (arena wall + head/body vs other snakes + Shield & Aura Mode)
    const pendingDeaths: Array<{ snake: SnakeEntity; killer: SnakeEntity | null; reason: string }> = [];
    const markedDead = new Set<string>();
    const queueDeath = (snake: SnakeEntity, killer: SnakeEntity | null, reason: string) => {
      if (markedDead.has(snake.id)) return;
      markedDead.add(snake.id);
      pendingDeaths.push({ snake, killer, reason });
    };

    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const radius = getSnakeRadius(snake.mass);

      // Arena boundary check (always lethal, even with Shield or Aura Mode)
      const distFromCenter = Math.hypot(snake.x, snake.y);
      if (distFromCenter + radius > WORLD_RADIUS) {
        queueDeath(snake, null, 'Arena Wall');
        continue;
      }

      const hasShield = snake.abilities.shield > 0;
      const hasAura = snake.abilities.aura > 0;

      // Aura Mode: any contact with a non-shielded, non-aura snake eliminates them
      if (hasAura) {
        for (const other of this.snakes.values()) {
          if (!other.alive || other.id === snake.id || markedDead.has(other.id)) continue;
          if (other.abilities.shield > 0 || other.abilities.aura > 0) continue;

          const otherRadius = getSnakeRadius(other.mass);
          if (this.snakesTouch(snake, radius, other, otherRadius)) {
            queueDeath(other, snake, snake.name);
          }
        }
        continue;
      }

      // Shield: survive bumping into other snakes
      if (hasShield) {
        continue;
      }

      // Standard head vs other snakes' segments
      for (const other of this.snakes.values()) {
        if (!other.alive || other.id === snake.id) continue;
        if (this.headHitsBody(snake, radius, other)) {
          queueDeath(snake, other, other.name);
          break;
        }
      }
    }

    // 5. Process deaths & spawn loot trails
    for (const { snake, killer, reason } of pendingDeaths) {
      if (!snake.alive) continue;
      snake.alive = false;

      if (killer && killer.alive) {
        killer.kills += 1;
      }

      this.dropDeathLoot(snake);

      // Announce every snake-vs-snake kill and human wall deaths; bot wall deaths would only spam the feed
      const feed: KillFeedEntry | null =
        killer || !snake.isBot
          ? {
              killerId: killer ? killer.id : null,
              killerName: killer ? killer.name : null,
              victimId: snake.id,
              victimName: snake.name,
              victimLength: massToLength(snake.mass),
            }
          : null;

      deaths.push({
        snakeId: snake.id,
        x: snake.x,
        y: snake.y,
        feed,
        summary: {
          finalLength: massToLength(snake.mass),
          survivalSeconds: Math.max(1, Math.floor((Date.now() - snake.spawnTime) / 1000)),
          kills: snake.kills,
          killedBy: reason,
          bestRank: snake.bestRank,
        },
      });

      this.snakes.delete(snake.id);
    }

    // 6. Replenish ambient food, abilities & bot population
    this.replenishFood();
    this.replenishAbilities(dt);
    this.maintainBotPopulation();

    // 7. Recompute leaderboard & minimap
    this.updateLeaderboardAndMinimap();

    return deaths;
  }

  public buildStateMessage(
    selfId: string | null,
    fallbackX: number,
    fallbackY: number
  ): ServerMessage {
    const selfSnake = selfId ? this.snakes.get(selfId) : undefined;
    const cameraX = selfSnake ? selfSnake.x : fallbackX;
    const cameraY = selfSnake ? selfSnake.y : fallbackY;

    // Larger snakes zoom out more, so send a proportionally larger viewport window
    const zoomScale = selfSnake
      ? Math.min(1.65, 1 + Math.max(0, selfSnake.mass - INITIAL_MASS) / 450)
      : 1.1;
    const halfW = 920 * zoomScale + VIEWPORT_CULL_MARGIN;
    const halfH = 580 * zoomScale + VIEWPORT_CULL_MARGIN;

    const minX = cameraX - halfW;
    const maxX = cameraX + halfW;
    const minY = cameraY - halfH;
    const maxY = cameraY + halfH;

    const visibleSnakes: SnakeSnapshot[] = [];
    for (const snake of this.snakes.values()) {
      if (!snake.alive) continue;
      const r = getSnakeRadius(snake.mass);
      if (
        snake.maxX + r < minX ||
        snake.minX - r > maxX ||
        snake.maxY + r < minY ||
        snake.minY - r > maxY
      ) {
        continue;
      }

      const points: number[] = new Array(snake.segments.length * 2);
      for (let i = 0; i < snake.segments.length; i++) {
        points[i * 2] = round1(snake.segments[i].x);
        points[i * 2 + 1] = round1(snake.segments[i].y);
      }

      const activeAbilities = serializeActiveAbilities(snake.abilities);
      visibleSnakes.push({
        id: snake.id,
        name: snake.name,
        skinId: snake.skinId,
        angle: Math.round(snake.angle * 1000) / 1000,
        radius: round1(r),
        mass: round1(snake.mass),
        boosting: snake.boosting,
        ...(snake.isBot ? { botPersonality: snake.botPersonality } : {}),
        ...(activeAbilities ? { abilities: activeAbilities } : {}),
        points,
      });
    }

    const visibleFoods: FoodSnapshot[] = [];
    for (const food of this.foods.values()) {
      if (food.x < minX || food.x > maxX || food.y < minY || food.y > maxY) {
        continue;
      }
      visibleFoods.push({
        id: food.id,
        x: round1(food.x),
        y: round1(food.y),
        value: round1(food.value),
        color: food.color,
        isLoot: food.isLoot,
      });
    }

    const visibleAbilities: AbilitySnapshot[] = [];
    for (const ability of this.abilities.values()) {
      if (ability.x < minX || ability.x > maxX || ability.y < minY || ability.y > maxY) {
        continue;
      }
      visibleAbilities.push({
        id: ability.id,
        type: ability.type,
        x: round1(ability.x),
        y: round1(ability.y),
      });
    }

    let selfRank = 0;
    let playerCount = 0;
    for (const snake of this.snakes.values()) {
      if (!snake.isBot) playerCount++;
    }

    if (selfSnake) {
      const sorted = Array.from(this.snakes.values()).sort((a, b) => b.mass - a.mass);
      selfRank = sorted.findIndex((s) => s.id === selfSnake.id) + 1;
      if (selfRank > 0 && selfRank < selfSnake.bestRank) {
        selfSnake.bestRank = selfRank;
      }
    }

    const minimap = this.minimap.map((dot, idx) => ({
      ...dot,
      isSelf: selfSnake ? idx === this.getSnakeMinimapIndex(selfSnake.id) : false,
    }));

    return {
      type: 'state',
      tick: this.tick,
      selfId: selfSnake ? selfSnake.id : null,
      cameraX: round1(cameraX),
      cameraY: round1(cameraY),
      snakes: visibleSnakes,
      foods: visibleFoods,
      abilities: visibleAbilities,
      leaderboard: this.leaderboard,
      minimap,
      playerCount,
      totalSnakes: this.snakes.size,
      selfRank,
      selfKills: selfSnake ? selfSnake.kills : 0,
    };
  }

  private snakeMinimapOrder: string[] = [];

  private getSnakeMinimapIndex(id: string): number {
    return this.snakeMinimapOrder.indexOf(id);
  }

  private updateLeaderboardAndMinimap(): void {
    const sorted = Array.from(this.snakes.values())
      .filter((s) => s.alive)
      .sort((a, b) => b.mass - a.mass);

    this.leaderboard = sorted.slice(0, 10).map((s) => ({
      id: s.id,
      name: s.name,
      length: massToLength(s.mass),
      isBot: s.isBot,
    }));

    const leaderId = sorted[0]?.id;
    this.snakeMinimapOrder = sorted.map((s) => s.id);
    this.minimap = sorted.map((s) => ({
      x: Math.round((s.x / WORLD_RADIUS) * 1000) / 1000,
      y: Math.round((s.y / WORLD_RADIUS) * 1000) / 1000,
      isSelf: false,
      isLeader: s.id === leaderId,
    }));
  }

  private resampleSegments(snake: SnakeEntity): void {
    const radius = getSnakeRadius(snake.mass);
    const targetCount = getTargetSegmentCount(snake.mass);
    const spacing = getSegmentSpacing(radius);

    const segments: Point[] = [{ x: snake.path[0].x, y: snake.path[0].y }];
    let pathIdx = 0;
    let prevX = snake.path[0].x;
    let prevY = snake.path[0].y;
    let distSinceLast = 0;

    while (segments.length < targetCount && pathIdx < snake.path.length - 1) {
      const next = snake.path[pathIdx + 1];
      const dx = next.x - prevX;
      const dy = next.y - prevY;
      const segLen = Math.hypot(dx, dy);

      if (segLen === 0) {
        pathIdx++;
        continue;
      }

      if (distSinceLast + segLen >= spacing) {
        const remain = spacing - distSinceLast;
        const t = remain / segLen;
        const nx = prevX + dx * t;
        const ny = prevY + dy * t;
        segments.push({ x: nx, y: ny });
        prevX = nx;
        prevY = ny;
        distSinceLast = 0;
      } else {
        distSinceLast += segLen;
        prevX = next.x;
        prevY = next.y;
        pathIdx++;
      }
    }

    // If snake grew faster than path history, pad tail slightly
    while (segments.length < targetCount) {
      const last = segments[segments.length - 1];
      segments.push({ x: last.x, y: last.y });
    }

    // Trim unused path history to keep memory bounded
    if (pathIdx + 8 < snake.path.length) {
      snake.path.length = pathIdx + 8;
    }

    snake.segments = segments;
  }

  private recomputeBounds(snake: SnakeEntity): void {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;
    for (const seg of snake.segments) {
      if (seg.x < minX) minX = seg.x;
      if (seg.x > maxX) maxX = seg.x;
      if (seg.y < minY) minY = seg.y;
      if (seg.y > maxY) maxY = seg.y;
    }
    snake.minX = minX;
    snake.maxX = maxX;
    snake.minY = minY;
    snake.maxY = maxY;
  }

  private spawnFood(
    x: number,
    y: number,
    value: number,
    color: string,
    isLoot: boolean
  ): void {
    if (this.foods.size >= MAX_FOOD_COUNT) return;
    // Clamp inside arena
    const dist = Math.hypot(x, y);
    const maxR = WORLD_RADIUS - 35;
    if (dist > maxR && dist > 0) {
      x = (x / dist) * maxR;
      y = (y / dist) * maxR;
    }
    const id = this.nextFoodId++;
    this.foods.set(id, { id, x, y, value, color, isLoot });
  }

  private dropDeathLoot(snake: SnakeEntity): void {
    const skin = SKINS.find((s) => s.id === snake.skinId);
    const colors = skin ? skin.colors : FOOD_COLORS;
    const totalDropMass = Math.max(10, snake.mass * 0.65);
    const step = Math.max(1, Math.floor(snake.segments.length / 45));
    const dropCount = Math.max(4, Math.ceil(snake.segments.length / step));
    const valuePerDrop = Math.min(6, Math.max(1.8, totalDropMass / dropCount));

    for (let i = 0; i < snake.segments.length; i += step) {
      const seg = snake.segments[i];
      const jitter = getSnakeRadius(snake.mass) * 0.7;
      const color = colors[i % colors.length];
      this.spawnFood(
        seg.x + (Math.random() - 0.5) * jitter,
        seg.y + (Math.random() - 0.5) * jitter,
        valuePerDrop,
        color,
        true
      );
    }
  }

  private replenishFood(): void {
    while (this.foods.size < TARGET_FOOD_COUNT) {
      const pos = randomInCircle(WORLD_RADIUS - 60);
      const isMedium = Math.random() < 0.16;
      const value = isMedium ? 1.8 + Math.random() * 1.4 : 0.7 + Math.random() * 0.7;
      const color = FOOD_COLORS[Math.floor(Math.random() * FOOD_COLORS.length)];
      this.spawnFood(pos.x, pos.y, value, color, false);
    }
  }

  private maintainBotPopulation(): void {
    const total = this.snakes.size;
    if (total < TARGET_SNAKE_COUNT) {
      const needed = TARGET_SNAKE_COUNT - total;
      for (let i = 0; i < needed; i++) {
        const botId = `bot_${this.nextBotId++}`;
        const name = BOT_NAMES[Math.floor(Math.random() * BOT_NAMES.length)];
        const skin = SKINS[Math.floor(Math.random() * SKINS.length)].id;
        // Vary initial bot mass slightly so the arena feels alive immediately
        const startMass = INITIAL_MASS + Math.floor(Math.random() * 45);
        this.spawnSnake(botId, name, skin, true, startMass);
      }
    }
  }

  private headHitsBody(snake: SnakeEntity, radius: number, other: SnakeEntity): boolean {
    const otherRadius = getSnakeRadius(other.mass);
    const pad = radius + otherRadius;

    if (
      snake.x + pad < other.minX ||
      snake.x - pad > other.maxX ||
      snake.y + pad < other.minY ||
      snake.y - pad > other.maxY
    ) {
      return false;
    }

    const hitDist = (radius + otherRadius) * 0.78;
    const hitDistSq = hitDist * hitDist;

    for (let i = 0; i < other.segments.length; i++) {
      const seg = other.segments[i];
      const dx = snake.x - seg.x;
      const dy = snake.y - seg.y;
      if (dx * dx + dy * dy <= hitDistSq) {
        return true;
      }
    }
    return false;
  }

  private snakesTouch(
    a: SnakeEntity,
    aRadius: number,
    b: SnakeEntity,
    bRadius: number
  ): boolean {
    const touchDist = (aRadius + bRadius) * 0.85;
    if (
      a.maxX + touchDist < b.minX ||
      a.minX - touchDist > b.maxX ||
      a.maxY + touchDist < b.minY ||
      a.minY - touchDist > b.maxY
    ) {
      return false;
    }

    const touchDistSq = touchDist * touchDist;
    for (let i = 0; i < a.segments.length; i++) {
      const segA = a.segments[i];
      if (
        segA.x + touchDist < b.minX ||
        segA.x - touchDist > b.maxX ||
        segA.y + touchDist < b.minY ||
        segA.y - touchDist > b.maxY
      ) {
        continue;
      }
      for (let j = 0; j < b.segments.length; j++) {
        const segB = b.segments[j];
        const dx = segA.x - segB.x;
        const dy = segA.y - segB.y;
        if (dx * dx + dy * dy <= touchDistSq) {
          return true;
        }
      }
    }
    return false;
  }

  private replenishAbilities(dt: number, immediate = false): void {
    if (immediate) {
      while (this.abilities.size < TARGET_ABILITY_COUNT) {
        this.spawnRandomAbility();
      }
      return;
    }

    if (this.abilities.size >= TARGET_ABILITY_COUNT) {
      this.abilitySpawnTimer = 0;
      return;
    }

    this.abilitySpawnTimer += dt;
    while (this.abilities.size < TARGET_ABILITY_COUNT && this.abilitySpawnTimer >= ABILITY_RESPAWN_INTERVAL) {
      this.abilitySpawnTimer -= ABILITY_RESPAWN_INTERVAL;
      this.spawnRandomAbility();
    }
  }

  private spawnRandomAbility(): void {
    let pos = randomInCircle(WORLD_RADIUS - 160);
    for (let attempt = 0; attempt < 8; attempt++) {
      const candidate = randomInCircle(WORLD_RADIUS - 160);
      if (this.isSafeSpawn(candidate.x, candidate.y, 120)) {
        pos = candidate;
        break;
      }
    }
    const type = ABILITY_TYPES[Math.floor(Math.random() * ABILITY_TYPES.length)];
    const id = this.nextAbilityId++;
    this.abilities.set(id, { id, type, x: pos.x, y: pos.y });
  }

  private isSafeSpawn(x: number, y: number, clearance: number): boolean {
    const cSq = clearance * clearance;
    for (const snake of this.snakes.values()) {
      for (let i = 0; i < snake.segments.length; i += 2) {
        const seg = snake.segments[i];
        const dx = x - seg.x;
        const dy = y - seg.y;
        if (dx * dx + dy * dy < cSq) {
          return false;
        }
      }
    }
    return true;
  }
}
