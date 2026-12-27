/**
 * Purpose: move something along one axis only, by dragging that axis's arrow.
 * State: none. An AxisGrab describes one drag and is not changed.
 * Public API: Axis, AxisGrab, listAxes, grabAxis, findAxisStep, createAxisStep, getAreaMiddle.
 */
import type { LevelSize, Vector } from "../level/levelTypes.ts";
import type { CellArea } from "./mapEditing.ts";
import type { Ray } from "./mapPicking.ts";
import type { Movable } from "./moving.ts";

export type Axis = keyof Vector;

export type AxisGrab = {
  axis: Axis;
  area: CellArea;
  grabbed: number;
  lowest: number;
  highest: number;
};

const SIDES = { x: "width", y: "length", z: "height" } as const satisfies Record<Axis, keyof LevelSize>;
/** Below this the arrow points at the viewer, so dragging has no meaning. */
const SMALLEST_SLANT = 1e-6;

/** The cube falls to the ground, so raising the start changes nothing. */
export function listAxes(movable: Movable): Axis[] {
  if (movable.kind === "spawn") {
    return ["x", "y"];
  }
  return ["x", "y", "z"];
}

export function getAreaMiddle({ from, to }: CellArea): Vector {
  return { x: (from.x + to.x + 1) / 2, y: (from.y + to.y + 1) / 2, z: (from.z + to.z + 1) / 2 };
}

function multiply(first: Vector, second: Vector): number {
  return first.x * second.x + first.y * second.y + first.z * second.z;
}

function findAxisDistance(ray: Ray, start: Vector, axis: Axis): number | null {
  const { origin, direction } = ray;
  const offset = { x: start.x - origin.x, y: start.y - origin.y, z: start.z - origin.z };
  const length = multiply(direction, direction);
  const slant = length - direction[axis] ** 2;
  if (slant < SMALLEST_SLANT) {
    return null;
  }
  return (direction[axis] * multiply(direction, offset) - length * offset[axis]) / slant;
}

/** Blocks have to stay in the map. Other things may also stand on top of the highest block. */
function getHighestCell(size: LevelSize, movable: Movable, axis: Axis): number {
  if (axis === "z" && movable.kind !== "area") {
    return size.height;
  }
  return size[SIDES[axis]] - 1;
}

function findLimits(size: LevelSize, movable: Movable, area: CellArea, axis: Axis): { lowest: number; highest: number } {
  const lowest = -Math.min(area.from[axis], area.to[axis]);
  const highest = getHighestCell(size, movable, axis) - Math.max(area.from[axis], area.to[axis]);
  // Something that already sticks out, such as the exit at the edge, may stay that way.
  return { lowest: Math.min(lowest, 0), highest: Math.max(highest, 0) };
}

export function grabAxis(size: LevelSize, movable: Movable, area: CellArea, axis: Axis, ray: Ray): AxisGrab | null {
  const grabbed = findAxisDistance(ray, getAreaMiddle(area), axis);
  if (grabbed === null) {
    return null;
  }
  return { axis, area, grabbed, ...findLimits(size, movable, area, axis) };
}

function createStep(axis: Axis, distance: number): Vector {
  return { x: 0, y: 0, z: 0, [axis]: distance };
}

export function findAxisStep(grab: AxisGrab, ray: Ray): Vector | null {
  const distance = findAxisDistance(ray, getAreaMiddle(grab.area), grab.axis);
  if (distance === null) {
    return null;
  }
  const blocks = Math.round(distance - grab.grabbed);
  return createStep(grab.axis, Math.min(grab.highest, Math.max(grab.lowest, blocks)));
}

export function createAxisStep(size: LevelSize, movable: Movable, area: CellArea, axis: Axis, blocks: number): Vector {
  const { lowest, highest } = findLimits(size, movable, area, axis);
  return createStep(axis, Math.min(highest, Math.max(lowest, blocks)));
}
