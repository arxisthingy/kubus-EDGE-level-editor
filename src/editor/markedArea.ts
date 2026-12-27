/**
 * Purpose: move, turn, mirror or remove marked blocks together with everything on them.
 * State: none. Each function changes the level it is given.
 * Public API: moveArea, turnArea, removeArea, isInsideArea, isStandingOn, getCorner, getAreaSize.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import { listBlocks } from "./blockPlatform.ts";
import { removeElement } from "./elements.ts";
import type { ElementKind } from "./elements.ts";
import { isSameCell } from "./mapCells.ts";
import { findLanding } from "./mapCheck.ts";
import { eraseBlocks, fillBlocks } from "./mapEditing.ts";
import type { CellArea } from "./mapEditing.ts";
import { addStep, createShift, createTurn, getTurnedSize, listPartsInside, placeParts } from "./placingParts.ts";
import type { Placing, Turn } from "./placingParts.ts";
import { createGroupNumber, NO_GROUP } from "./platformGroup.ts";

function isBetween(value: number, first: number, second: number): boolean {
  return value >= Math.min(first, second) && value <= Math.max(first, second);
}

export function isInsideArea({ from, to }: CellArea, cell: Vector): boolean {
  return isBetween(cell.x, from.x, to.x) && isBetween(cell.y, from.y, to.y) && isBetween(cell.z, from.z, to.z);
}

/** A platform's position is the cell above it. */
export function isStandingOn({ from, to }: CellArea, cell: Vector): boolean {
  return isInsideArea({ from: { ...from, z: from.z + 1 }, to: { ...to, z: to.z + 1 } }, cell);
}

export function getCorner({ from, to }: CellArea): Vector {
  return { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) };
}

export function getAreaSize({ from, to }: CellArea): Vector {
  return { x: Math.abs(to.x - from.x) + 1, y: Math.abs(to.y - from.y) + 1, z: Math.abs(to.z - from.z) + 1 };
}

function placeArea(level: Level, area: CellArea, placing: Placing): void {
  const isStanding = (cell: Vector) => isStandingOn(area, cell);
  const { movePoint } = placing;
  const landing = findLanding(level);
  const blocks = listBlocks(level, area);
  const parts = listPartsInside(level, isStanding);
  // Editing the blocks would remove the prisms being moved.
  level.prisms = level.prisms.filter((prism) => !parts.prisms.includes(prism));
  blocks.forEach((cell) => eraseBlocks(level, { from: cell, to: cell }));
  blocks.map(movePoint).forEach((cell) => fillBlocks(level, { from: cell, to: cell }));
  placeParts(parts, placing);
  const remaining = level.prisms.filter(({ position }) => !parts.prisms.some((moved) => isSameCell(moved.position, position)));
  level.prisms = [...remaining, ...parts.prisms];
  for (const cube of level.otherCubes) {
    if (isStanding(cube.triggerPosition)) {
      cube.triggerPosition = movePoint(cube.triggerPosition);
    }
  }
  if (landing && isStanding(landing)) {
    level.spawnPoint = movePoint(level.spawnPoint);
  }
  if (isStanding(level.exitPoint)) {
    level.exitPoint = movePoint(level.exitPoint);
  }
}

export function moveArea(level: Level, area: CellArea, step: Vector): void {
  placeArea(level, area, createShift(step));
}

/** A new group number tells that the pieces changed places. */
function renumberGroups(level: Level, area: CellArea): void {
  const { movingPlatforms } = listPartsInside(level, (cell) => isStandingOn(area, cell));
  const numbers = new Map<number, number>();
  for (const platform of movingPlatforms) {
    if (platform.clones >= NO_GROUP) {
      continue;
    }
    const number = numbers.get(platform.clones) ?? createGroupNumber(level);
    numbers.set(platform.clones, number);
    platform.clones = number;
  }
}

/** Keeps its corner where the map has room. Returns the new area. */
export function turnArea(level: Level, area: CellArea, turn: Turn): CellArea {
  const corner = getCorner(area);
  const size = getAreaSize(area);
  const turned = getTurnedSize(size, turn);
  const { width, length } = level.size;
  const newCorner = { x: Math.min(corner.x, width - turned.x), y: Math.min(corner.y, length - turned.y), z: corner.z };
  if (newCorner.x < 0 || newCorner.y < 0) {
    throw new RangeError("There is no room in the level to turn this");
  }
  renumberGroups(level, area);
  placeArea(level, area, createTurn(turn, size, corner, newCorner));
  return { from: newCorner, to: addStep(newCorner, { x: turned.x - 1, y: turned.y - 1, z: turned.z - 1 }) };
}

/** Every map needs a start and an exit, so those stay. */
export function removeArea(level: Level, area: CellArea): void {
  const parts = listPartsInside(level, (cell) => isStandingOn(area, cell));
  const removeAll = (kind: ElementKind, list: readonly unknown[], removed: readonly unknown[]) => {
    for (const part of removed) {
      const index = list.indexOf(part);
      // A removed platform has already taken its buttons along.
      if (index >= 0) {
        removeElement(level, { kind, index });
      }
    }
  };
  removeAll("platform", level.movingPlatforms, parts.movingPlatforms);
  removeAll("button", level.buttons, parts.buttons);
  removeAll("bumper", level.bumpers, parts.bumpers);
  removeAll("falling", level.fallingPlatforms, parts.fallingPlatforms);
  removeAll("checkpoint", level.checkpoints, parts.checkpoints);
  removeAll("camera", level.cameraTriggers, parts.cameraTriggers);
  removeAll("shadow", level.otherCubes, parts.otherCubes);
  removeAll("resizer", level.resizers, parts.resizers);
  level.prisms = level.prisms.filter((prism) => !parts.prisms.includes(prism));
  eraseBlocks(level, area);
}
