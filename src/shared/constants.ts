import type { AbilityType } from './protocol.js';

export const WORLD_RADIUS = 4800;

export const SERVER_TICK_RATE = 30; // Simulation ticks per second
export const SNAPSHOT_RATE = 20; // Network snapshots per second

export const BASE_SPEED = 205; // px/s
export const BOOST_SPEED = 365; // px/s
export const BASE_TURN_SPEED = 4.6; // rad/s
export const MIN_TURN_SPEED = 2.4; // rad/s

export const INITIAL_MASS = 25;
export const MIN_BOOST_MASS = 18;
export const BOOST_MASS_LOSS_PER_SEC = 7.5;
export const BOOST_DROP_INTERVAL = 0.22; // seconds between trail food drops

export const TARGET_FOOD_COUNT = 1400;
export const MAX_FOOD_COUNT = 2600;
export const TARGET_SNAKE_COUNT = 22;

export const FOOD_MAGNET_RADIUS = 68;
export const VIEWPORT_CULL_MARGIN = 320;

export const TARGET_ABILITY_COUNT = 16;
export const ABILITY_RESPAWN_INTERVAL = 2.0; // seconds between ability spawns when below target
export const ABILITY_PICKUP_RADIUS = 22;
export const ABILITY_MAGNET_RADIUS = 240;
export const ABILITY_MAGNET_PULL_SPEED = 560;
export const ABILITY_SPEED_BOOST_SPEED = 435;

export interface AbilityDefinition {
  label: string;
  shortLabel: string;
  color: string;
  duration: number;
  /** Short description shown as a tooltip on the HUD pill */
  description: string;
}

export const ABILITY_TYPES: AbilityType[] = ['magnet', 'shield', 'speed', 'aura'];

export const ABILITY_DEFINITIONS: Record<AbilityType, AbilityDefinition> = {
  magnet: {
    label: 'Magnet',
    shortLabel: 'MAGNET',
    color: '#c77dff',
    duration: 8.0,
    description: 'Pulls nearby food from a wide radius',
  },
  shield: {
    label: 'Shield',
    shortLabel: 'SHIELD',
    color: '#38bdf8',
    duration: 7.5,
    description: 'Survive bumping into other snakes (world border is still lethal)',
  },
  speed: {
    label: 'Speed Boost',
    shortLabel: 'SPEED',
    color: '#facc15',
    duration: 5.5,
    description: 'High-speed surge without losing mass',
  },
  aura: {
    label: 'Aura Mode',
    shortLabel: 'AURA',
    color: '#ff4d6d',
    duration: 2.5,
    description: 'Eliminate any snake you touch (world border is still lethal)',
  },
};

export interface SkinDefinition {
  id: string;
  name: string;
  colors: string[];
  eyeColor?: string;
}

export const SKINS: SkinDefinition[] = [
  { id: 'neon-cyan', name: 'Cyber Cyan', colors: ['#00f5d4', '#00bbf9', '#0077b6'] },
  { id: 'plasma', name: 'Plasma', colors: ['#ff006e', '#fb5607', '#ffbe0b'] },
  { id: 'emerald', name: 'Venom', colors: ['#38b000', '#70e000', '#008000'] },
  { id: 'rainbow', name: 'Prism', colors: ['#ff595e', '#ffca3a', '#8ac926', '#1982c4', '#6a4c93'] },
  { id: 'galaxy', name: 'Nebula', colors: ['#7209b7', '#3a0ca3', '#4361ee', '#4cc9f0'] },
  { id: 'magma', name: 'Magma', colors: ['#d00000', '#e85d04', '#faa307', '#370617'] },
  { id: 'bumble', name: 'Hornet', colors: ['#ffd60a', '#ffd60a', '#1b1b1e'] },
  { id: 'frost', name: 'Glacier', colors: ['#caf0f8', '#90e0ef', '#00b4d8', '#0077b6'] },
  { id: 'coral', name: 'Coral', colors: ['#ff6b6b', '#ff8e72', '#ffd166'] },
  { id: 'mint', name: 'Mint', colors: ['#06d6a0', '#1b9aaa', '#ef476f'] },
];

export const FOOD_COLORS = [
  '#ff595e',
  '#ffca3a',
  '#8ac926',
  '#1982c4',
  '#c77dff',
  '#00f5d4',
  '#ff9f1c',
  '#ff70a6',
];

export const BOT_NAMES = [
  'ViperX',
  'Noodle',
  'Slinky',
  'Ouroboros',
  'CobraKai',
  'NeonFang',
  'Wiggles',
  'Hydra',
  'Jormungandr',
  'ByteSnake',
  'Mamba',
  'Sidewinder',
  'PixelWorm',
  'Zephyr',
  'Basilisk',
  'Krait',
  'Pythonic',
  'Quasar',
];

/** Visual & collision radius of a snake head/segment based on mass. */
export function getSnakeRadius(mass: number): number {
  return Math.min(34, 12 + Math.pow(Math.max(0, mass - 10), 0.42) * 1.15);
}

/** Number of rendered/collidable body segments for a given mass. */
export function getTargetSegmentCount(mass: number): number {
  return Math.max(10, Math.floor(8 + Math.pow(mass, 0.78) * 1.15));
}

/** Distance between consecutive body segments. */
export function getSegmentSpacing(radius: number): number {
  return radius * 0.52;
}

/** Angular turn speed (rad/s) scales down slightly as snake gets huge. */
export function getTurnSpeed(mass: number): number {
  const factor = Math.min(1, Math.max(0, (mass - INITIAL_MASS) / 600));
  return BASE_TURN_SPEED - factor * (BASE_TURN_SPEED - MIN_TURN_SPEED);
}

/** Displayed score/length derived from mass. */
export function massToLength(mass: number): number {
  return Math.floor(mass * 10);
}
