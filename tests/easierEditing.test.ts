import assert from "node:assert/strict";
import { test } from "node:test";
import { createAxisStep, findAxisStep, grabAxis, listAxes } from "../src/editor/axisDrag.ts";
import { addButtonAction, findButtonLinks } from "../src/editor/buttonActions.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import { placeElement } from "../src/editor/elements.ts";
import { summarizeElement } from "../src/editor/elementSummary.ts";
import { getStartView, getZoneView } from "../src/editor/gameCamera.ts";
import { toSeconds, toTicks } from "../src/editor/gameTiming.ts";
import { checkMap } from "../src/editor/mapCheck.ts";
import { createNewMap, fillBlocks } from "../src/editor/mapEditing.ts";
import { MapSupport } from "../src/editor/mapSupport.ts";
import type { Movable } from "../src/editor/moving.ts";
import { addStop, removeLastStop } from "../src/editor/platformPath.ts";
import { addRoll, drawPathTo, readMoves, removeLastRoll, tracePath } from "../src/editor/shadowMoves.ts";
import { KeyDirection } from "../src/level/levelTypes.ts";
import type { Level } from "../src/level/levelTypes.ts";

const SIZE = { width: 14, length: 8, height: 4 };
const LONGEST_TICKS = 4000;

function createMap(): Level {
  return createNewMap(9002, "test", SIZE);
}

function countBlocks(level: Level): number {
  let count = 0;
  for (const layer of level.collisionLayers) {
    for (let y = 0; y < SIZE.length; y++) {
      for (let x = 0; x < SIZE.width; x++) {
        count += Number(layer.get(x, y));
      }
    }
  }
  return count;
}

function createShadow(level: Level): MapSupport {
  placeElement(level, "shadow", { x: 3, y: 3, z: 1 });
  return new MapSupport(level);
}

test("an arrow moves things along its own axis and keeps them in the level", () => {
  const platform: Movable = { kind: "element", element: { kind: "platform", index: 0 } };
  const cell = { x: 4, y: 3, z: 1 };
  const area = { from: cell, to: cell };
  const lookFrom = (x: number, z: number) => ({ origin: { x, y: 30, z }, direction: { x: 0, y: -1, z: 0 } });
  const alongX = grabAxis(SIZE, platform, area, "x", lookFrom(5, 1.5))!;
  assert.deepEqual(findAxisStep(alongX, lookFrom(7.2, 9)), { x: 2, y: 0, z: 0 });
  assert.deepEqual(findAxisStep(alongX, lookFrom(90, 1.5)), { x: SIZE.width - 1 - cell.x, y: 0, z: 0 });
  const up = grabAxis(SIZE, platform, area, "z", lookFrom(4.5, 2))!;
  assert.deepEqual(findAxisStep(up, lookFrom(4.5, 4)), { x: 0, y: 0, z: 2 });
  assert.equal(grabAxis(SIZE, platform, area, "y", lookFrom(4.5, 2)), null);
  assert.deepEqual(createAxisStep(SIZE, platform, area, "z", -5), { x: 0, y: 0, z: -1 });
  assert.deepEqual(listAxes({ kind: "spawn" }), ["x", "y"]);
});

test("changes made in one stroke are undone together", () => {
  const session = new EditorSession("custom_test", createMap(), true);
  const stroke = {};
  session.edit((level) => (level.zoom = 3), stroke);
  session.edit((level) => (level.zoom = 4), stroke);
  session.edit((level) => (level.zoom = 5));
  session.undo();
  assert.equal(session.level.zoom, 4);
  session.undo();
  assert.equal(session.level.zoom, 2);
  assert.equal(session.canUndo, false);
});

test("a shadow cube's path can be drawn, and going back shortens it", () => {
  const level = createMap();
  const support = createShadow(level);
  const cube = level.otherCubes[0]!;
  const start = cube.cubePosition;
  drawPathTo(support, cube, { ...start, x: start.x + 3 });
  drawPathTo(support, cube, { x: start.x + 3, y: start.y + 2, z: 0 });
  assert.equal(readMoves(cube)!.length, 2);
  assert.equal(tracePath(support, cube).length, 6);
  drawPathTo(support, cube, { x: start.x + 3, y: start.y, z: 0 });
  assert.equal(tracePath(support, cube).length, 4);
  removeLastRoll(support, cube);
  addRoll(support, cube, KeyDirection.East, 2);
  assert.equal(readMoves(cube)!.length, 1);
  assert.equal(tracePath(support, cube).at(-1)!.x, start.x + 4);
});

