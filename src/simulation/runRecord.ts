/**
 * Purpose: keep what the player did in a run, so it can be repeated, compared and shared.
 * State: none.
 * Public API: packKeys, unpackKeys, repeatRun, getFinalSeconds, suggestRankTimes, addLoss, Pose, RepeatedRun, MapRecord, Loss, EMPTY_RECORD, readRecord.
 */
import { EDGE_TICKS_PER_SECOND, TICKS_PER_SECOND } from "../editor/gameTiming.ts";
import { KeyDirection } from "../level/levelTypes.ts";
import type { Level, Vector } from "../level/levelTypes.ts";
import type { Roll } from "./playerMotion.ts";
import { PlayRun } from "./playRun.ts";
import type { Keys } from "./routeSearch.ts";
import type { Box } from "./solidWorld.ts";

const NO_KEY = "x";
const KEY_LETTERS: readonly (readonly [string, number | null])[] = [
  ["w", KeyDirection.West],
  ["e", KeyDirection.East],
  ["n", KeyDirection.North],
  ["s", KeyDirection.South],
  [NO_KEY, null],
];
const PACKED_KEYS = /^(?:\d{1,6}[wensx])*$/;
/** One hour. Keeps a damaged file from blocking the page. */
export const LONGEST_RUN_TICKS = 3600 * TICKS_PER_SECOND;
/** The time for S+, S, A, B and C as a share of S+, from the median of the 125 official maps. */
const RANK_SHARES = [1, 1.2, 1.5, 2.2, 3.3] as const;
const MOST_RANK_SECONDS = 65_535;

export type Pose = { box: Box; roll: Roll | null; isLost: boolean };
export type RepeatedRun = { isFinished: boolean; ticks: number; edgeTicks: number; poses: Pose[] };
export type Loss = { cell: Vector; count: number };
/** isShared marks a run that came with a shared map. */
export type BestRun = { keys: string; isShared: boolean };
export type MapRecord = { best: BestRun | null; losses: Loss[] };

export const EMPTY_RECORD: MapRecord = { best: null, losses: [] };

/** 12e3x is east for 12 ticks, then nothing for 3. */
export function packKeys(keys: Keys): string {
  const letters = new Map(KEY_LETTERS.map(([letter, key]) => [key, letter]));
  let packed = "";
  let start = 0;
  keys.forEach((key, tick) => {
    if (keys[tick + 1] !== key || tick === keys.length - 1) {
      packed += `${tick + 1 - start}${letters.get(key) ?? NO_KEY}`;
      start = tick + 1;
    }
  });
  return packed;
}

export function unpackKeys(packed: string): Keys {
  if (!PACKED_KEYS.test(packed)) {
    throw new Error("The recorded run is damaged");
  }
  const known = new Map(KEY_LETTERS);
  const keys: (number | null)[] = [];
  for (const [, count, letter] of packed.matchAll(/(\d+)([wensx])/g)) {
    if (keys.length + Number(count) > LONGEST_RUN_TICKS) {
      throw new Error("The recorded run is too long");
    }
    for (let tick = 0; tick < Number(count); tick++) {
      keys.push(known.get(letter!) ?? null);
    }
  }
  return keys;
}

export function repeatRun(level: Level, keys: Keys): RepeatedRun {
  const run = new PlayRun(level);
  const poses: Pose[] = [];
  const addPose = () => poses.push({ box: { ...run.player.box }, roll: run.player.roll && { ...run.player.roll }, isLost: run.player.isLost });
  addPose();
  for (const key of keys) {
    if (run.isFinished) {
      break;
    }
    run.tick(key);
    addPose();
  }
  return { isFinished: run.isFinished, ticks: run.ticks, edgeTicks: run.edgeTicks, poses };
}

export function getFinalSeconds({ ticks, edgeTicks }: { ticks: number; edgeTicks: number }): number {
  return ticks / TICKS_PER_SECOND - edgeTicks / EDGE_TICKS_PER_SECOND;
}

/** S+, S, A, B and C, at least a second apart. */
export function suggestRankTimes(finalSeconds: number): number[] {
  const first = Math.max(1, Math.ceil(finalSeconds));
  let previous = first - 1;
  return RANK_SHARES.map((share) => {
    previous = Math.min(MOST_RANK_SECONDS, Math.max(previous + 1, Math.round(first * share)));
    return previous;
  });
}

export function addLoss(losses: readonly Loss[], cell: Vector): Loss[] {
  const isHere = (loss: Loss) => loss.cell.x === cell.x && loss.cell.y === cell.y && loss.cell.z === cell.z;
  const known = losses.find(isHere);
  if (!known) {
    return [...losses, { cell, count: 1 }];
  }
  return losses.map((loss) => {
    if (loss !== known) {
      return loss;
    }
    return { cell: loss.cell, count: loss.count + 1 };
  });
}

function isWholeNumber(value: unknown): value is number {
  return Number.isSafeInteger(value);
}

function readBest(value: unknown): BestRun | null {
  if (typeof value !== "object" || value === null || !("keys" in value) || typeof value.keys !== "string") {
    return null;
  }
  unpackKeys(value.keys);
  return { keys: value.keys, isShared: "isShared" in value && value.isShared === true };
}

function readLoss(value: unknown): Loss {
  const { cell, count } = value as Loss;
  if (!isWholeNumber(count) || count < 1 || ![cell.x, cell.y, cell.z].every(isWholeNumber)) {
    throw new Error("The record of this level is damaged");
  }
  return { cell: { x: cell.x, y: cell.y, z: cell.z }, count };
}

/** Records come from files and shared maps, so everything is checked. */
export function readRecord(value: unknown): MapRecord {
  if (typeof value !== "object" || value === null) {
    return EMPTY_RECORD;
  }
  const { best = null, losses = [] } = value as { best?: unknown; losses?: unknown };
  if (!Array.isArray(losses)) {
    throw new Error("The record of this level is damaged");
  }
  return { best: readBest(best), losses: losses.map(readLoss) };
}
