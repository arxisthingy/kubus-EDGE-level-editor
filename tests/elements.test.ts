import assert from "node:assert/strict";
import { test } from "node:test";
import { addButtonAction, getButtonActions, setActionPayload } from "../src/editor/buttonActions.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import { pickElement, pickStandingCell } from "../src/editor/elementPicking.ts";
import { ELEMENT_KINDS, getElementCount, getElementPosition, moveElement, placeElement, removeElement } from "../src/editor/elements.ts";
import { checkMap, findLanding } from "../src/editor/mapCheck.ts";
import { createNewMap, eraseBlocks, placeSpawn, resizeMap, togglePrism } from "../src/editor/mapEditing.ts";
import { addStop, moveStop, removeStop, returnsToStart, setRepeats } from "../src/editor/platformPath.ts";
import { readLevel } from "../src/level/levelReader.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { createSampleLevel } from "./sampleLevel.ts";

const SIZE = { width: 12, length: 8, height: 4 };
const DOWN = { x: 0, y: 0, z: -1 };

function createMap(): Level {
  const level = createNewMap(9001, "test", SIZE);
  eraseBlocks(level, { from: { x: 4, y: 0, z: 0 }, to: { x: 7, y: 7, z: 0 } });
  return level;
}

function getStops(level: Level, index = 0): number[] {
  return level.movingPlatforms[index]!.waypoints.map((stop) => stop.position.x);
}

function lookDownAt(x: number, y: number) {
  return { origin: { x: x + 0.5, y: y + 0.5, z: 20 }, direction: DOWN };
}

test("every kind that can be placed survives saving and can be moved and removed", () => {
  for (const kind of ELEMENT_KINDS) {
    const level = createMap();
    const ref = placeElement(level, kind, { x: 2, y: 2, z: 1 });
    assert.deepEqual(readLevel(writeLevel(level)), level, kind);
    moveElement(level, ref, { x: 9, y: 3, z: 2 });
    assert.deepEqual(getElementPosition(level, ref), { x: 9, y: 3, z: 2 }, kind);
    removeElement(level, ref);
    assert.deepEqual(level, createMap(), kind);
  }
});

test("a platform that runs by itself goes back and forth once it has two stops", () => {
  const level = createMap();
  placeElement(level, "platform", { x: 4, y: 3, z: 1 });
  const platform = level.movingPlatforms[0]!;
  addStop(platform, { x: 7, y: 3, z: 1 });
  assert.deepEqual(getStops(level), [4, 7, 4]);
  assert.equal(platform.loopStartIndex, 2);
  addStop(platform, { x: 6, y: 3, z: 1 });
  assert.deepEqual(getStops(level), [4, 7, 6, 4]);
  moveStop(platform, 0, { x: 5, y: 3, z: 1 });
  assert.deepEqual(getStops(level), [5, 7, 6, 5]);
  removeStop(platform, 1);
  assert.deepEqual(getStops(level), [5, 6, 5]);
  setRepeats(platform, false);
  assert.deepEqual(getStops(level), [5, 6]);
  setRepeats(platform, true);
  assert.ok(returnsToStart(platform));
  removeStop(platform, 0);
  assert.deepEqual(getStops(level), [6]);
  assert.equal(platform.loopStartIndex, 0);
});

test("linking a button makes its target wait for it", () => {
  const level = createMap();
  placeElement(level, "platform", { x: 4, y: 3, z: 1 });
  addStop(level.movingPlatforms[0]!, { x: 7, y: 3, z: 1 });
  placeElement(level, "bumper", { x: 2, y: 2, z: 1 });
  placeElement(level, "button", { x: 1, y: 1, z: 1 });
  addButtonAction(level, 0, { kind: "platform", index: 0 });
  addButtonAction(level, 0, { kind: "platform", index: 0 });
  addButtonAction(level, 0, { kind: "bumper", index: 0 });
  assert.equal(level.blockEvents.length, 2);
  assert.equal(level.movingPlatforms[0]!.autoStart, 0);
  assert.deepEqual(getStops(level), [4, 7]);
  assert.equal(level.bumpers[0]!.enabled, false);
  setActionPayload(level, 0, 1, 0);
  assert.deepEqual(getButtonActions(level, 0).map((action) => action.payload), [0, 0]);
  assert.deepEqual(checkMap(level), []);
});

test("links follow their targets when something before them is removed", () => {
  const level = createMap();
  [4, 5, 6].forEach((x) => placeElement(level, "platform", { x, y: 3, z: 1 }));
  [1, 2, 3].forEach((x) => placeElement(level, "button", { x, y: 1, z: 1 }));
  placeElement(level, "button", { x: 5, y: 3, z: 1 });
  placeElement(level, "button", { x: 6, y: 3, z: 1 });
  assert.deepEqual(level.buttons[4]!.placement, { kind: "onPlatform", platformIndex: 2 });
  addButtonAction(level, 0, { kind: "platform", index: 1 });
  addButtonAction(level, 0, { kind: "button", index: 2 });
  addButtonAction(level, 1, { kind: "platform", index: 2 });
  addButtonAction(level, 2, { kind: "button", index: 0 });

  removeElement(level, { kind: "platform", index: 1 });
  assert.equal(level.buttons.length, 4);
  assert.deepEqual(level.buttons[3]!.placement, { kind: "onPlatform", platformIndex: 1 });
  assert.deepEqual(getButtonActions(level, 0).map((action) => [action.type, action.targetIndex]), [[3, 2]]);
  assert.deepEqual(getButtonActions(level, 1).map((action) => action.targetIndex), [1]);

  removeElement(level, { kind: "button", index: 0 });
  assert.deepEqual(getButtonActions(level, 1), []);
  assert.deepEqual(level.blockEvents.length, 1);
  assert.deepEqual(readLevel(writeLevel(level)), level);
});

