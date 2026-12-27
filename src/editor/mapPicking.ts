/**
 * Purpose: find which cell a line of sight points at.
 * State: none.
 * Public API: pickCell, pickOnLayer, pickInLayer, Ray, PickedCell.
 *
 * Rays use level axes: x and y along the floor, z upwards, one unit per block.
 */
import type { Level, LevelSize, Vector } from "../level/levelTypes.ts";
import { LEVEL_BASE_HEIGHT } from "../model/blockTexture.ts";
import { isBesideMap, isBlockAt } from "./mapCells.ts";

const AXES = ["x", "y", "z"] as const;
const EDGE_TOLERANCE = 1e-9;
/** Rays can start slightly below the requested height. */
const START_TOLERANCE = 0.01;

export type Ray = { origin: Vector; direction: Vector };

export type PickedCell = {
  /** Null when the ray reached the map's empty bottom. */
  block: Vector | null;
  /** Can lie outside the map. */
  free: Vector;
};

type Axis = (typeof AXES)[number];
type Entry = { distance: number; axis: Axis };

function getBounds(size: LevelSize): { minimum: Vector; maximum: Vector } {
  return {
    minimum: { x: 0, y: 0, z: LEVEL_BASE_HEIGHT },
    maximum: { x: size.width, y: size.length, z: size.height },
  };
}

function findEntry(ray: Ray, size: LevelSize): Entry | null {
  const { minimum, maximum } = getBounds(size);
  let entry: Entry = { distance: 0, axis: "z" };
  let exitDistance = Infinity;
  for (const axis of AXES) {
    const speed = ray.direction[axis];
    if (speed === 0) {
      if (ray.origin[axis] < minimum[axis] || ray.origin[axis] > maximum[axis]) {
        return null;
      }
      continue;
    }
    const first = (minimum[axis] - ray.origin[axis]) / speed;
    const second = (maximum[axis] - ray.origin[axis]) / speed;
    if (Math.min(first, second) > entry.distance) {
      entry = { distance: Math.min(first, second), axis };
    }
    exitDistance = Math.min(exitDistance, Math.max(first, second));
  }
  if (entry.distance > exitDistance) {
    return null;
  }
  return entry;
}

function getEntryCell(ray: Ray, size: LevelSize, distance: number): Vector {
  const limits: Vector = { x: size.width, y: size.length, z: size.height };
  const locate = (axis: Axis) => {
    const position = ray.origin[axis] + ray.direction[axis] * distance;
    return Math.min(limits[axis] - 1, Math.max(0, Math.floor(position + Math.sign(ray.direction[axis]) * EDGE_TOLERANCE)));
  };
  return { x: locate("x"), y: locate("y"), z: locate("z") };
}

function getBorderDistance(ray: Ray, cell: Vector, axis: Axis): number {
  const speed = ray.direction[axis];
  if (speed === 0) {
    return Infinity;
  }
  let border = cell[axis];
  if (speed > 0) {
    border += 1;
  }
  return (border - ray.origin[axis]) / speed;
}

function findNextAxis(ray: Ray, cell: Vector): Axis {
  let nextAxis: Axis = "x";
  for (const axis of AXES) {
    if (getBorderDistance(ray, cell, axis) < getBorderDistance(ray, cell, nextAxis)) {
      nextAxis = axis;
    }
  }
  return nextAxis;
}

function stepAlong(cell: Vector, axis: Axis, amount: number): Vector {
  return { ...cell, [axis]: cell[axis] + amount };
}

export function pickCell(level: Level, ray: Ray): PickedCell | null {
  const { size } = level;
  const entry = findEntry(ray, size);
  if (!entry) {
    return null;
  }
  let cell = getEntryCell(ray, size, entry.distance);
  let axis = entry.axis;
  // A ray can cross each layer, row and column border at most once.
  const maximumSteps = size.width + size.length + size.height;
  for (let step = 0; step <= maximumSteps; step++) {
    const previous = stepAlong(cell, axis, -Math.sign(ray.direction[axis]));
    if (isBlockAt(level, cell)) {
      return { block: cell, free: previous };
    }
    axis = findNextAxis(ray, cell);
    const next = stepAlong(cell, axis, Math.sign(ray.direction[axis]));
    if (next.z < 0) {
      return { block: null, free: cell };
    }
    const isOutside = next.x < 0 || next.y < 0 || next.x >= size.width || next.y >= size.length || next.z >= size.height;
    if (isOutside) {
      return null;
    }
    cell = next;
  }
  return null;
}

type FloorPoint = { x: number; y: number };

function findCrossing({ origin, direction }: Ray, height: number): FloorPoint | null {
  const distance = (height - origin.z) / direction.z;
  if (!Number.isFinite(distance) || distance < -START_TOLERANCE) {
    return null;
  }
  return { x: Math.floor(origin.x + direction.x * distance), y: Math.floor(origin.y + direction.y * distance) };
}

export function pickOnLayer(size: LevelSize, ray: Ray, height: number, layer: number): Vector | null {
  const crossing = findCrossing(ray, height);
  if (!crossing) {
    return null;
  }
  const clampTo = (value: number, limit: number) => Math.min(limit - 1, Math.max(0, value));
  return { x: clampTo(crossing.x, size.width), y: clampTo(crossing.y, size.length), z: layer };
}

/** Ignores blocks in front. Null beside the map. */
export function pickInLayer(size: LevelSize, ray: Ray, layer: number): Vector | null {
  const crossing = findCrossing(ray, layer);
  if (!crossing || isBesideMap(size, { ...crossing, z: layer })) {
    return null;
  }
  return { ...crossing, z: layer };
}
