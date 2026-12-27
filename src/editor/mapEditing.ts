/**
 * Purpose: the changes a map maker can make to a level.
 * State: none. Each function changes the level it is given.
 * Public API: createNewMap, NewMapFloor, fillBlocks, eraseBlocks, placeSpawn, placeExit, togglePrism, resizeMap, growMap,
 * and size limits.
 *
 * Cells use level coordinates: z is a block's layer, or the position of something standing in that cell.
 */
import { BitGrid } from "../level/bitGrid.ts";
import { createEmptyLevel } from "../level/createLevel.ts";
import { deriveSizeFields } from "../level/derivedFields.ts";
import type { Level, LevelSize, Vector } from "../level/levelTypes.ts";
import { removeElementsOutside } from "./elements.ts";
import { isSameCell } from "./mapCells.ts";

export const MIN_MAP_SIDE = 4;
export const MAX_MAP_SIDE = 256;
export const MIN_MAP_HEIGHT = 1;
export const MAX_MAP_HEIGHT = 32;

const SPAWN_DROP_HEIGHT = 7;
const PRISM_ENERGY = 1;
const DEFAULT_SPAWN_INSET = 1;
const DEFAULT_EXIT_INSET = 2;
/** The exit covers the blocks around it too. */
const EXIT_REACH = 1;

/** Both corners are included. */
export type CellArea = { from: Vector; to: Vector };

function requireMapSize(size: LevelSize): void {
  const isWhole = [size.width, size.length, size.height].every(Number.isInteger);
  const isSideValid = [size.width, size.length].every((side) => side >= MIN_MAP_SIDE && side <= MAX_MAP_SIDE);
  if (!isWhole || !isSideValid || size.height < MIN_MAP_HEIGHT || size.height > MAX_MAP_HEIGHT) {
    throw new RangeError(
      `Width and length must be ${MIN_MAP_SIDE} to ${MAX_MAP_SIDE}, and height ${MIN_MAP_HEIGHT} to ${MAX_MAP_HEIGHT}`,
    );
  }
}

function forEachCell(size: LevelSize, area: CellArea, visit: (cell: Vector) => void): void {
  const { from, to } = area;
  for (let z = Math.max(0, Math.min(from.z, to.z)); z <= Math.min(size.height - 1, Math.max(from.z, to.z)); z++) {
    for (let y = Math.max(0, Math.min(from.y, to.y)); y <= Math.min(size.length - 1, Math.max(from.y, to.y)); y++) {
      for (let x = Math.max(0, Math.min(from.x, to.x)); x <= Math.min(size.width - 1, Math.max(from.x, to.x)); x++) {
        visit({ x, y, z });
      }
    }
  }
}

function removePrismsInside(level: Level, area: CellArea): void {
  const isBetween = (value: number, first: number, second: number) =>
    value >= Math.min(first, second) && value <= Math.max(first, second);
  level.prisms = level.prisms.filter(({ position }) => {
    const { from, to } = area;
    const isInside =
      isBetween(position.x, from.x, to.x) && isBetween(position.y, from.y, to.y) && isBetween(position.z, from.z, to.z);
    return !isInside;
  });
}

export function fillBlocks(level: Level, area: CellArea): void {
  forEachCell(level.size, area, (cell) => level.collisionLayers[cell.z]!.set(cell.x, cell.y, true));
  removePrismsInside(level, area);
}

/** Also removes the prisms standing on them. */
export function eraseBlocks(level: Level, area: CellArea): void {
  forEachCell(level.size, area, (cell) => level.collisionLayers[cell.z]!.set(cell.x, cell.y, false));
  const top = Math.max(area.from.z, area.to.z) + 1;
  removePrismsInside(level, { from: { ...area.from, z: top }, to: { ...area.to, z: top } });
}

export function placeSpawn(level: Level, landing: Vector): void {
  level.spawnPoint = { ...landing, z: landing.z + SPAWN_DROP_HEIGHT };
}

export function placeExit(level: Level, cell: Vector): void {
  level.exitPoint = { ...cell };
}

export function togglePrism(level: Level, cell: Vector): void {
  const remaining = level.prisms.filter((prism) => !isSameCell(prism.position, cell));
  if (remaining.length === level.prisms.length) {
    remaining.push({ position: { ...cell }, energy: PRISM_ENERGY });
  }
  level.prisms = remaining;
}

function resizeGrid(grid: BitGrid, width: number, length: number): BitGrid {
  const resized = new BitGrid(width, length);
  for (let y = 0; y < Math.min(length, grid.length); y++) {
    for (let x = 0; x < Math.min(width, grid.width); x++) {
      resized.set(x, y, grid.get(x, y));
    }
  }
  return resized;
}

function clampToFloor(size: LevelSize, cell: Vector): Vector {
  return { x: Math.min(cell.x, size.width - 1), y: Math.min(cell.y, size.length - 1), z: cell.z };
}

export function resizeMap(level: Level, size: LevelSize): void {
  requireMapSize(size);
  const { minimapWidth, minimapLength } = deriveSizeFields(size);
  level.collisionLayers = Array.from({ length: size.height }, (_, layer) => {
    const existing = level.collisionLayers[layer];
    if (!existing) {
      return new BitGrid(size.width, size.length);
    }
    return resizeGrid(existing, size.width, size.length);
  });
  level.legacyMinimap = new BitGrid(minimapWidth, minimapLength);
  level.size = { ...size };
  level.spawnPoint = clampToFloor(size, level.spawnPoint);
  level.exitPoint = clampToFloor(size, level.exitPoint);
  removeElementsOutside(level, size);
  level.prisms = level.prisms.filter(({ position }) => position.x < size.width && position.y < size.length && position.z <= size.height);
}

export function growMap(level: Level, layer: number): void {
  if (layer >= level.size.height) {
    resizeMap(level, { ...level.size, height: layer + 1 });
  }
}

/** "empty" still has ground under the start and exit. */
export type NewMapFloor = "full" | "empty";

export function createNewMap(id: number, title: string, size: LevelSize, floor: NewMapFloor = "full"): Level {
  requireMapSize(size);
  const middle = Math.floor(size.length / 2);
  const exitPoint = { x: size.width - DEFAULT_EXIT_INSET, y: middle, z: 1 };
  const level = createEmptyLevel({ id, title, size, spawnPoint: { x: 0, y: 0, z: 0 }, exitPoint });
  const start = { x: DEFAULT_SPAWN_INSET, y: middle, z: 1 };
  placeSpawn(level, start);
  if (floor === "full") {
    fillBlocks(level, { from: { x: 0, y: 0, z: 0 }, to: { x: size.width - 1, y: size.length - 1, z: 0 } });
    return level;
  }
  const below = { ...start, z: 0 };
  fillBlocks(level, { from: below, to: below });
  const { x, y } = exitPoint;
  fillBlocks(level, { from: { x: x - EXIT_REACH, y: y - EXIT_REACH, z: 0 }, to: { x: x + EXIT_REACH, y: y + EXIT_REACH, z: 0 } });
  return level;
}
