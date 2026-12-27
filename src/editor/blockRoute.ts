/**
 * Purpose: find the way a platform would go to leave a given set of blocks behind.
 * State: none.
 * Public API: findBlockRoute, reverseRoute, BlockRoute.
 *
 * Blocks in a row can be any number wide and high: one slice of them moves, and leaves the rest. A row that bends has to
 * be one block wide, or there would be more than one way through it.
 */
import type { Vector } from "../level/levelTypes.ts";
import { getDistance } from "./mapCells.ts";

/** Slice cells are relative to the current step. */
export type BlockRoute = { slice: Vector[]; steps: Vector[] };

const NEIGHBORS: readonly Vector[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];
const SINGLE_CELL: readonly Vector[] = [{ x: 0, y: 0, z: 0 }];

function getKey({ x, y, z }: Vector): string {
  return `${x},${y},${z}`;
}

function add(first: Vector, second: Vector): Vector {
  return { x: first.x + second.x, y: first.y + second.y, z: first.z + second.z };
}

function listValues(cells: readonly Vector[], axis: keyof Vector): number[] {
  return [...new Set(cells.map((cell) => cell[axis]))].sort((first, second) => first - second);
}

/** Null when the cells fork, form a ring or are not connected. */
function followCells(cells: readonly Vector[]): Vector[] | null {
  const remaining = new Map(cells.map((cell) => [getKey(cell), cell]));
  const listNext = (cell: Vector) => NEIGHBORS.flatMap((step) => remaining.get(getKey(add(cell, step))) ?? []);
  const start = cells.find((cell) => listNext(cell).length === 1);
  if (!start || cells.some((cell) => listNext(cell).length > 2)) {
    return null;
  }
  const steps: Vector[] = [];
  let current: Vector | undefined = start;
  while (current) {
    steps.push(current);
    remaining.delete(getKey(current));
    current = listNext(current)[0];
  }
  if (remaining.size > 0) {
    return null;
  }
  return steps;
}

function findSharedHeights(cells: readonly Vector[]): number[] | null {
  const heights = listValues(cells, "z");
  const columnCount = new Set(cells.map(({ x, y }) => `${x},${y}`)).size;
  if (columnCount * heights.length !== cells.length) {
    return null;
  }
  return heights;
}

/** A full box moves along its longer side. */
function findStraightRoute(ground: readonly Vector[], heights: readonly number[]): BlockRoute | null {
  const [across, along] = [listValues(ground, "x"), listValues(ground, "y")];
  const isFull = across.length * along.length === ground.length;
  const isConnected = across.at(-1)! - across[0]! === across.length - 1 && along.at(-1)! - along[0]! === along.length - 1;
  if (!isFull || !isConnected) {
    return null;
  }
  const corner = { x: across[0]!, y: along[0]!, z: heights[0]! };
  const stack = heights.map((height) => height - corner.z);
  if (across.length >= along.length) {
    const slice = stack.flatMap((z) => along.map((y) => ({ x: 0, y: y - corner.y, z })));
    return { slice, steps: across.map((x) => ({ ...corner, x })) };
  }
  const slice = stack.flatMap((z) => across.map((x) => ({ x: x - corner.x, y: 0, z })));
  return { slice, steps: along.map((y) => ({ ...corner, y })) };
}

function findRoute(cells: readonly Vector[]): BlockRoute | null {
  const heights = findSharedHeights(cells);
  const ground = cells.filter((cell) => cell.z === heights?.[0]);
  if (heights && ground.length > 1) {
    const straight = findStraightRoute(ground, heights);
    if (straight) {
      return straight;
    }
    const steps = followCells(ground);
    return steps && { slice: heights.map((height) => ({ x: 0, y: 0, z: height - heights[0]! })), steps };
  }
  const steps = followCells(cells);
  return steps && { slice: [...SINGLE_CELL], steps };
}

export function reverseRoute({ slice, steps }: BlockRoute): BlockRoute {
  return { slice, steps: [...steps].reverse() };
}

/** Null when the blocks are not one row. */
export function findBlockRoute(cells: readonly Vector[], from: Vector): BlockRoute | null {
  if (cells.length < 2) {
    return null;
  }
  const route = findRoute(cells);
  if (!route) {
    return null;
  }
  const [first, last] = [route.steps[0]!, route.steps.at(-1)!];
  if (getDistance(last, from) < getDistance(first, from)) {
    return reverseRoute(route);
  }
  return route;
}
