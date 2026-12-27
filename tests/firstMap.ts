/**
 * Purpose: a small flat map for the tests.
 * State: none.
 * Public API: FIRST_MAP_NAME, createFirstMap.
 */
import { createEmptyLevel } from "../src/level/createLevel.ts";
import type { Level } from "../src/level/levelTypes.ts";

export const FIRST_MAP_NAME = "custom_first_map";

const FIRST_MAP_ID = 9001;
const FLOOR_HEIGHT = 1;
const SPAWN_DROP_HEIGHT = 8;
const PRISM_CELLS = [
  { x: 4, y: 6 },
  { x: 8, y: 6 },
  { x: 11, y: 2 },
] as const;
const RAISED_CELLS = [
  { x: 7, y: 2 },
  { x: 7, y: 3 },
  { x: 7, y: 4 },
] as const;

function fillFloor(level: Level): void {
  const floor = level.collisionLayers[0]!;
  for (let y = 0; y < level.size.length; y++) {
    for (let x = 0; x < level.size.width; x++) {
      floor.set(x, y, true);
    }
  }
}

function addRaisedBlocks(level: Level): void {
  for (const cell of RAISED_CELLS) {
    level.collisionLayers[FLOOR_HEIGHT]!.set(cell.x, cell.y, true);
  }
}

export function createFirstMap(): Level {
  const level = createEmptyLevel({
    id: FIRST_MAP_ID,
    title: "my first level",
    size: { width: 16, length: 10, height: 2 },
    spawnPoint: { x: 2, y: 5, z: SPAWN_DROP_HEIGHT },
    exitPoint: { x: 13, y: 5, z: FLOOR_HEIGHT },
  });
  fillFloor(level);
  addRaisedBlocks(level);
  level.prisms = PRISM_CELLS.map((cell) => ({ position: { ...cell, z: FLOOR_HEIGHT }, energy: 1 }));
  return level;
}
