import { MIN_BOOST_MASS, WORLD_RADIUS, getSnakeRadius } from '../shared/constants.js';
import type { BotPersonality } from '../shared/protocol.js';
import type { GameWorld, SnakeEntity } from './world.js';

export type { BotPersonality };

interface BotProfile {
  weight: number;
  reactionMin: number;
  reactionMax: number;
  dangerBase: number;
  dangerRadiusMult: number;
  attentiveness: number;
  lootAttentiveness: number;
  dodgeNoise: number;
  defensiveBoostChance: number;
  defensiveBoostRange: number;
  defensiveBoostDuration: number;
  wallMargin: number;
  foodSearchRadius: number;
  lootWeight: number;
  foodNoise: number;
  lootBoostChance: number;
  lootBoostDuration: number;
  wanderJitter: number;
  randomBoostChance: number;
  huntRange: number;
}

export const BOT_PROFILES: Record<BotPersonality, BotProfile> = {
  stupid: {
    weight: 25,
    reactionMin: 0.42,
    reactionMax: 0.68,
    dangerBase: 90,
    dangerRadiusMult: 1.1,
    attentiveness: 0.55,
    lootAttentiveness: 0.45,
    dodgeNoise: 0.65,
    defensiveBoostChance: 0,
    defensiveBoostRange: 0,
    defensiveBoostDuration: 0,
    wallMargin: 240,
    foodSearchRadius: 300,
    lootWeight: 2.0,
    foodNoise: 0.35,
    lootBoostChance: 0.08,
    lootBoostDuration: 0.25,
    wanderJitter: 1.15,
    randomBoostChance: 0.06,
    huntRange: 0,
  },
  passive: {
    weight: 30,
    reactionMin: 0.24,
    reactionMax: 0.38,
    dangerBase: 155,
    dangerRadiusMult: 1.8,
    attentiveness: 0.9,
    lootAttentiveness: 0.85,
    dodgeNoise: 0.25,
    defensiveBoostChance: 0.05,
    defensiveBoostRange: 85,
    defensiveBoostDuration: 0.18,
    wallMargin: 310,
    foodSearchRadius: 420,
    lootWeight: 2.2,
    foodNoise: 0.15,
    lootBoostChance: 0.06,
    lootBoostDuration: 0.22,
    wanderJitter: 0.65,
    randomBoostChance: 0,
    huntRange: 0,
  },
  defensive: {
    weight: 20,
    reactionMin: 0.15,
    reactionMax: 0.25,
    dangerBase: 215,
    dangerRadiusMult: 2.4,
    attentiveness: 0.96,
    lootAttentiveness: 0.94,
    dodgeNoise: 0.14,
    defensiveBoostChance: 0.45,
    defensiveBoostRange: 115,
    defensiveBoostDuration: 0.22,
    wallMargin: 360,
    foodSearchRadius: 390,
    lootWeight: 1.8,
    foodNoise: 0.12,
    lootBoostChance: 0.05,
    lootBoostDuration: 0.2,
    wanderJitter: 0.5,
    randomBoostChance: 0,
    huntRange: 0,
  },
  aggressive: {
    weight: 15,
    reactionMin: 0.14,
    reactionMax: 0.23,
    dangerBase: 145,
    dangerRadiusMult: 1.6,
    attentiveness: 0.88,
    lootAttentiveness: 0.82,
    dodgeNoise: 0.18,
    defensiveBoostChance: 0.18,
    defensiveBoostRange: 80,
    defensiveBoostDuration: 0.18,
    wallMargin: 300,
    foodSearchRadius: 380,
    lootWeight: 2.6,
    foodNoise: 0.12,
    lootBoostChance: 0.2,
    lootBoostDuration: 0.3,
    wanderJitter: 0.6,
    randomBoostChance: 0,
    huntRange: 480,
  },
  greedy: {
    weight: 10,
    reactionMin: 0.18,
    reactionMax: 0.28,
    dangerBase: 140,
    dangerRadiusMult: 1.5,
    attentiveness: 0.85,
    lootAttentiveness: 0.65,
    dodgeNoise: 0.25,
    defensiveBoostChance: 0.08,
    defensiveBoostRange: 80,
    defensiveBoostDuration: 0.18,
    wallMargin: 290,
    foodSearchRadius: 600,
    lootWeight: 5.0,
    foodNoise: 0.15,
    lootBoostChance: 0.42,
    lootBoostDuration: 0.38,
    wanderJitter: 0.75,
    randomBoostChance: 0,
    huntRange: 0,
  },
};

