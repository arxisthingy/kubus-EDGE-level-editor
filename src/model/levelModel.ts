/**
 * Purpose: build the visible 3D model of a level from its solid blocks.
 * State: none.
 * Public API: createLevelModel.
 *
 * Model space: x is level x, y is level height, z is level y minus the level length.
 */
import type { Level, LevelSize } from "../level/levelTypes.ts";
import { MODELS_NAMESPACE, NO_ASSET } from "./assetHash.ts";
import { BLOCK_COLUMNS, getTextureRow, getTopColumn, LEVEL_BASE_HEIGHT } from "./blockTexture.ts";
import { getThemeAssets } from "./levelThemes.ts";
import type { Bounds, Mesh, Model, Vector3 } from "./modelTypes.ts";
import { QuadMeshBuilder } from "./quadMesh.ts";
import type { QuadCorner } from "./quadMesh.ts";

const MODEL_SCALE = 0.1;
const MODEL_EXTENSION = ".rmdl";
const EXIT_RADIUS = 1;

const UP: Vector3 = { x: 0, y: 1, z: 0 };
const EAST: Vector3 = { x: 1, y: 0, z: 0 };
const SOUTH: Vector3 = { x: 0, y: 0, z: 1 };

type Block = { x: number; y: number; layer: number };
type ToModelSpace = (x: number, height: number, y: number) => Vector3;

function isSolid(level: Level, x: number, y: number, layer: number): boolean {
  const { width, length, height } = level.size;
  if (x < 0 || y < 0 || layer < 0 || x >= width || y >= length || layer >= height) {
    return false;
  }
  return level.collisionLayers[layer]!.get(x, y);
}

function isUnderExit(level: Level, block: Block): boolean {
  const { exitPoint } = level;
  const isNearExit = Math.abs(block.x - exitPoint.x) <= EXIT_RADIUS && Math.abs(block.y - exitPoint.y) <= EXIT_RADIUS;
  return isNearExit && block.layer + 1 === exitPoint.z;
}

function getModelCenter(size: LevelSize): Vector3 {
  return { x: size.width / 2, y: (LEVEL_BASE_HEIGHT + size.height) / 2, z: -size.length / 2 };
}

function createSpaceConverter(size: LevelSize, center: Vector3): ToModelSpace {
  return (x, height, y) => ({
    x: (x - center.x) / MODEL_SCALE,
    y: (height - center.y) / MODEL_SCALE,
    z: (y - size.length - center.z) / MODEL_SCALE,
  });
}

function addTop(builder: QuadMeshBuilder, block: Block, toModel: ToModelSpace): void {
  const { x, y } = block;
  const top = block.layer + 1;
  const column = getTopColumn(x, y);
  const v = getTextureRow(top - LEVEL_BASE_HEIGHT);
  const createCorner = (cornerX: number, cornerY: number, u: number): QuadCorner => ({
    position: toModel(cornerX, top, cornerY),
    texture: { u, v },
  });
  const corners: [QuadCorner, QuadCorner, QuadCorner, QuadCorner] = [
    createCorner(x, y, column.left),
    createCorner(x + 1, y, column.right),
    createCorner(x, y + 1, column.left),
    createCorner(x + 1, y + 1, column.right),
  ];
  builder.add({ normal: UP, corners });
}

function addEastSide(builder: QuadMeshBuilder, block: Block, toModel: ToModelSpace): void {
  const { y, layer } = block;
  const east = block.x + 1;
  const bottom = Math.max(layer, LEVEL_BASE_HEIGHT);
  const createCorner = (cornerY: number, height: number, u: number): QuadCorner => ({
    position: toModel(east, height, cornerY),
    texture: { u, v: getTextureRow(height) },
  });
  const corners: [QuadCorner, QuadCorner, QuadCorner, QuadCorner] = [
    createCorner(y + 1, layer + 1, BLOCK_COLUMNS.east.left),
    createCorner(y, layer + 1, BLOCK_COLUMNS.east.right),
    createCorner(y + 1, bottom, BLOCK_COLUMNS.east.left),
    createCorner(y, bottom, BLOCK_COLUMNS.east.right),
  ];
  builder.add({ normal: EAST, corners });
}

