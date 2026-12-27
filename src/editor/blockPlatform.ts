/**
 * Purpose: turn blocks into a platform, with or without a trail, and back.
 * State: none. Each function changes the level it is given.
 * Public API: listBlocks, countMostLaid, countMostGrown, getSliceCells, makePlatform, makeTrail, findGrowthStart, makeGrowth, turnIntoBlocks,
 * MAX_TRAIL_BLOCKS.
 *
 * The part of a trail that lies there from the start stays ordinary blocks, which the game shows and treats the same.
 */
import type { Level, MovingPlatform, Vector, Waypoint } from "../level/levelTypes.ts";
import { listStepsTo } from "./blockGrowth.ts";
import type { GrowthPlan } from "./blockGrowth.ts";
import type { BlockRoute } from "./blockRoute.ts";
import { PLATFORM_STARTS_ITSELF, placeElement } from "./elements.ts";
import type { ElementRef } from "./elements.ts";
import { isBlockAt } from "./mapCells.ts";
import { growMap } from "./mapEditing.ts";
import type { CellArea } from "./mapEditing.ts";
import { listMembers, NO_GROUP } from "./platformGroup.ts";
import { setPace } from "./platformGrowth.ts";
import { addStop, MAX_STOPS } from "./platformPath.ts";
import { removePart, setShapeCells } from "./platformShape.ts";
import { findTrail, setLeavesTrail } from "./platformTrail.ts";

/** Each block of a trail is its own platform. */
export const MAX_TRAIL_BLOCKS = 1000;
const SHORTEST_ROUTE = 2;
/** Fewer look just like platforms that happen to start in the same place. */
const FEWEST_GROWING = 3;

export function listBlocks(level: Level, { from, to }: CellArea): Vector[] {
  const blocks: Vector[] = [];
  for (let z = Math.min(from.z, to.z); z <= Math.max(from.z, to.z); z++) {
    for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
      for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) {
        if (isBlockAt(level, { x, y, z })) {
          blocks.push({ x, y, z });
        }
      }
    }
  }
  return blocks;
}

export function countMostLaid({ steps }: BlockRoute): number {
  return steps.length - SHORTEST_ROUTE;
}

export function getSliceCells({ slice }: BlockRoute, step: Vector): Vector[] {
  return slice.map(({ x, y, z }) => ({ x: step.x + x, y: step.y + y, z: step.z + z }));
}

/** Prisms stay, because the platform comes back under them. */
function takeBlocks(level: Level, cells: readonly Vector[]): void {
  cells.forEach(({ x, y, z }) => level.collisionLayers[z]!.set(x, y, false));
}

/** Platforms fill the cell below their position. */
function getPosition(cell: Vector): Vector {
  return { ...cell, z: cell.z + 1 };
}

export function makePlatform(level: Level, cells: readonly Vector[]): ElementRef {
  const platform = placeElement(level, "platform", getPosition(cells[0]!));
  setShapeCells(level, platform.index, cells.map(getPosition));
  takeBlocks(level, cells);
  return platform;
}

function listCorners(steps: readonly Vector[]): Vector[] {
  return steps.filter((step, index) => {
    const [previous, next] = [steps[index - 1], steps[index + 1]];
    if (!previous || !next) {
      return true;
    }
    return next.x - step.x !== step.x - previous.x || next.y - step.y !== step.y - previous.y || next.z - step.z !== step.z - previous.z;
  });
}

export function makeTrail(level: Level, route: BlockRoute, laidCount: number, ticksPerBlock: number): ElementRef {
  const steps = route.steps.slice(laidCount);
  if (steps.length < SHORTEST_ROUTE) {
    throw new RangeError("The platform needs at least one block to go");
  }
  if (steps.length * route.slice.length > MAX_TRAIL_BLOCKS) {
    throw new RangeError(`A trail can have up to ${MAX_TRAIL_BLOCKS} blocks`);
  }
  takeBlocks(level, steps.flatMap((step) => getSliceCells(route, step)));
  const platform = placeElement(level, "platform", getPosition(steps[0]!));
  const lead = level.movingPlatforms[platform.index]!;
  listCorners(steps).slice(1).forEach((stop) => addStop(lead, getPosition(stop)));
  lead.waypoints.forEach((stop) => (stop.pauseTime = 0));
  setPace([lead], ticksPerBlock);
  setShapeCells(level, platform.index, getSliceCells(route, steps[0]!).map(getPosition));
  setLeavesTrail(level, platform.index, true);
  return platform;
}

