/**
 * Purpose: work in one layer, row or column of the map, as the flat views do.
 * State: none.
 * Public API: Slice, CutLevel, Pointing, isUpright, cutLevel, getSliceFace, startAtSlice, pickInSlice,
 * pickNearSlice, pickCorner, pointAt.
 *
 * The viewer is always on the side where the axis counts up, so everything past the slice is between them and it.
 */
import { BitGrid } from "../level/bitGrid.ts";
import type { Level, LevelSize, Vector } from "../level/levelTypes.ts";
import type { Axis } from "./axisDrag.ts";
import { isBesideMap } from "./mapCells.ts";
import { MAX_MAP_HEIGHT } from "./mapEditing.ts";
import type { CellArea } from "./mapEditing.ts";
import { pickOnLayer } from "./mapPicking.ts";
import type { Ray } from "./mapPicking.ts";

export type Slice = { axis: Axis; cell: number };

/** "seen" leaves out the blocks in front of the slice. */
export type CutLevel = { seen: Level; within: Level; behind: Level };

export type Pointing = {
  seen: Level;
  sight: Ray;
  /** Straight down in the side views, to find the ground. */
  ground: Ray;
  /** Only set in upright slices. Null beside the map. */
  cell: Vector | null;
};

/** Keeps the slice's own front from being cut off. */
const FACE_MARGIN = 0.05;
/** Just under the top, so the cell above is not hit. */
const CELL_TOP = 0.999;

export function isUpright(slice: Slice | null): slice is Slice {
  return slice !== null && slice.axis !== "z";
}

function keepBlocks(level: Level, keeps: (cell: Vector) => boolean): Level {
  const { width, length } = level.size;
  const collisionLayers = level.collisionLayers.map((layer, z) => {
    const kept = new BitGrid(width, length);
    for (let y = 0; y < length; y++) {
      for (let x = 0; x < width; x++) {
        if (layer.get(x, y) && keeps({ x, y, z })) {
          kept.set(x, y, true);
        }
      }
    }
    return kept;
  });
  return { ...level, collisionLayers };
}

export function cutLevel(level: Level, { axis, cell }: Slice): CutLevel {
  return {
    seen: keepBlocks(level, (block) => block[axis] <= cell),
    within: keepBlocks(level, (block) => block[axis] === cell),
    behind: keepBlocks(level, (block) => block[axis] < cell),
  };
}

/** Things standing on a layer belong to it. */
export function getSliceFace({ axis, cell }: Slice): number {
  if (axis === "z") {
    return cell + 2 + FACE_MARGIN;
  }
  return cell + 1 + FACE_MARGIN;
}

function moveAlong({ origin, direction }: Ray, axis: Axis, place: number): Vector {
  const distance = (place - origin[axis]) / direction[axis];
  return { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance, z: origin.z + direction.z * distance };
}

export function startAtSlice(ray: Ray, slice: Slice): Ray {
  return { origin: moveAlong(ray, slice.axis, getSliceFace(slice)), direction: ray.direction };
}

export function pickNearSlice(ray: Ray, { axis, cell }: Slice): Vector {
  const place = moveAlong(ray, axis, cell + 0.5);
  return { x: Math.floor(place.x), y: Math.floor(place.y), z: Math.floor(place.z), [axis]: cell };
}

/** Null beside the map. Above it is room to build. */
export function pickInSlice(size: LevelSize, ray: Ray, slice: Slice): Vector | null {
  const cell = pickNearSlice(ray, slice);
  if (isBesideMap(size, cell) || cell.z < 0 || cell.z >= MAX_MAP_HEIGHT) {
    return null;
  }
  return cell;
}

/** From above the corner keeps its height, in an upright slice its depth. */
export function pickCorner(size: LevelSize, pointing: Pointing, { to }: CellArea, floor: number, slice: Slice | null): Vector | null {
  if (!isUpright(slice)) {
    return pickOnLayer(size, pointing.sight, floor, to.z);
  }
  const clamp = (value: number, limit: number) => Math.min(limit - 1, Math.max(0, value));
  const { x, y, z } = pickNearSlice(pointing.sight, slice);
  return { x: clamp(x, size.width), y: clamp(y, size.length), z: clamp(z, MAX_MAP_HEIGHT), [slice.axis]: to[slice.axis] };
}

export function pointAt(seen: Level, sight: Ray, slice: Slice | null): Pointing {
  let cell: Vector | null = null;
  if (isUpright(slice)) {
    cell = pickInSlice(seen.size, sight, slice);
  }
  if (!cell) {
    return { seen, sight, ground: sight, cell };
  }
  const origin = { x: cell.x + 0.5, y: cell.y + 0.5, z: cell.z + CELL_TOP };
  return { seen, sight, ground: { origin, direction: { x: 0, y: 0, z: -1 } }, cell };
}