test("a wall ends the path instead of drawing forever", () => {
  const level = createMap();
  const support = createShadow(level);
  const cube = level.otherCubes[0]!;
  const { x, y } = cube.cubePosition;
  fillBlocks(level, { from: { x: x + 2, y, z: 1 }, to: { x: x + 2, y, z: 3 } });
  drawPathTo(support, cube, { x: x + 5, y, z: 1 });
  assert.equal(tracePath(support, cube).at(-1)!.x, x + 1);
});

test("a platform shows which button starts it", () => {
  const level = createMap();
  placeElement(level, "platform", { x: 4, y: 4, z: 1 });
  placeElement(level, "button", { x: 2, y: 2, z: 1 });
  addButtonAction(level, 0, { kind: "platform", index: 0 });
  assert.deepEqual(findButtonLinks(level, { kind: "platform", index: 0 }), [{ buttonIndex: 0, actionIndex: 0 }]);
  const targets = describeElement(level, { kind: "platform", index: 0 }).groups.map((group) => group.target);
  assert.ok(targets.some((target) => target?.kind === "button" && target.index === 0));
  assert.equal(summarizeElement(level, { kind: "button", index: 0 }), "controls platform 1");
  const platform = level.movingPlatforms[0]!;
  addStop(platform, { x: 6, y: 4, z: 1 });
  assert.equal(summarizeElement(level, { kind: "platform", index: 0 }), "2 stops, started by button 1");
  removeLastStop(platform);
  assert.equal(platform.waypoints.length, 1);
});

test("every time keeps its value when shown in seconds", () => {
  for (let ticks = 0; ticks <= LONGEST_TICKS; ticks++) {
    assert.equal(toTicks(toSeconds(ticks)), ticks);
  }
});

test("a new level can start empty and is still playable", () => {
  const empty = createNewMap(9002, "test", SIZE, "empty");
  assert.equal(countBlocks(empty), 10);
  assert.equal(countBlocks(createMap()), SIZE.width * SIZE.length);
  assert.deepEqual(checkMap(empty).filter((problem) => problem.isBlocking), []);
});

test("the preview follows the zoom and lens", () => {
  const level = createMap();
  placeElement(level, "camera", { x: 4, y: 4, z: 1 });
  const zone = level.cameraTriggers[0]!;
  zone.zoom = 3;
  assert.ok(getZoneView(level, zone).blocksInView > getStartView(level).blocksInView);
  const advanced = { reset: false, startDelay: 0, duration: 0, value: 60, singleUse: false, valueIsAngle: true };
  const wide = getZoneView(level, { ...zone, zoom: -1, advanced });
  assert.ok(wide.lens > getStartView(level).lens);
  assert.deepEqual(getZoneView(level, { ...zone, zoom: -1, advanced: { ...advanced, reset: true } }), getStartView(level));
});

test("the preview matches the views measured in the game", () => {
  const level = createMap();
  level.zoom = 2;
  placeElement(level, "camera", { x: 4, y: 4, z: 1 });
  const zone = level.cameraTriggers[0]!;
  const measured = [
    { value: 10, valueIsAngle: true, blocksInView: 12.6, lens: 10 },
    { value: 25, valueIsAngle: true, blocksInView: 12.6, lens: 23.2 },
    { value: 60, valueIsAngle: true, blocksInView: 12.6, lens: 38 },
    { value: 90, valueIsAngle: true, blocksInView: 12.6, lens: 50.7 },
    { value: 45, valueIsAngle: false, blocksInView: 18.4, lens: 31.7 },
    { value: 20, valueIsAngle: false, blocksInView: 11.5, lens: 20 },
  ];
  for (const { value, valueIsAngle, blocksInView, lens } of measured) {
    const advanced = { reset: false, startDelay: 0, duration: 15, value, singleUse: false, valueIsAngle };
    const view = getZoneView(level, { ...zone, zoom: -1, advanced });
    assert.ok(Math.abs(view.lens - lens) < 0.15, `lens ${value}`);
    assert.ok(Math.abs(view.blocksInView - blocksInView) < 0.15, `size ${value}`);
  }
});

test("a lens change without a duration is reported", () => {
  const level = createMap();
  placeElement(level, "camera", { x: 4, y: 4, z: 1 });
  const zone = level.cameraTriggers[0]!;
  zone.zoom = -1;
  zone.advanced = { reset: false, startDelay: 0, duration: 0, value: 60, singleUse: false, valueIsAngle: true };
  assert.ok(checkMap(level).some(({ message }) => message.startsWith("Camera zone 1 changes the lens in 0 s")));
  zone.advanced.duration = 12;
  assert.ok(!checkMap(level).some(({ message }) => message.startsWith("Camera zone")));
});
