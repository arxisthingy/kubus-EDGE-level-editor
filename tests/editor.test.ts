import assert from "node:assert/strict";
import { test } from "node:test";
import { EditorSession } from "../src/editor/editorSession.ts";
import { checkMap, findLanding } from "../src/editor/mapCheck.ts";
import { findSurface, isBlockAt } from "../src/editor/mapCells.ts";
import { createNewMap, eraseBlocks, fillBlocks, placeExit, placeSpawn, resizeMap, togglePrism } from "../src/editor/mapEditing.ts";
import { createMapName } from "../src/editor/mapNaming.ts";
import { pickCell, pickOnLayer } from "../src/editor/mapPicking.ts";
import { createSampleLevel } from "./sampleLevel.ts";

const SIZE = { width: 8, length: 6, height: 3 };

test("a new level is playable as it is", () => {
  const level = createNewMap(9001, "test", SIZE);
  assert.deepEqual(checkMap(level), []);
  assert.deepEqual(findLanding(level), { x: 1, y: 3, z: 1 });
});

test("filling and erasing work from any corner and stay inside the level", () => {
  const level = createNewMap(9001, "test", SIZE);
  fillBlocks(level, { from: { x: 20, y: 2, z: 1 }, to: { x: 6, y: 0, z: 1 } });
  assert.ok(isBlockAt(level, { x: 7, y: 0, z: 1 }));
  assert.ok(!isBlockAt(level, { x: 5, y: 0, z: 1 }));
  assert.deepEqual(findSurface(level, { x: 6, y: 1, z: 0 }), { x: 6, y: 1, z: 2 });
  eraseBlocks(level, { from: { x: 6, y: 0, z: 1 }, to: { x: 7, y: 2, z: 1 } });
  assert.ok(!isBlockAt(level, { x: 7, y: 0, z: 1 }));
});

test("prisms are toggled, and go when covered or when their block goes", () => {
  const level = createNewMap(9001, "test", SIZE);
  const first = { x: 3, y: 1, z: 1 };
  const second = { x: 4, y: 1, z: 1 };
  togglePrism(level, first);
  togglePrism(level, second);
  togglePrism(level, first);
  assert.deepEqual(level.prisms.map((prism) => prism.position), [second]);
  fillBlocks(level, { from: second, to: second });
  assert.equal(level.prisms.length, 0);
  togglePrism(level, first);
  eraseBlocks(level, { from: { ...first, z: 0 }, to: { ...first, z: 0 } });
  assert.equal(level.prisms.length, 0);
});

test("resizing keeps what fits and refuses bad sizes", () => {
  const session = new EditorSession("test", createNewMap(9001, "test", SIZE), false);
  session.edit((level) => resizeMap(level, { width: 5, length: 4, height: 5 }));
  assert.deepEqual(session.level.exitPoint, { x: 4, y: 3, z: 1 });
  assert.ok(isBlockAt(session.level, { x: 4, y: 3, z: 0 }));
  const bytes = session.bytes;
  assert.throws(() => session.edit((level) => resizeMap(level, { width: 3, length: 4, height: 1 })), RangeError);
  assert.throws(() => session.edit((level) => resizeMap(level, { width: NaN, length: 4, height: 1 })), RangeError);
  assert.equal(session.bytes, bytes);
});

test("the check reports a missing landing, a bad exit and floating prisms", () => {
  const level = createNewMap(9001, " ", SIZE);
  placeSpawn(level, { x: 0, y: 0, z: 1 });
  placeExit(level, { x: 5, y: 5, z: 1 });
  togglePrism(level, { x: 3, y: 1, z: 2 });
  level.collisionLayers[0]!.set(0, 0, false);
  const messages = checkMap(level).map(({ isBlocking, message }) => `${isBlocking} ${message}`);
  assert.equal(messages.length, 4);
  assert.match(messages[0]!, /^true .*title/);
  assert.match(messages[1]!, /^true .*land/);
  assert.match(messages[2]!, /^false .*3x3/);
  assert.match(messages[3]!, /^false 1 prism/);
  placeExit(level, { x: 5, y: 3, z: 0 });
  assert.match(checkMap(level)[2]!.message, /inside a block/);
});

