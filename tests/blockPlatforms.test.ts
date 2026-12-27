import assert from "node:assert/strict";
import { test } from "node:test";
import { countMostLaid, listBlocks, makePlatform, makeTrail, turnIntoBlocks } from "../src/editor/blockPlatform.ts";
import { findBlockRoute, reverseRoute } from "../src/editor/blockRoute.ts";
import { addButtonAction } from "../src/editor/buttonActions.ts";
import { placeElement } from "../src/editor/elements.ts";
import { findGround, isBlockAt } from "../src/editor/mapCells.ts";
import { createNewMap, growMap } from "../src/editor/mapEditing.ts";
import { pickInLayer } from "../src/editor/mapPicking.ts";
import { listMembers } from "../src/editor/platformGroup.ts";
import { addStop } from "../src/editor/platformPath.ts";
import { getShapeSize } from "../src/editor/platformShape.ts";
import { findTrail, listParts } from "../src/editor/platformTrail.ts";
import { readLevel } from "../src/level/levelReader.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { MapSimulation } from "../src/simulation/mapSimulation.ts";

const SIZE = { width: 14, length: 10, height: 6 };
const LONGEST_TICKS = 2000;

function createMap(cells: readonly Vector[]): Level {
  const level = createNewMap(9002, "test", SIZE);
  cells.forEach(({ x, y, z }) => level.collisionLayers[z]!.set(x, y, true));
  return level;
}

function createBox(from: Vector, to: Vector): Vector[] {
  const cells: Vector[] = [];
  for (let z = from.z; z <= to.z; z++) {
    for (let y = from.y; y <= to.y; y++) {
      for (let x = from.x; x <= to.x; x++) {
        cells.push({ x, y, z });
      }
    }
  }
  return cells;
}

function sortCells(cells: readonly Vector[]): string[] {
  return cells.map(({ x, y, z }) => `${x},${y},${z}`).sort();
}

function listFinalCells(level: Level, simulation: MapSimulation): string[] {
  for (let tick = 0; tick < LONGEST_TICKS; tick++) {
    simulation.tick();
  }
  return sortCells(level.movingPlatforms.map((_, index) => simulation.platforms[index]!.position).map(({ x, y, z }) => ({ x, y, z: z - 1 })));
}

test("a row of blocks becomes a trail that ends up in the same place", () => {
  const rows = [
    createBox({ x: 2, y: 3, z: 2 }, { x: 8, y: 3, z: 2 }),
    createBox({ x: 2, y: 3, z: 2 }, { x: 8, y: 4, z: 4 }),
    createBox({ x: 5, y: 2, z: 1 }, { x: 5, y: 2, z: 5 }),
    [...createBox({ x: 2, y: 3, z: 2 }, { x: 5, y: 3, z: 2 }), ...createBox({ x: 5, y: 4, z: 2 }, { x: 5, y: 7, z: 2 })],
  ];
  for (const cells of rows) {
    const level = createMap(cells);
    const route = findBlockRoute(cells, cells[0]!)!;
    const platform = makeTrail(level, route, 0, 6);
    assert.ok(cells.every((cell) => !isBlockAt(level, cell)));
    assert.ok(findTrail(level, platform.index));
    assert.equal(listParts(level, "platform").length, 1);
    assert.deepEqual(readLevel(writeLevel(level)), level);
    assert.deepEqual(listFinalCells(level, new MapSimulation(level)), sortCells(cells));
  }
});

test("blocks that lie there at the start stay blocks", () => {
  const cells = createBox({ x: 2, y: 3, z: 2 }, { x: 8, y: 3, z: 2 });
  const level = createMap(cells);
  const route = findBlockRoute(cells, { x: 8, y: 3, z: 2 })!;
  assert.deepEqual(route.steps[0], { x: 8, y: 3, z: 2 });
  assert.equal(countMostLaid(route), 5);
  const platform = makeTrail(level, route, 3, 6);
  assert.deepEqual(sortCells(listBlocks(level, { from: cells[0]!, to: cells.at(-1)! })), ["6,3,2", "7,3,2", "8,3,2"]);
  assert.deepEqual(level.movingPlatforms[platform.index]!.waypoints[0]!.position, { x: 5, y: 3, z: 3 });
  assert.throws(() => makeTrail(level, route, 6, 6), RangeError);
  assert.deepEqual(reverseRoute(route).steps[0], { x: 2, y: 3, z: 2 });
});

