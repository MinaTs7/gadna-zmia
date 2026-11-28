export interface Point {
  x: number;
  y: number;
}

export type BotPersonality = 'stupid' | 'passive' | 'defensive' | 'aggressive' | 'greedy';

export type AbilityType = 'magnet' | 'shield' | 'speed' | 'aura';

export type ActiveAbilities = Partial<Record<AbilityType, number>>;

export interface AbilitySnapshot {
  id: number;
  type: AbilityType;
  x: number;
  y: number;
}

export interface SnakeSnapshot {
  id: string;
  name: string;
  skinId: string;
  angle: number;
  radius: number;
  mass: number;
  boosting: boolean;
  botPersonality?: BotPersonality;
  abilities?: ActiveAbilities;
  /** Flattened [x0, y0, x1, y1, ...] coordinates starting from head */
  points: number[];
}

export interface FoodSnapshot {
  id: number;
  x: number;
  y: number;
  value: number;
  color: string;
  isLoot: boolean;
}

export interface LeaderboardEntry {
  id: string;
  name: string;
  length: number;
  isBot: boolean;
}

export interface MinimapDot {
  x: number;
  y: number;
  isSelf: boolean;
  isLeader: boolean;
}

export interface DeathSummary {
  finalLength: number;
  survivalSeconds: number;
  kills: number;
  killedBy: string;
  bestRank: number;
}

export interface KillFeedEntry {
  /** Id/name of the snake that got the kill, or null for an arena-wall death */
  killerId: string | null;
  killerName: string | null;
  victimId: string;
  victimName: string;
  /** Victim's displayed length at the moment of death */
  victimLength: number;
}

// Client -> Server messages
export type ClientMessage =
  | { type: 'join'; name: string; skinId: string }
  | { type: 'input'; angle: number; boosting: boolean }
  | { type: 'ping'; t: number };

// Server -> Client messages
export type ServerMessage =
  | { type: 'welcome'; id: string; worldRadius: number }
  | {
      type: 'state';
      tick: number;
      selfId: string | null;
      cameraX: number;
      cameraY: number;
      snakes: SnakeSnapshot[];
      foods: FoodSnapshot[];
      abilities: AbilitySnapshot[];
      leaderboard: LeaderboardEntry[];
      minimap: MinimapDot[];
      playerCount: number;
      totalSnakes: number;
      selfRank: number;
      selfKills: number;
    }
  | { type: 'dead'; summary: DeathSummary }
  | { type: 'killfeed'; entry: KillFeedEntry }
  | { type: 'pong'; t: number };
