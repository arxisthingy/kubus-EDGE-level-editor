/**
 * Purpose: change the stops a moving platform travels between.
 * State: none. Each function changes the platform it is given.
 * Public API: doesRepeat, returnsToStart, getStopAfter, countStops, setRepeats, repeatsFirstWait, setRepeatsFirstWait,
 * addStop, moveStop, removeStop, removeLastStop, getSharedWait, setAllWaits, MAX_STOPS.
 *
 * A repeating platform ends with an extra stop at its start. The game counts loopStartIndex from 1, and 0 means that the
 * platform stays at its last stop.
 */
import type { MovingPlatform, Vector } from "../level/levelTypes.ts";
import { isSameCell } from "./mapCells.ts";

/** One below the format's limit, to leave room for the stop that closes the loop. */
export const MAX_STOPS = 254;

/** Puts the platform at stop 1 twice in a row, so it waits there every round. */
const LOOP_FROM_FIRST_STOP = 1;
const LOOP_FROM_SECOND_STOP = 2;
const TICKS_PER_BLOCK = 6;
const DEFAULT_WAIT_TICKS = 15;

export function doesRepeat(platform: MovingPlatform): boolean {
  return platform.loopStartIndex > 0;
}

export function returnsToStart({ waypoints, loopStartIndex }: MovingPlatform): boolean {
  const isLooping = (loopStartIndex === LOOP_FROM_FIRST_STOP || loopStartIndex === LOOP_FROM_SECOND_STOP) && waypoints.length > 2;
  return isLooping && isSameCell(waypoints[0]!.position, waypoints.at(-1)!.position);
}

export function getStopAfter({ waypoints, loopStartIndex }: MovingPlatform, stop: number): number {
  const last = waypoints.length - 1;
  if (stop < last) {
    return stop + 1;
  }
  if (loopStartIndex > 0 && loopStartIndex <= last) {
    return loopStartIndex - 1;
  }
  return last;
}

/** Leaves out the stop that closes the loop. */
export function countStops(platform: MovingPlatform): number {
  if (returnsToStart(platform)) {
    return platform.waypoints.length - 1;
  }
  return platform.waypoints.length;
}

function getTravelTime(from: Vector, to: Vector): number {
  const distance = Math.abs(to.x - from.x) + Math.abs(to.y - from.y) + Math.abs(to.z - from.z);
  return distance * TICKS_PER_BLOCK;
}

function createStop(from: Vector, to: Vector) {
  return { position: { ...to }, travelTime: getTravelTime(from, to), pauseTime: DEFAULT_WAIT_TICKS };
}

export function setRepeats(platform: MovingPlatform, isRepeating: boolean): void {
  const { waypoints } = platform;
  if (!isRepeating) {
    if (returnsToStart(platform)) {
      waypoints.pop();
    }
    platform.loopStartIndex = 0;
    return;
  }
  if (waypoints.length < 2 || doesRepeat(platform)) {
    return;
  }
  platform.loopStartIndex = LOOP_FROM_SECOND_STOP;
  const start = waypoints[0]!.position;
  const end = waypoints.at(-1)!.position;
  if (waypoints.length === 2 || !isSameCell(start, end)) {
    waypoints.push(createStop(end, start));
  }
}

/** Otherwise that wait only delays the start. */
export function repeatsFirstWait({ loopStartIndex }: MovingPlatform): boolean {
  return loopStartIndex === LOOP_FROM_FIRST_STOP;
}

export function setRepeatsFirstWait(platform: MovingPlatform, isRepeating: boolean): void {
  platform.loopStartIndex = LOOP_FROM_SECOND_STOP;
  if (isRepeating) {
    platform.loopStartIndex = LOOP_FROM_FIRST_STOP;
  }
}

export function addStop(platform: MovingPlatform, position: Vector): void {
  const { waypoints } = platform;
  if (returnsToStart(platform)) {
    const closing = waypoints.pop()!;
    waypoints.push(createStop(waypoints.at(-1)!.position, position));
    waypoints.push({ ...closing, travelTime: getTravelTime(position, closing.position) });
    return;
  }
  waypoints.push(createStop(waypoints.at(-1)!.position, position));
  // A platform that starts by itself would move before the player gets there.
  if (platform.autoStart !== 0 && waypoints.length === 2) {
    waypoints[0]!.pauseTime = DEFAULT_WAIT_TICKS;
    setRepeats(platform, true);
  }
}

function getUsualTime({ waypoints }: MovingPlatform, index: number): number {
  return getTravelTime(waypoints[index - 1]!.position, waypoints[index]!.position);
}

/** The closing stop follows the first. Unedited travel times keep the usual speed. */
export function moveStop(platform: MovingPlatform, index: number, position: Vector): void {
  const { waypoints } = platform;
  const isClosed = returnsToStart(platform);
  const isUsual = waypoints.map((stop, number) => number > 0 && stop.travelTime === getUsualTime(platform, number));
  waypoints[index]!.position = { ...position };
  if (isClosed && index === 0) {
    waypoints.at(-1)!.position = { ...position };
  }
  waypoints.forEach((stop, number) => {
    if (isUsual[number]) {
      stop.travelTime = getUsualTime(platform, number);
    }
  });
}

export function removeStop(platform: MovingPlatform, index: number): void {
  const wasRepeating = returnsToStart(platform);
  const { loopStartIndex } = platform;
  if (wasRepeating) {
    setRepeats(platform, false);
  }
  const { waypoints } = platform;
  if (waypoints.length > 1) {
    waypoints.splice(index, 1);
  }
  waypoints[0]!.travelTime = 0;
  if (wasRepeating) {
    setRepeats(platform, true);
    setRepeatsFirstWait(platform, loopStartIndex === LOOP_FROM_FIRST_STOP);
  } else if (index < loopStartIndex - 1) {
    platform.loopStartIndex--;
  }
  if (waypoints.length < 2 || platform.loopStartIndex > waypoints.length) {
    platform.loopStartIndex = 0;
  }
}

export function getSharedWait({ waypoints }: MovingPlatform): number | null {
  const [first, ...others] = waypoints.map((stop) => stop.pauseTime);
  if (others.some((wait) => wait !== first)) {
    return null;
  }
  return first!;
}

/** Includes the closing stop, which replaces the first from round two on. */
export function setAllWaits({ waypoints }: MovingPlatform, ticks: number): void {
  waypoints.forEach((stop) => (stop.pauseTime = ticks));
}

export function removeLastStop(platform: MovingPlatform): void {
  const last = countStops(platform) - 1;
  if (last > 0) {
    removeStop(platform, last);
  }
}
