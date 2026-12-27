import assert from "node:assert/strict";
import { test } from "node:test";
import { addButtonAction, getButtonActions } from "../src/editor/buttonActions.ts";
import { joinButtons } from "../src/editor/buttonGroups.ts";
import { copyArea, findPastePlace, pasteClip, turnClip } from "../src/editor/clip.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { placeElement } from "../src/editor/elements.ts";
import { isBlockAt } from "../src/editor/mapCells.ts";
import { createNewMap, fillBlocks, togglePrism } from "../src/editor/mapEditing.ts";
import { removeArea, turnArea } from "../src/editor/markedArea.ts";
import { moveThing } from "../src/editor/moving.ts";
import { getShapeSize, setShapeSize } from "../src/editor/platformShape.ts";
import { addStop } from "../src/editor/platformPath.ts";
import { findTrails, setLeavesTrail } from "../src/editor/platformTrail.ts";
import { KeyDirection } from "../src/level/levelTypes.ts";
import type { Level } from "../src/level/levelTypes.ts";

function createBlockTestLevel(): Level {
  return createNewMap(900, "copying", { width: 12, length: 9, height: 4 });
}

const AREA = { from: { x: 1, y: 1, z: 0 }, to: { x: 4, y: 2, z: 1 } };

test("a copy keeps its shape, parts and inner links, and stands on its own", () => {
  const level = createBlockTestLevel();
  fillBlocks(level, { from: { x: 4, y: 2, z: 1 }, to: { x: 4, y: 2, z: 1 } });
  togglePrism(level, { x: 4, y: 2, z: 2 });
  placeElement(level, "button", { x: 1, y: 1, z: 1 });
  placeElement(level, "button", { x: 2, y: 1, z: 1 });
  joinButtons(level, 0, 1);
  placeElement(level, "platform", { x: 3, y: 1, z: 2 });
  addStop(level.movingPlatforms[0]!, { x: 3, y: 1, z: 4 });
  addButtonAction(level, 0, { kind: "platform", index: 0 });
  placeElement(level, "bumper", { x: 9, y: 7, z: 1 });
  addButtonAction(level, 0, { kind: "bumper", index: 0 });
  const clip = copyArea(level, AREA);
  assert.deepEqual(clip.size, { x: 4, y: 2, z: 2 });
  pasteClip(level, clip, { x: 6, y: 5, z: 1 });
  assert.ok(isBlockAt(level, { x: 9, y: 6, z: 2 }));
  assert.ok(level.prisms.some(({ position }) => position.x === 9 && position.y === 6 && position.z === 3));
  assert.equal(level.buttons.length, 4);
  assert.equal(level.buttons[3]!.parentIndex, 2);
  assert.equal(level.buttons[2]!.siblingCount, 1);
  assert.deepEqual(getButtonActions(level, 2).map(({ targetIndex }) => targetIndex), [1]);
  assert.deepEqual(level.movingPlatforms[1]!.waypoints.map(({ position }) => position), [{ x: 8, y: 5, z: 3 }, { x: 8, y: 5, z: 5 }]);
  assert.deepEqual(level.movingPlatforms[0]!.waypoints[0]!.position, { x: 3, y: 1, z: 2 });
});

test("four turns, or mirroring twice, bring a clip back", () => {
  const level = createBlockTestLevel();
  placeElement(level, "bumper", { x: 2, y: 1, z: 1 });
  placeElement(level, "camera", { x: 3, y: 2, z: 1 });
  level.cameraTriggers[0]!.radiusX = 3;
  placeElement(level, "shadow", { x: 4, y: 1, z: 1 });
  const clip = copyArea(level, AREA);
  const once = turnClip(clip, "clockwise");
  assert.deepEqual(once.size, { x: 2, y: 4, z: 2 });
  assert.equal(once.parts.cameraTriggers[0]!.radiusY, 3);
  // A bumper that pushes south pushes west after a quarter turn clockwise.
  assert.ok(once.parts.bumpers[0]!.west.startDelay >= 0);
  assert.equal(once.parts.otherCubes[0]!.keyEvents[0]!.direction, KeyDirection.North);
  const sortBlocks = ({ blocks }: typeof clip) => blocks.map(({ x, y, z }) => `${x},${y},${z}`).sort();
  const around = ["clockwise", "clockwise", "clockwise", "clockwise"] as const;
  for (const turned of [around.reduce(turnClip, clip), turnClip(turnClip(clip, "mirrored"), "mirrored")]) {
    assert.deepEqual(sortBlocks(turned), sortBlocks(clip));
    assert.deepEqual(turned.parts, clip.parts);
  }
});

