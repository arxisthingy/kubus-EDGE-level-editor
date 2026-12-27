/**
 * Purpose: plan how a shape of blocks builds itself up from one of them, as at the start of the game's own Moving Walls.
 * State: none.
 * Public API: planGrowth, listStepsTo, listBranches, getCellKey, GrowthPlan, GrowthOrder.
 */
import type { Vector } from "../level/levelTypes.ts";

/** "spread" goes every way at once, "line" goes as far as it can before branching. */
export type GrowthOrder = "spread" | "line";

/** Parents come before their children. The first block has none. */
export type GrowthPlan = { cells: Vector[]; parents: number[] };

type Reached = { cell: Vector; parent: Reached | null; depth: number };

const NO_PARENT = -1;
/** Below one block, so it only breaks ties. */
const STRAIGHT_BONUS = 0.5;
const SIDES: readonly Vector[] = [
  { x: 1, y: 0, z: 0 },
  { x: -1, y: 0, z: 0 },
  { x: 0, y: 1, z: 0 },
  { x: 0, y: -1, z: 0 },
  { x: 0, y: 0, z: 1 },
  { x: 0, y: 0, z: -1 },
];

export function getCellKey({ x, y, z }: Vector): string {
  return `${x},${y},${z}`;
}

function listNeighbors(cells: ReadonlyMap<string, Vector>, { x, y, z }: Vector): Vector[] {
  return SIDES.flatMap((side) => cells.get(getCellKey({ x: x + side.x, y: y + side.y, z: z + side.z })) ?? []);
}

function goesStraight({ cell, parent }: Reached, next: Vector): boolean {
  if (!parent) {
    return false;
  }
  const { cell: last } = parent;
  return next.x - cell.x === cell.x - last.x && next.y - cell.y === cell.y - last.y && next.z - cell.z === cell.z - last.z;
}

function spread(cells: ReadonlyMap<string, Vector>, start: Vector): Reached[] {
  const reached = new Map<string, Reached>([[getCellKey(start), { cell: start, parent: null, depth: 0 }]]);
  let edge = [...reached.values()];
  while (edge.length > 0) {
    const next = new Map<string, Reached>();
    for (const parent of edge) {
      for (const cell of listNeighbors(cells, parent.cell)) {
        const key = getCellKey(cell);
        const isBetter = !next.has(key) || goesStraight(parent, cell);
        if (!reached.has(key) && isBetter) {
          next.set(key, { cell, parent, depth: parent.depth + 1 });
        }
      }
    }
    next.forEach((block, key) => reached.set(key, block));
    edge = [...next.values()];
  }
  return [...reached.values()];
}

/** Blocks with few ways left go first, which avoids leaving holes. */
function chooseNext(cells: ReadonlyMap<string, Vector>, reached: ReadonlyMap<string, Reached>, from: Reached): Vector | null {
  let best: Vector | null = null;
  let fewest = Infinity;
  for (const cell of listNeighbors(cells, from.cell)) {
    if (reached.has(getCellKey(cell))) {
      continue;
    }
    let ways = listNeighbors(cells, cell).filter((other) => !reached.has(getCellKey(other))).length;
    if (goesStraight(from, cell)) {
      ways -= STRAIGHT_BONUS;
    }
    if (ways < fewest) {
      fewest = ways;
      best = cell;
    }
  }
  return best;
}

function goInLine(cells: ReadonlyMap<string, Vector>, start: Vector): Reached[] {
  const first: Reached = { cell: start, parent: null, depth: 0 };
  const reached = new Map([[getCellKey(start), first]]);
  let current: Reached | null = first;
  while (current) {
    const cell = chooseNext(cells, reached, current);
    if (!cell) {
      current = current.parent;
      continue;
    }
    current = { cell, parent: current, depth: current.depth + 1 };
    reached.set(getCellKey(cell), current);
  }
  return [...reached.values()];
}

/** Null when the blocks are not connected. */
export function planGrowth(blocks: readonly Vector[], start: Vector, order: GrowthOrder): GrowthPlan | null {
  const cells = new Map(blocks.map((cell) => [getCellKey(cell), cell]));
  let find = spread;
  if (order === "line") {
    find = goInLine;
  }
  const reached = find(cells, start).sort((first, second) => first.depth - second.depth);
  if (reached.length < cells.size) {
    return null;
  }
  const places = new Map(reached.map((block, place) => [block, place]));
  const parents = reached.map(({ parent }) => {
    if (!parent) {
      return NO_PARENT;
    }
    return places.get(parent)!;
  });
  return { cells: reached.map(({ cell }) => cell), parents };
}

export function listStepsTo({ cells, parents }: GrowthPlan, from: number, to: number): Vector[] {
  const steps = [cells[to]!];
  let place = to;
  while (place !== from && parents[place] !== NO_PARENT) {
    place = parents[place]!;
    steps.push(cells[place]!);
  }
  return steps.reverse();
}

/** Drops shared parts, so each is drawn once. */
export function listBranches(ways: readonly Vector[][]): Vector[][] {
  const drawn = new Set<string>();
  const longestFirst = [...ways].sort((first, second) => second.length - first.length);
  return longestFirst.flatMap((way) => {
    const known = way.findLastIndex((cell) => drawn.has(getCellKey(cell)));
    way.forEach((cell) => drawn.add(getCellKey(cell)));
    const branch = way.slice(Math.max(known, 0));
    if (branch.length < 2) {
      return [];
    }
    return [branch];
  });
}
