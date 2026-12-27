/**
 * Purpose: answer simple questions about the cells of a level.
 * State: none.
 * Public API: isSameCell, getDistance, isInsideMap, isBesideMap, isBlockAt, findSurface, findGround.
 *
 * Cells use level coordinates: z is a block's layer, or the position of something standing in that cell.
 */
import type { Level, LevelSize, Vector } from "../level/levelTypes.ts";

export function isSameCell(first: Vector, second: Vector): boolean {
  return first.x === second.x && first.y === second.y && first.z === second.z;
}

export function getDistance(first: Vector, second: Vector): number {
  return Math.abs(first.x - second.x) + Math.abs(first.y - second.y) + Math.abs(first.z - second.z);
}

export function isInsideMap(size: LevelSize, cell: Vector): boolean {
  return !isBesideMap(size, cell) && cell.z >= 0 && cell.z < size.height;
}

export function isBesideMap(size: LevelSize, { x, y }: Vector): boolean {
  return x < 0 || y < 0 || x >= size.width || y >= size.length;
}

export function isBlockAt(level: Level, cell: Vector): boolean {
  return isInsideMap(level.size, cell) && level.collisionLayers[cell.z]!.get(cell.x, cell.y);
}

/** The bottom of the map in an empty column. */
export function findGround(level: Level, cell: Vector): number {
  let { z } = cell;
  while (z > 0 && !isBlockAt(level, { ...cell, z: z - 1 })) {
    z--;
  }
  return z;
}

export function findSurface(level: Level, cell: Vector): Vector {
  let z = cell.z;
  while (isBlockAt(level, { ...cell, z })) {
    z++;
  }
  return { ...cell, z };
}