test("a large platform with a trail turns as one, and stays one", () => {
  const session = new EditorSession("test", createBlockTestLevel(), true);
  session.edit((level) => {
    placeElement(level, "platform", { x: 1, y: 1, z: 2 });
    addStop(level.movingPlatforms[0]!, { x: 5, y: 1, z: 2 });
    setShapeSize(level, 0, { x: 1, y: 2, z: 1 });
    setLeavesTrail(level, 0, true);
  });
  const count = session.level.movingPlatforms.length;
  session.edit((level) => turnArea(level, AREA, "clockwise"));
  assert.equal(session.level.movingPlatforms.length, count);
  assert.deepEqual(getShapeSize(session.level, 0), { x: 2, y: 1, z: 1 });
  assert.equal(findTrails(session.level).length, 2);
  const { waypoints } = session.level.movingPlatforms[0]!;
  assert.equal(waypoints[1]!.position.y - waypoints[0]!.position.y, 4);
  assert.equal(waypoints[1]!.position.x, waypoints[0]!.position.x);
});

test("a copied platform follows its own first piece", () => {
  const session = new EditorSession("test", createBlockTestLevel(), true);
  session.edit((level) => {
    placeElement(level, "platform", { x: 1, y: 1, z: 2 });
    setShapeSize(level, 0, { x: 2, y: 1, z: 1 });
  });
  const clip = copyArea(session.level, AREA);
  session.edit((level) => pasteClip(level, clip, { x: 6, y: 5, z: 1 }));
  assert.equal(session.level.movingPlatforms.length, 4);
  assert.notEqual(session.level.movingPlatforms[2]!.clones, session.level.movingPlatforms[0]!.clones);
  session.edit((level) => addStop(level.movingPlatforms[0]!, { x: 1, y: 5, z: 2 }));
  assert.equal(session.level.movingPlatforms[3]!.waypoints.length, 1);
});

test("a pasted clip stays on the level, and one that is too large is refused", () => {
  const level = createBlockTestLevel();
  const clip = copyArea(level, AREA);
  assert.deepEqual(findPastePlace(level, clip, { x: 0, y: 0, z: 1 }), { x: 0, y: 0, z: 1 });
  assert.deepEqual(findPastePlace(level, clip, { x: 11, y: 8, z: 1 }), { x: 8, y: 7, z: 1 });
  assert.equal(findPastePlace(level, { ...clip, size: { x: 13, y: 1, z: 1 } }, { x: 0, y: 0, z: 1 }), null);
  assert.throws(() => turnArea(level, { from: { x: 0, y: 0, z: 0 }, to: { x: 11, y: 1, z: 0 } }, "clockwise"), RangeError);
});

test("removing marked blocks takes the parts on them along, and moving takes every layer", () => {
  const level = createBlockTestLevel();
  fillBlocks(level, { from: { x: 2, y: 2, z: 1 }, to: { x: 2, y: 2, z: 1 } });
  placeElement(level, "button", { x: 1, y: 1, z: 1 });
  placeElement(level, "button", { x: 8, y: 7, z: 1 });
  moveThing(level, { kind: "area", area: { from: { x: 1, y: 1, z: 0 }, to: { x: 2, y: 2, z: 1 } } }, { x: 4, y: 0, z: 0 });
  assert.ok(isBlockAt(level, { x: 6, y: 2, z: 1 }));
  assert.ok(!isBlockAt(level, { x: 2, y: 2, z: 1 }));
  removeArea(level, { from: { x: 5, y: 1, z: 0 }, to: { x: 6, y: 2, z: 1 } });
  assert.equal(level.buttons.length, 1);
  assert.ok(!isBlockAt(level, { x: 6, y: 2, z: 1 }));
});
