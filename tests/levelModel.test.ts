import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { createEmptyLevel } from "../src/level/createLevel.ts";
import { readLevel } from "../src/level/levelReader.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { hashAsset, hashToHex, MODELS_NAMESPACE } from "../src/model/assetHash.ts";
import { createLevelModel } from "../src/model/levelModel.ts";
import { MAX_MESH_VERTICES } from "../src/model/modelFormat.ts";
import { readModel } from "../src/model/modelReader.ts";
import type { Model } from "../src/model/modelTypes.ts";
import { writeModel } from "../src/model/modelWriter.ts";
import { STEAM_GAME_FOLDER } from "../src/game/steamGame.ts";

const VERTICES_PER_BLOCK_WITH_THREE_FACES = 18;

function createSmallLevel(width: number, length: number): Level {
  const size = { width, length, height: 1 };
  const farAway = { x: -10, y: -10, z: 1 };
  return createEmptyLevel({ id: 9001, title: "test", size, spawnPoint: farAway, exitPoint: farAway });
}

/** Top faces as "x,y,height", found from triangle centers. */
function findTopCells(model: Model): Set<string> {
  const cells = new Set<string>();
  const { translate, scale } = model.transform;
  for (const { positions, normals } of model.meshes) {
    for (let start = 0; start < positions.length; start += 9) {
      if (normals![start + 1]! < 0.9) {
        continue;
      }
      const centerX = (positions[start]! + positions[start + 3]! + positions[start + 6]!) / 3;
      const centerZ = (positions[start + 2]! + positions[start + 5]! + positions[start + 8]!) / 3;
      const height = positions[start + 1]! * scale.y + translate.y;
      cells.add([Math.floor(centerX * scale.x + translate.x), Math.floor(centerZ * scale.z + translate.z), height.toFixed(1)].join());
    }
  }
  return cells;
}

/** A few official maps, level201 included, keep loose floor pieces around the exit. Most leave the area empty. */
function removeExitArea(cells: Set<string>, level: Level): string[] {
  const { exitPoint, size } = level;
  const outside = [...cells].filter((cell) => {
    const [x, z, height] = cell.split(",").map(Number) as [number, number, number];
    const isNearExit = Math.abs(x - exitPoint.x) <= 1 && Math.abs(z + size.length - exitPoint.y) <= 1;
    return !isNearExit || height !== exitPoint.z;
  });
  return outside.sort();
}

function windingDirection(positions: Float32Array, start: number): number[] {
  const edge = (from: number, to: number, axis: number) => positions[start + to * 3 + axis]! - positions[start + from * 3 + axis]!;
  return [0, 1, 2].map((axis) => {
    const next = (axis + 1) % 3;
    const last = (axis + 2) % 3;
    return Math.sign(edge(0, 1, next) * edge(0, 2, last) - edge(0, 1, last) * edge(0, 2, next));
  });
}

test("a single block has its three visible faces and survives a save", () => {
  const level = createSmallLevel(1, 1);
  level.collisionLayers[0]!.set(0, 0, true);
  const model = createLevelModel(level, "test_map");
  assert.equal(model.meshes[0]!.positions.length / 3, VERTICES_PER_BLOCK_WITH_THREE_FACES);
  assert.deepEqual(readModel(writeModel(model)).meshes, model.meshes);
});

test("a level too large for one mesh is split", () => {
  const level = createSmallLevel(120, 120);
  level.collisionLayers[0]!.bytes.fill(0xff);
  const { meshes } = createLevelModel(level, "test_map");
  assert.equal(meshes.length, 2);
  assert.ok(meshes.every((mesh) => mesh.positions.length / 3 <= MAX_MESH_VERTICES));
});

test("the generated floor and winding match the official model", { skip: !existsSync(STEAM_GAME_FOLDER) }, () => {
  const levelName = "level201";
  const level = readLevel(readFileSync(join(STEAM_GAME_FOLDER, "levels", `${levelName}.bin`)));
  const modelFileName = `${hashToHex(hashAsset(levelName, MODELS_NAMESPACE))}.eso`;
  const official = readModel(readFileSync(join(STEAM_GAME_FOLDER, "models", modelFileName)));
  const generated = createLevelModel(level, levelName);

  assert.deepEqual(generated.transform.translate, official.transform.translate);
  const officialCells = removeExitArea(findTopCells(official), level);
  assert.ok(officialCells.length > 100);
  assert.deepEqual([...findTopCells(generated)].sort(), officialCells);
  for (const { positions, normals } of [...official.meshes, ...generated.meshes]) {
    for (let start = 0; start < positions.length; start += 9) {
      const direction = windingDirection(positions, start);
      const facing = [...normals!.slice(start, start + 3)].reduce((sum, value, axis) => sum + value * direction[axis]!, 0);
      // Official models contain a few triangles without any area, which face nowhere.
      assert.ok(facing <= 0, `Triangle at ${start} faces the wrong way`);
    }
  }
});
