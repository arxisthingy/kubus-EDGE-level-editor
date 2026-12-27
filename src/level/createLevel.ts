/**
 * Purpose: create a new level with nothing in it.
 * State: none.
 * Public API: createEmptyLevel, NewLevelOptions, DEFAULT_ZOOM.
 */
import { BitGrid } from "./bitGrid.ts";
import { deriveSizeFields } from "./derivedFields.ts";
import type { Level, LevelSize, Vector } from "./levelTypes.ts";

const DEFAULT_TIME_THRESHOLDS = [20, 30, 60, 90, 120];
export const DEFAULT_ZOOM = 2;

export type NewLevelOptions = { id: number; title: string; size: LevelSize; spawnPoint: Vector; exitPoint: Vector };

export function createEmptyLevel(options: NewLevelOptions): Level {
  const { size } = options;
  const { minimapWidth, minimapLength } = deriveSizeFields(size);
  return {
    ...options,
    timeThresholds: [...DEFAULT_TIME_THRESHOLDS],
    legacyMinimap: new BitGrid(minimapWidth, minimapLength),
    collisionLayers: Array.from({ length: size.height }, () => new BitGrid(size.width, size.length)),
    zoom: DEFAULT_ZOOM,
    camera: null,
    movingPlatforms: [],
    bumpers: [],
    fallingPlatforms: [],
    checkpoints: [],
    cameraTriggers: [],
    prisms: [],
    blockEvents: [],
    buttons: [],
    otherCubes: [],
    resizers: [],
    theme: 0,
    musicJava: 0,
    music: 0,
  };
}