function addSouthSide(builder: QuadMeshBuilder, block: Block, toModel: ToModelSpace): void {
  const { x, layer } = block;
  const south = block.y + 1;
  const bottom = Math.max(layer, LEVEL_BASE_HEIGHT);
  const createCorner = (cornerX: number, height: number, u: number): QuadCorner => ({
    position: toModel(cornerX, height, south),
    texture: { u, v: getTextureRow(height) },
  });
  const corners: [QuadCorner, QuadCorner, QuadCorner, QuadCorner] = [
    createCorner(x, layer + 1, BLOCK_COLUMNS.south.left),
    createCorner(x + 1, layer + 1, BLOCK_COLUMNS.south.right),
    createCorner(x, bottom, BLOCK_COLUMNS.south.left),
    createCorner(x + 1, bottom, BLOCK_COLUMNS.south.right),
  ];
  builder.add({ normal: SOUTH, corners });
}

/** The fixed camera only ever sees the top, east and south faces. */
function addVisibleFaces(builder: QuadMeshBuilder, level: Level, block: Block, toModel: ToModelSpace): void {
  const { x, y, layer } = block;
  if (!isSolid(level, x, y, layer)) {
    return;
  }
  if (!isSolid(level, x, y, layer + 1) && !isUnderExit(level, block)) {
    addTop(builder, block, toModel);
  }
  if (!isSolid(level, x + 1, y, layer)) {
    addEastSide(builder, block, toModel);
  }
  if (!isSolid(level, x, y + 1, layer)) {
    addSouthSide(builder, block, toModel);
  }
}

function measureBounds(meshes: Mesh[]): Bounds | null {
  if (meshes.length === 0) {
    return null;
  }
  const minimum = [Infinity, Infinity, Infinity];
  const maximum = [-Infinity, -Infinity, -Infinity];
  for (const { positions } of meshes) {
    positions.forEach((value, index) => {
      const axis = index % 3;
      minimum[axis] = Math.min(minimum[axis]!, value);
      maximum[axis] = Math.max(maximum[axis]!, value);
    });
  }
  return { minimum: toVector3(minimum), maximum: toVector3(maximum) };
}

function toVector3(values: number[]): Vector3 {
  return { x: values[0]!, y: values[1]!, z: values[2]! };
}

function createLevelMeshes(level: Level, center: Vector3): Mesh[] {
  const { width, length, height } = level.size;
  const builder = new QuadMeshBuilder();
  const toModel = createSpaceConverter(level.size, center);
  for (let layer = 0; layer < height; layer++) {
    for (let y = 0; y < length; y++) {
      for (let x = 0; x < width; x++) {
        addVisibleFaces(builder, level, { x, y, layer }, toModel);
      }
    }
  }
  return builder.build(getThemeAssets(level.theme).material);
}

export function createLevelModel(level: Level, levelName: string): Model {
  const center = getModelCenter(level.size);
  const meshes = createLevelMeshes(level, center);
  return {
    name: levelName + MODEL_EXTENSION,
    namespace: MODELS_NAMESPACE,
    child: getThemeAssets(level.theme).scenery,
    sibling: { ...NO_ASSET },
    transform: {
      uniformScale: 1,
      translate: center,
      rotate: { x: 0, y: 0, z: 0 },
      scale: { x: MODEL_SCALE, y: MODEL_SCALE, z: MODEL_SCALE },
    },
    bounds: measureBounds(meshes),
    meshes,
    // Every official level model has these values.
    unknown: { first: 1, second: 4096, beforeTransform: [0, 0, 0], afterTransformFloat: 1, afterTransformInteger: 0, footer: null },
  };
}