test("undo, redo and unsaved changes follow the level", () => {
  const session = new EditorSession("test", createSampleLevel(), true);
  const original = session.bytes;
  let notifications = 0;
  session.onChange(() => notifications++);
  session.edit(() => {});
  assert.equal(notifications, 0);
  session.edit((level) => {
    level.title = "changed";
  });
  assert.ok(session.hasUnsavedChanges && session.canUndo);
  session.undo();
  assert.deepEqual(session.level, createSampleLevel());
  assert.equal(session.bytes, original);
  assert.ok(!session.hasUnsavedChanges);
  session.redo();
  assert.equal(session.level.title, "changed");
  session.markSaved(session.bytes);
  assert.ok(!session.hasUnsavedChanges);
});

test("picking finds the hit block and the free cell in front of it", () => {
  const level = createNewMap(9001, "test", SIZE);
  fillBlocks(level, { from: { x: 4, y: 3, z: 1 }, to: { x: 4, y: 3, z: 1 } });
  const down = { x: 0, y: 0, z: -1 };
  assert.deepEqual(pickCell(level, { origin: { x: 4.5, y: 3.5, z: 9 }, direction: down }), {
    block: { x: 4, y: 3, z: 1 },
    free: { x: 4, y: 3, z: 2 },
  });
  assert.deepEqual(pickCell(level, { origin: { x: 20, y: 3.5, z: 1.5 }, direction: { x: -1, y: 0, z: 0 } }), {
    block: { x: 4, y: 3, z: 1 },
    free: { x: 5, y: 3, z: 1 },
  });
  assert.equal(pickCell(level, { origin: { x: 9.5, y: 3.5, z: 9 }, direction: down }), null);
  assert.equal(pickCell(level, { origin: { x: 20, y: 3.5, z: 0.2 }, direction: { x: -1, y: 0, z: 0 } }), null);
});

test("picking reaches the empty floor of the level and slanted rays agree with small steps", () => {
  const level = createNewMap(9001, "test", SIZE);
  eraseBlocks(level, { from: { x: 2, y: 2, z: 0 }, to: { x: 2, y: 2, z: 0 } });
  fillBlocks(level, { from: { x: 4, y: 3, z: 1 }, to: { x: 5, y: 3, z: 2 } });
  assert.deepEqual(pickCell(level, { origin: { x: 2.5, y: 2.5, z: 9 }, direction: { x: 0, y: 0, z: -1 } }), {
    block: null,
    free: { x: 2, y: 2, z: 0 },
  });

  const direction = { x: -0.531, y: -0.668, z: -0.52 };
  for (let index = 0; index < 400; index++) {
    const origin = { x: 6 + (index % 20) * 0.613, y: 7 + Math.floor(index / 20) * 0.577, z: 8.03 };
    let expected = null;
    for (let distance = 0; distance < 30 && !expected; distance += 0.0005) {
      const point = { x: origin.x + direction.x * distance, y: origin.y + direction.y * distance, z: origin.z + direction.z * distance };
      const cell = { x: Math.floor(point.x), y: Math.floor(point.y), z: Math.floor(point.z) };
      if (point.z >= 0.5 && isBlockAt(level, cell)) {
        expected = cell;
      }
    }
    assert.deepEqual(pickCell(level, { origin, direction })?.block ?? null, expected, `ray ${index}`);
  }
});

test("dragging stays on its layer and inside the level", () => {
  const ray = { origin: { x: 50, y: 2.5, z: 9 }, direction: { x: 0, y: 0, z: -1 } };
  assert.deepEqual(pickOnLayer(SIZE, ray, 1, 1), { x: 7, y: 2, z: 1 });
  assert.equal(pickOnLayer(SIZE, { ...ray, direction: { x: 1, y: 0, z: 0 } }, 1, 1), null);
});

test("level names are safe file names and do not repeat", () => {
  assert.equal(createMapName("Café  Run!", []), "custom_cafe_run");
  assert.equal(createMapName("../..", []), "custom_map");
  assert.equal(createMapName("a", ["custom_A", "custom_a_2"]), "custom_a_3");
});
