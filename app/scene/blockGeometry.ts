/**
 * Purpose: build the drawn blocks, laid out for the game's own block textures.
 * State: none.
 * Public API: createBlockGeometry.
 *
 * Scene axes: x is level x, y is height, z is level y.
 */
import { BufferAttribute, BufferGeometry } from "three";
import { isBlockAt } from "../../src/editor/mapCells.ts";
import type { Level, Vector } from "../../src/level/levelTypes.ts";
import { BLOCK_COLUMNS, getTextureRow, getTopColumn, LEVEL_BASE_HEIGHT } from "../../src/model/blockTexture.ts";
import type { TextureColumn } from "../../src/model/blockTexture.ts";

type Side = { step: Vector; column: TextureColumn; corners: readonly [first: Offset, second: Offset] };
type Offset = readonly [x: number, y: number];
type Corner = readonly [x: number, height: number, y: number];

/** Keeps blocks above the texture's four rows in its lightest shade. */
const LOWEST_TEXTURE_ROW = 0.005;

/** Counterclockwise from outside, as x and y offsets. */
const SIDES: readonly Side[] = [
  { step: { x: 0, y: 1, z: 0 }, column: BLOCK_COLUMNS.south, corners: [[0, 1], [1, 1]] },
  { step: { x: 0, y: -1, z: 0 }, column: BLOCK_COLUMNS.south, corners: [[1, 0], [0, 0]] },
  { step: { x: 1, y: 0, z: 0 }, column: BLOCK_COLUMNS.east, corners: [[1, 1], [1, 0]] },
  { step: { x: -1, y: 0, z: 0 }, column: BLOCK_COLUMNS.east, corners: [[0, 0], [0, 1]] },
];

class FaceCollector {
  readonly positions: number[] = [];
  readonly texturePoints: number[] = [];

  /** Corners start at the bottom left. */
  add(corners: readonly [Corner, Corner, Corner, Corner], column: TextureColumn, bottomRow: number, topRow: number): void {
    const points = [
      [column.left, bottomRow],
      [column.right, bottomRow],
      [column.right, topRow],
      [column.left, topRow],
    ] as const;
    for (const index of [0, 1, 2, 0, 2, 3] as const) {
      this.positions.push(...corners[index]);
      this.texturePoints.push(...points[index]);
    }
  }
}

function getVisibleRow(height: number): number {
  return Math.max(getTextureRow(height), LOWEST_TEXTURE_ROW);
}

function addTop(faces: FaceCollector, { x, y, z }: Vector): void {
  const top = z + 1;
  const row = getVisibleRow(top - LEVEL_BASE_HEIGHT);
  faces.add([[x, top, y + 1], [x + 1, top, y + 1], [x + 1, top, y], [x, top, y]], getTopColumn(x, y), row, row);
}

function addSide(faces: FaceCollector, { x, y, z }: Vector, side: Side): void {
  const bottom = Math.max(z, LEVEL_BASE_HEIGHT);
  const top = z + 1;
  const [first, second] = side.corners;
  faces.add(
    [
      [x + first[0], bottom, y + first[1]],
      [x + second[0], bottom, y + second[1]],
      [x + second[0], top, y + second[1]],
      [x + first[0], top, y + first[1]],
    ],
    side.column,
    getVisibleRow(bottom),
    getVisibleRow(top),
  );
}

function addBlock(faces: FaceCollector, level: Level, cell: Vector): void {
  if (!isBlockAt(level, { ...cell, z: cell.z + 1 })) {
    addTop(faces, cell);
  }
  for (const side of SIDES) {
    if (!isBlockAt(level, { x: cell.x + side.step.x, y: cell.y + side.step.y, z: cell.z })) {
      addSide(faces, cell, side);
    }
  }
}

export function createBlockGeometry(level: Level): BufferGeometry {
  const faces = new FaceCollector();
  level.collisionLayers.forEach((layer, z) => {
    for (let y = 0; y < level.size.length; y++) {
      for (let x = 0; x < level.size.width; x++) {
        if (layer.get(x, y)) {
          addBlock(faces, level, { x, y, z });
        }
      }
    }
  });
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(faces.positions), 3));
  geometry.setAttribute("uv", new BufferAttribute(new Float32Array(faces.texturePoints), 2));
  return geometry;
}
