/**
 * Purpose: work out where a dragged thing goes, following the ground under the pointer.
 * State: none. A Grab describes one drag and is not changed.
 * Public API: Grab, grabThing, findStep, findSliceStep, shiftArea, NO_STEP.
 */
import { readLevel } from "../level/levelReader.ts";
import type { Level, LevelSize, Vector } from "../level/levelTypes.ts";
import { writeLevel } from "../level/levelWriter.ts";
import { createAxisStep, listAxes } from "./axisDrag.ts";
import { pickStandingCell } from "./elementPicking.ts";
import { isBlockAt } from "./mapCells.ts";
import { eraseBlocks } from "./mapEditing.ts";
import type { CellArea } from "./mapEditing.ts";
import { pickCell, pickOnLayer } from "./mapPicking.ts";
import type { Ray } from "./mapPicking.ts";
import { getMovableArea } from "./moving.ts";
import type { Movable } from "./moving.ts";

export const NO_STEP: Vector = { x: 0, y: 0, z: 0 };

export type Grab = {
  movable: Movable;
  area: CellArea;
  /** Leaves out a dragged block, so it cannot land on itself. */
  ground: Level;
  keepsHeight: boolean;
  /** Keeps a plain click from moving anything. */
  grabbed: Vector;
};

/** Platforms often hang over a gap, and a marked area is mostly moved sideways. */
function doesKeepHeight(movable: Movable, isMarked: boolean): boolean {
  if (movable.kind === "stop") {
    return true;
  }
  if (movable.kind === "element") {
    return movable.element.kind === "platform" || movable.element.kind === "falling";
  }
  return isMarked;
}

function pickBeside(size: LevelSize, area: CellArea, ray: Ray): Vector | null {
  return pickOnLayer(size, ray, area.from.z + 1, area.from.z);
}

function pickPlace({ movable, area, ground, keepsHeight }: Omit<Grab, "grabbed">, ray: Ray): Vector | null {
  if (keepsHeight) {
    return pickBeside(ground.size, area, ray);
  }
  let place = pickStandingCell(ground, ray);
  if (movable.kind === "area") {
    place = pickCell(ground, ray)?.free ?? null;
  }
  return place ?? pickBeside(ground.size, area, ray);
}

export function grabThing(level: Level, movable: Movable, ray: Ray, isMarked: boolean): Grab | null {
  const area = getMovableArea(level, movable);
  const keepsHeight = doesKeepHeight(movable, isMarked);
  let ground = level;
  if (movable.kind === "area" && !isMarked) {
    ground = readLevel(writeLevel(level));
    eraseBlocks(ground, area);
  }
  const grab = { movable, area, ground, keepsHeight };
  const grabbed = pickPlace(grab, ray);
  return grabbed && { ...grab, grabbed };
}

function settle(ground: Level, cell: Vector): number {
  let { z } = cell;
  while (isBlockAt(ground, { ...cell, z })) {
    z++;
  }
  for (let height = z; height > 0; height--) {
    if (isBlockAt(ground, { ...cell, z: height - 1 })) {
      return height;
    }
  }
  return z;
}

function limitDistance(distance: number, first: number, second: number, side: number): number {
  const lowest = -Math.min(first, second);
  const highest = side - 1 - Math.max(first, second);
  // Something that already sticks out, such as the exit at the edge, may stay that way.
  return Math.max(Math.min(lowest, 0), Math.min(Math.max(highest, 0), distance));
}

export function shiftArea({ from, to }: CellArea, step: Vector): CellArea {
  const shift = (cell: Vector) => ({ x: cell.x + step.x, y: cell.y + step.y, z: cell.z + step.z });
  return { from: shift(from), to: shift(to) };
}

export function findStep(grab: Grab, ray: Ray): Vector | null {
  const { movable, area, ground, grabbed } = grab;
  const place = pickPlace(grab, ray);
  if (!place) {
    return null;
  }
  const step = {
    x: limitDistance(place.x - grabbed.x, area.from.x, area.to.x, ground.size.width),
    y: limitDistance(place.y - grabbed.y, area.from.y, area.to.y, ground.size.length),
    z: 0,
  };
  if (grab.keepsHeight || (step.x === 0 && step.y === 0)) {
    return step;
  }
  const center = { x: (area.from.x + area.to.x) / 2 + step.x, y: (area.from.y + area.to.y) / 2 + step.y, z: place.z };
  let height = place.z;
  if (center.x !== place.x || center.y !== place.y) {
    height = settle(ground, center);
  }
  if (movable.kind === "area" && height >= ground.size.height) {
    return null;
  }
  return { ...step, z: height - area.from.z };
}

export function findSliceStep(size: LevelSize, movable: Movable, area: CellArea, from: Vector, to: Vector): Vector {
  const step = { ...NO_STEP };
  for (const axis of listAxes(movable)) {
    step[axis] = createAxisStep(size, movable, area, axis, to[axis] - from[axis])[axis];
  }
  return step;
}
