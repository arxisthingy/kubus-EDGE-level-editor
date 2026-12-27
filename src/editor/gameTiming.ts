/**
 * Purpose: how long things take in the game, measured from recordings of it or read from its rules.
 * State: none.
 * Public API: TICKS_PER_SECOND, TICKS_PER_ROLL, BUMPER_PUSH_TICKS, EDGE_TICKS_PER_SECOND, CUBE_FALL_SPEED_GAIN,
 * CUBE_FALL_SPEED_LIMIT, getFallTicks, toSeconds, toTicks, formatSeconds.
 */
export const TICKS_PER_SECOND = 30;
export const TICKS_PER_ROLL = 10;
/** The bumper's wait only starts after the push. */
export const BUMPER_PUSH_TICKS = 6;
/** The game's edge time runs faster than a real clock. */
export const EDGE_TICKS_PER_SECOND = 22;

/** The game places everything on whole parts of a block. */
const PARTS_PER_BLOCK = 30;
const FALL_GAIN_PARTS = 2;
const FALL_LIMIT_PARTS = 29;
/** Blocks per tick, added every tick. */
export const CUBE_FALL_SPEED_GAIN = FALL_GAIN_PARTS / PARTS_PER_BLOCK;
export const CUBE_FALL_SPEED_LIMIT = FALL_LIMIT_PARTS / PARTS_PER_BLOCK;

/** The fall begins in the tick the roll ends. */
export function getFallTicks(blocks: number): number {
  let ticks = 0;
  let fallen = 0;
  while (fallen < blocks * PARTS_PER_BLOCK) {
    ticks++;
    fallen += Math.min(ticks * FALL_GAIN_PARTS, FALL_LIMIT_PARTS);
  }
  return Math.max(ticks - 1, 0);
}

/** Two decimals are enough to find the same tick again. */
export function toSeconds(ticks: number): number {
  return Number((ticks / TICKS_PER_SECOND).toFixed(2));
}

export function toTicks(seconds: number): number {
  return Math.round(seconds * TICKS_PER_SECOND);
}

export function formatSeconds(ticks: number): string {
  const seconds = ticks / TICKS_PER_SECOND;
  return `${Number(seconds.toFixed(1))} s`;
}