const PERSONALITY_ENTRIES = Object.entries(BOT_PROFILES) as Array<[BotPersonality, BotProfile]>;
const TOTAL_WEIGHT = PERSONALITY_ENTRIES.reduce((sum, [, p]) => sum + p.weight, 0);

export function pickBotPersonality(): BotPersonality {
  let roll = Math.random() * TOTAL_WEIGHT;
  for (const [personality, profile] of PERSONALITY_ENTRIES) {
    roll -= profile.weight;
    if (roll <= 0) return personality;
  }
  return 'passive';
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

/**
 * Personality-driven AI steering controller with full 360° proximity radar:
 * 1. Avoids the circular arena boundary.
 * 2. Scans all rival segments within a 360° radar radius scaled by personality.
 * 3. Aggressive bots actively intercept nearby rival heads to cut them off.
 * 4. Seeks food/loot or wanders according to the bot's archetype profile.
 */
export function updateBotSteering(bot: SnakeEntity, world: GameWorld, dt: number): void {
  const profile = BOT_PROFILES[bot.botPersonality];

  bot.botDecisionTimer -= dt;
  bot.botBoostTimer = Math.max(0, bot.botBoostTimer - dt);

  if (bot.botDecisionTimer > 0) {
    bot.wantsBoost = bot.botBoostTimer > 0 && bot.mass > MIN_BOOST_MASS + 12;
    return;
  }
  bot.botDecisionTimer =
    profile.reactionMin + Math.random() * (profile.reactionMax - profile.reactionMin);

  const myRadius = getSnakeRadius(bot.mass);

  // 1. Arena wall avoidance
  const distFromCenter = Math.hypot(bot.x, bot.y);
  const wallMargin = profile.wallMargin + myRadius * 2;
  if (distFromCenter > WORLD_RADIUS - wallMargin) {
    const angleToCenter = Math.atan2(-bot.y, -bot.x);
    bot.targetAngle = normalizeAngle(angleToCenter + (Math.random() - 0.5) * 0.4);
    bot.wantsBoost = false;
    return;
  }

  // Pre-scan best food/loot & nearby abilities so bots opportunistically grab power-ups
  let bestScore = -1;
  let bestFoodX = 0;
  let bestFoodY = 0;
  let bestIsLoot = false;
  const searchRadiusSq = profile.foodSearchRadius * profile.foodSearchRadius;

  for (const food of world.foods.values()) {
    const dx = food.x - bot.x;
    const dy = food.y - bot.y;
    const distSq = dx * dx + dy * dy;
    if (distSq > searchRadiusSq) continue;

    const dist = Math.sqrt(distSq) + 25;
    const score = (food.value * (food.isLoot ? profile.lootWeight : 1)) / dist;
    if (score > bestScore) {
      bestScore = score;
      bestFoodX = food.x;
      bestFoodY = food.y;
      bestIsLoot = food.isLoot;
    }
  }

  for (const ability of world.abilities.values()) {
    const dx = ability.x - bot.x;
    const dy = ability.y - bot.y;
    const distSq = dx * dx + dy * dy;
    if (distSq > searchRadiusSq) continue;

    // Down-weight duplicates: if bot already has this ability with >3s left, treat orb as nearly worthless
    const existing = bot.abilities[ability.type];
    const duplicatePenalty = existing > 3 ? 0.05 : 1;

    const dist = Math.sqrt(distSq) + 25;
    const score = (10 * profile.lootWeight * duplicatePenalty) / dist;
    if (score > bestScore) {
      bestScore = score;
      bestFoodX = ability.x;
      bestFoodY = ability.y;
      bestIsLoot = true;
    }
  }

  // 2. Full 360° danger radar (bots with active Shield or Aura Mode ignore normal body collision danger)
  const hasAura = bot.abilities.aura > 0;
  const hasBodyImmunity = bot.abilities.shield > 0 || hasAura;
  const effectiveAttentiveness = bestIsLoot ? profile.lootAttentiveness : profile.attentiveness;
  if (!hasBodyImmunity && Math.random() <= effectiveAttentiveness) {
    const dangerRadius = profile.dangerBase + myRadius * profile.dangerRadiusMult;
    const dangerRadiusSq = dangerRadius * dangerRadius;
    let avoidX = 0;
    let avoidY = 0;
    let closestDangerDist = Infinity;

    for (const other of world.snakes.values()) {
      if (!other.alive || other.id === bot.id) continue;

      const otherHasAura = other.abilities.aura > 0;
      const effectiveRadius = otherHasAura ? dangerRadius * 1.45 : dangerRadius;
      const effectiveRadiusSq = effectiveRadius * effectiveRadius;

      if (
        bot.x + effectiveRadius < other.minX ||
        bot.x - effectiveRadius > other.maxX ||
        bot.y + effectiveRadius < other.minY ||
        bot.y - effectiveRadius > other.maxY
      ) {
        continue;
      }

      const step = other.segments.length > 40 ? 2 : 1;
      const auraMult = otherHasAura ? 2.2 : 1;
      for (let i = 0; i < other.segments.length; i += step) {
        const seg = other.segments[i];
        const dx = bot.x - seg.x;
        const dy = bot.y - seg.y;
        const distSq = dx * dx + dy * dy;

        if (distSq < effectiveRadiusSq && distSq > 1) {
          const dist = Math.sqrt(distSq);
          const weight = ((effectiveRadius - dist) / effectiveRadius) * auraMult;
          avoidX += (dx / dist) * weight * weight;
          avoidY += (dy / dist) * weight * weight;
          if (dist < closestDangerDist) {
            closestDangerDist = dist;
          }
        }
      }
    }

    if (avoidX !== 0 || avoidY !== 0) {
      bot.targetAngle = normalizeAngle(
        Math.atan2(avoidY, avoidX) + (Math.random() - 0.5) * profile.dodgeNoise
      );
      if (
        profile.defensiveBoostChance > 0 &&
        closestDangerDist < profile.defensiveBoostRange + myRadius &&
        bot.mass > MIN_BOOST_MASS + 15 &&
        Math.random() < profile.defensiveBoostChance
      ) {
        bot.botBoostTimer = profile.defensiveBoostDuration;
      }
      bot.wantsBoost = bot.botBoostTimer > 0 && bot.mass > MIN_BOOST_MASS + 12;
      return;
    }
  }

  // 3. Aggressive intercept: cut across a nearby rival's projected path
  // While Aura Mode is active, ALL personalities hunt with a wide temporary huntRange
  // and no minimum safe distance (contact = kill). While Shield is active, non-aggressive
  // personalities also opportunistically intercept nearby heads.
  const effectiveHuntRange = hasAura
    ? 560
    : bot.abilities.shield > 0
      ? Math.max(profile.huntRange, 260)
      : profile.huntRange;
  const minHuntDistSq = hasAura ? 0 : 95 * 95;

  if (effectiveHuntRange > 0 && bot.mass > MIN_BOOST_MASS + 18) {
    const huntRangeSq = effectiveHuntRange * effectiveHuntRange;
    let target: SnakeEntity | null = null;
    let targetDistSq = huntRangeSq;

    for (const other of world.snakes.values()) {
      if (!other.alive || other.id === bot.id) continue;
      // Don't target snakes that are immune to Aura
      if (hasAura && (other.abilities.shield > 0 || other.abilities.aura > 0)) continue;
      const dx = other.x - bot.x;
      const dy = other.y - bot.y;
      const distSq = dx * dx + dy * dy;
      if (distSq < targetDistSq && distSq > minHuntDistSq) {
        targetDistSq = distSq;
        target = other;
      }
    }

    if (target) {
      // Aim ahead of the rival's head to cut them off
      const leadDist = 115;
      const interceptX = target.x + Math.cos(target.angle) * leadDist;
      const interceptY = target.y + Math.sin(target.angle) * leadDist;
      bot.targetAngle = normalizeAngle(
        Math.atan2(interceptY - bot.y, interceptX - bot.x) + (Math.random() - 0.5) * 0.14
      );
      if (targetDistSq < 300 * 300 && Math.random() < 0.45) {
        bot.botBoostTimer = 0.3;
      }
      bot.wantsBoost = bot.botBoostTimer > 0 && bot.mass > MIN_BOOST_MASS + 12;
      return;
    }
  }

  // 4. Seek food / loot or wander
  if (bestScore > 0) {
    bot.targetAngle = normalizeAngle(
      Math.atan2(bestFoodY - bot.y, bestFoodX - bot.x) + (Math.random() - 0.5) * profile.foodNoise
    );
    if (
      bestIsLoot &&
      bot.mass > MIN_BOOST_MASS + 22 &&
      Math.random() < profile.lootBoostChance
    ) {
      bot.botBoostTimer = profile.lootBoostDuration;
    }
  } else {
    bot.botWanderAngle = normalizeAngle(
      bot.botWanderAngle + (Math.random() - 0.5) * profile.wanderJitter
    );
    bot.targetAngle = bot.botWanderAngle;

    if (
      profile.randomBoostChance > 0 &&
      bot.mass > MIN_BOOST_MASS + 20 &&
      Math.random() < profile.randomBoostChance
    ) {
      bot.botBoostTimer = 0.25;
    }
  }

  bot.wantsBoost = bot.botBoostTimer > 0 && bot.mass > MIN_BOOST_MASS + 12;
}
