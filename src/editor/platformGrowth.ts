/**
 * Purpose: treat platforms that fan out from one block, and build a shape together, as one part.
 * State: none. They are recognized from their paths, because a level file has no room to mark them.
 * Public API: FEWEST_WITH_GAPS, matchGrowth, describePath, getTotalTravel, listLegCells, getPace, setPace, setDelay, listWays.
 *
 * As in the game's own maps, one platform for each block waits on the first block. Each goes to its own block without a
 * stop, over blocks that others have filled by then, or that lie there from the start.
 */
import type { MovingPlatform, Vector, Waypoint } from "../level/levelTypes.ts";
import { getCellKey } from "./blockGrowth.ts";

/** Fewer platforms that skip blocks are probably unrelated. */
export const FEWEST_WITH_GAPS = 3;

export function describePath(waypoints: readonly Waypoint[]): string {
  return waypoints.map(({ position: { x, y, z }, travelTime, pauseTime }) => `${x},${y},${z},${travelTime},${pauseTime}`).join(";");
}

export function getTotalTravel({ waypoints }: MovingPlatform): number {
  return waypoints.reduce((total, stop) => total + stop.travelTime, 0);
}

function countLegCells({ position: from }: Waypoint, { position: to }: Waypoint): number {
  return Math.max(Math.abs(to.x - from.x), Math.abs(to.y - from.y), Math.abs(to.z - from.z));
}

function getLegCell({ position: from }: Waypoint, to: Waypoint, cell: number, count: number): Waypoint {
  const part = cell / count;
  const position = {
    x: Math.round(from.x + (to.position.x - from.x) * part),
    y: Math.round(from.y + (to.position.y - from.y) * part),
    z: Math.round(from.z + (to.position.z - from.z) * part),
  };
  return { position, travelTime: Math.round(to.travelTime * part), pauseTime: 0 };
}

export function listLegCells(from: Waypoint, to: Waypoint): Waypoint[] {
  const count = countLegCells(from, to);
  return Array.from({ length: count }, (_, index) => getLegCell(from, to, index + 1, count));
}

function shortenPath(path: readonly Waypoint[]): Waypoint[] {
  const passed = path.slice(0, -1);
  const [from, to] = [passed.at(-1)!, path.at(-1)!];
  const count = countLegCells(from, to);
  if (count > 1) {
    passed.push(getLegCell(from, to, count - 1, count));
  }
  return passed;
}

function getEnd(path: readonly Waypoint[]): string {
  return getCellKey(path.at(-1)!.position);
}

function goesWithoutStops({ waypoints, loopStartIndex }: MovingPlatform, delay: number): boolean {
  const [first, ...others] = waypoints;
  return loopStartIndex === 0 && first!.pauseTime === delay && others.every((stop) => stop.pauseTime === 0);
}

/** Blocks laid at the start are all nearer than the ones that arrive. */
function startsOverBlocks(path: readonly Waypoint[], ends: ReadonlyMap<string, string>): boolean {
  let rest = path;
  while (rest.length > 1) {
    if (ends.has(getEnd(rest))) {
      return false;
    }
    rest = shortenPath(rest);
  }
  return true;
}

export function matchGrowth(platforms: readonly MovingPlatform[]): boolean {
  const delay = platforms[0]!.waypoints[0]!.pauseTime;
  if (!platforms.every((platform) => goesWithoutStops(platform, delay))) {
    return false;
  }
  const ends = new Map(platforms.map(({ waypoints }) => [getEnd(waypoints), describePath(waypoints)]));
  if (ends.size < platforms.length) {
    return false;
  }
  return platforms.every(({ waypoints }) => {
    if (waypoints.length === 1) {
      return true;
    }
    const before = shortenPath(waypoints);
    const known = ends.get(getEnd(before));
    if (known !== undefined) {
      return known === describePath(before);
    }
    return platforms.length >= FEWEST_WITH_GAPS && startsOverBlocks(before, ends);
  });
}

/** Null when they differ. */
export function getPace(platforms: readonly MovingPlatform[]): number | null {
  const paces = new Set<number>();
  for (const { waypoints } of platforms) {
    for (let stop = 1; stop < waypoints.length; stop++) {
      paces.add(waypoints[stop]!.travelTime / Math.max(1, countLegCells(waypoints[stop - 1]!, waypoints[stop]!)));
    }
  }
  if (paces.size !== 1) {
    return null;
  }
  return [...paces][0]!;
}

export function setPace(platforms: readonly MovingPlatform[], ticks: number): void {
  for (const { waypoints } of platforms) {
    for (let stop = 1; stop < waypoints.length; stop++) {
      waypoints[stop]!.travelTime = ticks * countLegCells(waypoints[stop - 1]!, waypoints[stop]!);
    }
  }
}

export function setDelay(platforms: readonly MovingPlatform[], ticks: number): void {
  platforms.forEach(({ waypoints }) => (waypoints[0]!.pauseTime = ticks));
}

export function listWays(platforms: readonly MovingPlatform[]): Vector[][] {
  const moving = platforms.filter(({ waypoints }) => waypoints.length > 1);
  const passed = new Set(moving.map(({ waypoints }) => getEnd(shortenPath(waypoints))));
  const furthest = moving.filter(({ waypoints }) => !passed.has(getEnd(waypoints)));
  return furthest.map(({ waypoints }) => {
    const legs = waypoints.slice(1).flatMap((stop, index) => listLegCells(waypoints[index]!, stop));
    return [waypoints[0]!, ...legs].map(({ position }) => position);
  });
}