test("blocks that are not one row have no route", () => {
  const fork = [...createBox({ x: 2, y: 3, z: 2 }, { x: 6, y: 3, z: 2 }), { x: 4, y: 4, z: 2 }];
  const ring = createBox({ x: 2, y: 3, z: 2 }, { x: 4, y: 5, z: 2 }).filter(({ x, y }) => x !== 3 || y !== 4);
  const apart = [{ x: 2, y: 3, z: 2 }, { x: 3, y: 3, z: 2 }, { x: 6, y: 3, z: 2 }, { x: 7, y: 3, z: 2 }];
  for (const cells of [fork, ring, apart, [fork[0]!]]) {
    assert.equal(findBlockRoute(cells, cells[0]!), null);
  }
});

test("any blocks become one platform, and blocks again", () => {
  const cells = [...createBox({ x: 2, y: 3, z: 2 }, { x: 4, y: 3, z: 2 }), { x: 3, y: 4, z: 2 }];
  const level = createMap(cells);
  const platform = makePlatform(level, cells);
  assert.equal(listMembers(level, platform.index).length, cells.length);
  assert.ok(cells.every((cell) => !isBlockAt(level, cell)));
  turnIntoBlocks(level, platform.index);
  assert.equal(level.movingPlatforms.length, 0);
  assert.ok(cells.every((cell) => isBlockAt(level, cell)));
});

test("a trail turned into blocks covers its whole way and can be made again", () => {
  const cells = createBox({ x: 2, y: 3, z: 2 }, { x: 8, y: 4, z: 3 });
  const level = createMap(cells);
  const platform = makeTrail(level, reverseRoute(findBlockRoute(cells, cells[0]!)!), 0, 6);
  const area = turnIntoBlocks(level, platform.index);
  assert.deepEqual(sortCells(listBlocks(level, area)), sortCells(cells));
  assert.equal(findBlockRoute(listBlocks(level, area), area.from)!.steps[0]!.x, 8);
});

test("a preview starts a part that waits for its button", () => {
  const level = createMap([]);
  const platform = placeElement(level, "platform", { x: 3, y: 3, z: 4 });
  addStop(level.movingPlatforms[platform.index]!, { x: 6, y: 3, z: 4 });
  const button = placeElement(level, "button", { x: 1, y: 1, z: 1 });
  addButtonAction(level, button.index, { kind: "platform", index: platform.index });
  for (const part of [platform, button]) {
    const simulation = new MapSimulation(level);
    simulation.tick();
    assert.equal(simulation.isOnItsWay(platform), false);
    simulation.startPart(part);
    simulation.tick();
    assert.ok(simulation.isOnItsWay(part));
    for (let tick = 0; tick < LONGEST_TICKS; tick++) {
      simulation.tick();
    }
    assert.equal(simulation.platforms[platform.index]!.position.x, 6);
    assert.equal(simulation.isOnItsWay(part), false);
  }
});

test("a wide platform with a trail starts together in a preview", () => {
  const cells = createBox({ x: 2, y: 3, z: 2 }, { x: 6, y: 4, z: 2 });
  const level = createMap(cells);
  const platform = makeTrail(level, findBlockRoute(cells, cells[0]!)!, 0, 6);
  for (const { index } of [platform]) {
    listMembers(level, index).flatMap((member) => [member, ...findTrail(level, member)!.followers]).forEach((member) => {
      level.movingPlatforms[member]!.autoStart = 0;
    });
  }
  assert.deepEqual(getShapeSize(level, platform.index), { x: 1, y: 2, z: 1 });
  const simulation = new MapSimulation(level);
  simulation.startPart(platform);
  assert.deepEqual(listFinalCells(level, simulation), sortCells(cells));
});

test("a chosen height is picked in its own layer and can raise the level", () => {
  const level = createMap([{ x: 4, y: 4, z: 1 }]);
  const lookDown = { origin: { x: 4.5, y: 4.5, z: 30 }, direction: { x: 0, y: 0, z: -1 } };
  assert.deepEqual(pickInLayer(level.size, lookDown, 5), { x: 4, y: 4, z: 5 });
  assert.equal(pickInLayer(level.size, { ...lookDown, origin: { x: -2, y: 4, z: 30 } }, 5), null);
  assert.equal(findGround(level, { x: 4, y: 4, z: 5 }), 2);
  growMap(level, 8);
  assert.equal(level.size.height, 9);
  growMap(level, 2);
  assert.equal(level.size.height, 9);
});