export function countMostGrown({ cells }: GrowthPlan): number {
  return Math.max(1, cells.length - FEWEST_GROWING + 1);
}

/** Platforms start on the last laid block that all ways share. */
export function findGrowthStart({ parents }: GrowthPlan, laidCount: number): number {
  let start = 0;
  while (start + 1 < laidCount) {
    const next = parents.indexOf(start);
    if (next !== start + 1 || parents.indexOf(start, next + 1) >= 0) {
      return start;
    }
    start = next;
  }
  return start;
}

function createGrowthPath(steps: readonly Vector[]): Waypoint[] {
  let stops = [...steps];
  if (steps.length > 1) {
    stops = listCorners(steps);
  }
  if (stops.length > MAX_STOPS) {
    throw new RangeError("The way to the last block has too many turns. Mark fewer blocks, or let it spread out");
  }
  return stops.map((stop) => ({ position: getPosition(stop), travelTime: 0, pauseTime: 0 }));
}

export function makeGrowth(level: Level, plan: GrowthPlan, laidCount: number, ticksPerBlock: number): ElementRef {
  const start = findGrowthStart(plan, laidCount);
  const growing = plan.cells.map((_, place) => place).filter((place) => place === start || place >= laidCount);
  if (growing.length > MAX_TRAIL_BLOCKS) {
    throw new RangeError(`A trail can have up to ${MAX_TRAIL_BLOCKS} blocks`);
  }
  // The furthest block leads, so it comes first.
  const platforms = growing.reverse().map((place): MovingPlatform => ({
    autoStart: PLATFORM_STARTS_ITSELF,
    loopStartIndex: 0,
    clones: NO_GROUP,
    fullBlock: true,
    waypoints: createGrowthPath(listStepsTo(plan, start, place)),
  }));
  setPace(platforms, ticksPerBlock);
  takeBlocks(level, growing.map((place) => plan.cells[place]!));
  const index = level.movingPlatforms.length;
  level.movingPlatforms.push(...platforms);
  return { kind: "platform", index };
}

export function turnIntoBlocks(level: Level, index: number): CellArea {
  const cells = listMembers(level, index).flatMap((member) => {
    const { waypoints } = level.movingPlatforms[member]!;
    const trail = findTrail(level, member);
    if (!trail) {
      return [waypoints[0]!.position];
    }
    return [waypoints.at(-1)!.position, ...trail.followers.map((follower) => level.movingPlatforms[follower]!.waypoints.at(-1)!.position)];
  });
  const blocks = cells.map((cell) => ({ ...cell, z: cell.z - 1 })).filter((cell) => cell.z >= 0);
  const start = { ...level.movingPlatforms[index]!.waypoints[0]!.position };
  removePart(level, { kind: "platform", index });
  growMap(level, Math.max(0, ...blocks.map((cell) => cell.z)));
  blocks.forEach(({ x, y, z }) => level.collisionLayers[z]!.set(x, y, true));
  return findArea(blocks, start);
}

/** Starts at the corner nearest the start, so the same way is found again. */
function findArea(cells: readonly Vector[], start: Vector): CellArea {
  const findSides = (axis: keyof Vector) => {
    const values = cells.map((cell) => cell[axis]);
    const [lowest, highest] = [Math.min(...values), Math.max(...values)];
    if (Math.abs(start[axis] - highest) < Math.abs(start[axis] - lowest)) {
      return [highest, lowest] as const;
    }
    return [lowest, highest] as const;
  };
  const [x, y, z] = [findSides("x"), findSides("y"), findSides("z")];
  return { from: { x: x[0], y: y[0], z: z[0] }, to: { x: x[1], y: y[1], z: z[1] } };
}