test("removing the main button of a group frees the others", () => {
  const level = createSampleLevel();
  removeElement(level, { kind: "button", index: 0 });
  assert.equal(level.buttons[0]!.parentIndex, -1);
  assert.equal(level.blockEvents.length, 0);
  assert.deepEqual(level.buttons[0]!.placement, { kind: "onPlatform", platformIndex: 0 });
});

test("resizing drops what falls outside, with its links", () => {
  const level = createMap();
  placeElement(level, "platform", { x: 7, y: 3, z: 1 });
  placeElement(level, "button", { x: 7, y: 3, z: 1 });
  placeElement(level, "button", { x: 1, y: 1, z: 1 });
  addButtonAction(level, 1, { kind: "platform", index: 0 });
  resizeMap(level, { width: 6, length: 8, height: 4 });
  assert.equal(level.movingPlatforms.length, 0);
  assert.equal(level.buttons.length, 1);
  assert.equal(level.blockEvents.length, 0);
});

test("elements can be hit, unless a block hides them", () => {
  const level = createMap();
  placeElement(level, "platform", { x: 5, y: 3, z: 1 });
  placeElement(level, "checkpoint", { x: 1, y: 2, z: 1 });
  placeElement(level, "button", { x: 1, y: 2, z: 1 });
  assert.deepEqual(pickElement(level, lookDownAt(5, 3)), { kind: "platform", index: 0 });
  assert.deepEqual(pickElement(level, lookDownAt(1, 2)), { kind: "button", index: 0 });
  assert.deepEqual(pickElement(level, lookDownAt(2, 3)), { kind: "checkpoint", index: 0 });
  assert.equal(pickElement(level, lookDownAt(9, 5)), null);
  assert.deepEqual(pickStandingCell(level, lookDownAt(5, 3)), { x: 5, y: 3, z: 1 });
  assert.equal(pickStandingCell(level, lookDownAt(5, 4)), null);
  level.collisionLayers[2]!.set(1, 2, true);
  assert.equal(pickElement(level, lookDownAt(1, 2)), null);
});

test("platforms count as ground for the start and prisms", () => {
  const level = createMap();
  placeSpawn(level, { x: 5, y: 3, z: 1 });
  togglePrism(level, { x: 7, y: 3, z: 1 });
  assert.equal(findLanding(level), null);
  placeElement(level, "platform", { x: 5, y: 3, z: 1 });
  addStop(level.movingPlatforms[0]!, { x: 7, y: 3, z: 1 });
  assert.deepEqual(findLanding(level), { x: 5, y: 3, z: 1 });
  assert.deepEqual(checkMap(level), []);
});

test("the check names parts that would do nothing", () => {
  const level = createMap();
  [0, 1, 2, 3, 4].forEach((y) => placeElement(level, "button", { x: 2, y, z: 1 }));
  placeElement(level, "bumper", { x: 1, y: 1, z: 0 });
  level.bumpers[0]!.enabled = false;
  const messages = checkMap(level).map((problem) => problem.message);
  assert.deepEqual(messages, [
    "Buttons 1, 2, 3 and 2 more do nothing yet.",
    "Bumper 1 waits for a button, but no button is linked to it.",
    "Bumper 1 is inside a block.",
  ]);
});

test("the check names parts outside the level, but not platforms", () => {
  const level = createMap();
  placeElement(level, "resizer", { x: 2, y: 2, z: 1 });
  placeElement(level, "platform", { x: 5, y: 2, z: 1 });
  moveElement(level, { kind: "resizer", index: 0 }, { x: 2, y: SIZE.length, z: 1 });
  moveElement(level, { kind: "platform", index: 0 }, { x: SIZE.width, y: 2, z: 1 });
  assert.deepEqual(
    checkMap(level).map((problem) => problem.message),
    ["Resizer 1 is outside the level."],
  );
});

test("setting every described field to its own value changes nothing", () => {
  const level = createSampleLevel();
  addButtonAction(level, 0, { kind: "button", index: 1 });
  const original = writeLevel(level);
  for (const kind of ELEMENT_KINDS) {
    for (let index = 0; index < getElementCount(level, kind); index++) {
      for (const field of describeElement(level, { kind, index }).groups.flatMap((group) => group.rows.flat())) {
        if (field.type === "number" && field.isMixed) {
          continue;
        }
        field.apply(level, field.value);
        assert.deepEqual(writeLevel(level), original, `${kind} ${field.label}`);
      }
    }
  }
});
