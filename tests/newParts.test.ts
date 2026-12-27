import assert from "node:assert/strict";
import { test } from "node:test";
import { addButtonAction, getButtonActions } from "../src/editor/buttonActions.ts";
import { getPartners, joinButtons, leaveGroup, setGroupOrder } from "../src/editor/buttonGroups.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import { placeElement, removeElement } from "../src/editor/elements.ts";
import { findLanding } from "../src/editor/mapCheck.ts";
import { createNewMap, placeSpawn, togglePrism } from "../src/editor/mapEditing.ts";
import { MapSupport } from "../src/editor/mapSupport.ts";
import { isBlockAt } from "../src/editor/mapCells.ts";
import { findStep, grabThing } from "../src/editor/dragging.ts";
import { moveThing, pickMovable } from "../src/editor/moving.ts";
import { addStop } from "../src/editor/platformPath.ts";
import { addRoll, doesStay, readMoves, setStays, tracePath } from "../src/editor/shadowMoves.ts";
import { readLevel } from "../src/level/levelReader.ts";
import { ADVANCED_CAMERA_ZOOM, KeyDirection } from "../src/level/levelTypes.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { MapSimulation } from "../src/simulation/mapSimulation.ts";

const SIZE = { width: 14, length: 8, height: 4 };

function createMap(): Level {
  return createNewMap(9002, "test", SIZE);
}

function lookDownAt(x: number, y: number) {
  return { origin: { x: x + 0.5, y: y + 0.5, z: 20 }, direction: { x: 0, y: 0, z: -1 } };
}

function runTicks(simulation: MapSimulation, count: number): void {
  for (let tick = 0; tick < count; tick++) {
    simulation.tick();
  }
}

function placeButtons(level: Level, count: number): void {
  for (let x = 1; x <= count; x++) {
    placeElement(level, "button", { x, y: 1, z: 1 });
  }
}

function setField(level: Level, kind: "camera", label: string, value: number): void {
  const fields = describeElement(level, { kind, index: 0 }).groups.flatMap((group) => group.rows.flat());
  fields.find((field) => field.label === label)!.apply(level, value);
}

test("joined buttons follow their main button in the list and keep every link", () => {
  const level = createMap();
  placeButtons(level, 4);
  placeElement(level, "platform", { x: 5, y: 5, z: 2 });
  addButtonAction(level, 0, { kind: "platform", index: 0 });
  addButtonAction(level, 1, { kind: "button", index: 3 });
  assert.equal(joinButtons(level, 3, 0), 2);
  assert.deepEqual(level.buttons.map((button) => button.parentIndex), [-1, -1, -1, 2]);
  assert.equal(level.buttons[2]!.siblingCount, 1);
  assert.deepEqual(getButtonActions(level, 2).map((action) => action.targetIndex), [0]);
  assert.deepEqual(getButtonActions(level, 0).map((action) => action.targetIndex), [2]);
  assert.deepEqual(readLevel(writeLevel(level)), level);
});

test("a group can be ordered, and a button can leave it", () => {
  const level = createMap();
  placeButtons(level, 3);
  joinButtons(level, 0, 1);
  joinButtons(level, 1, 2);
  setGroupOrder(level, 0, true);
  assert.deepEqual(getPartners(level, 0), [1, 2]);
  assert.ok(level.buttons.every((button) => button.sequenceInOrder));
  assert.equal(leaveGroup(level, 1), 2);
  assert.deepEqual(level.buttons.map((button) => button.parentIndex), [-1, 0, -1]);
  assert.equal(level.buttons[0]!.siblingCount, 1);
  removeElement(level, { kind: "button", index: 1 });
  assert.equal(level.buttons[0]!.siblingCount, 0);
});

test("a new shadow cube takes rolls, climbs blocks and is saved", () => {
  const level = createMap();
  level.collisionLayers[1]!.set(5, 2, true);
  placeElement(level, "shadow", { x: 2, y: 2, z: 1 });
  const cube = level.otherCubes[0]!;
  assert.ok(doesStay(cube));
  addRoll(new MapSupport(level), cube, KeyDirection.East, 4);
  addRoll(new MapSupport(level), cube, KeyDirection.South, 1);
  assert.deepEqual(readMoves(cube)!.map((move) => move.hold), [54, 10]);
  assert.deepEqual(tracePath(new MapSupport(level), cube).map(({ x, y, z }) => [x, y, z]), [[2, 2, 1], [3, 2, 1], [4, 2, 1], [5, 2, 2], [6, 2, 1], [6, 3, 1]]);
  setStays(cube, false);
  assert.ok(!doesStay(cube));
  assert.deepEqual(readLevel(writeLevel(level)), level);
});

test("a camera zone can change the lens and go back to a zoom", () => {
  const level = createMap();
  placeElement(level, "camera", { x: 2, y: 2, z: 1 });
  const original = writeLevel(level);
  setField(level, "camera", "Effect", 1);
  assert.equal(level.cameraTriggers[0]!.zoom, ADVANCED_CAMERA_ZOOM);
  assert.equal(level.cameraTriggers[0]!.advanced!.valueIsAngle, true);
  assert.deepEqual(readLevel(writeLevel(level)), level);
  setField(level, "camera", "Effect", 0);
  assert.deepEqual(writeLevel(level), original);
});

test("an area moves with everything on it", () => {
  const level = createMap();
  placeSpawn(level, { x: 2, y: 2, z: 1 });
  togglePrism(level, { x: 3, y: 2, z: 1 });
  placeElement(level, "bumper", { x: 2, y: 3, z: 1 });
  moveThing(level, { kind: "area", area: { from: { x: 2, y: 2, z: 0 }, to: { x: 3, y: 3, z: 0 } } }, { x: 1, y: 0, z: 2 });
  assert.ok(!isBlockAt(level, { x: 2, y: 2, z: 0 }));
  assert.ok(isBlockAt(level, { x: 3, y: 2, z: 2 }));
  assert.deepEqual(findLanding(level), { x: 3, y: 2, z: 3 });
  assert.deepEqual(level.prisms.map((prism) => prism.position), [{ x: 4, y: 2, z: 3 }]);
  assert.deepEqual(level.bumpers[0]!.position, { x: 3, y: 3, z: 3 });
});

test("the pointer picks up what is on top", () => {
  const level = createMap();
  placeSpawn(level, { x: 2, y: 2, z: 1 });
  togglePrism(level, { x: 4, y: 2, z: 1 });
  assert.equal(pickMovable(level, lookDownAt(2, 2))?.kind, "spawn");
  assert.equal(pickMovable(level, lookDownAt(4, 2))?.kind, "prism");
  assert.equal(pickMovable(level, lookDownAt(level.exitPoint.x + 1, level.exitPoint.y))?.kind, "exit");
  assert.equal(pickMovable(level, lookDownAt(6, 2))?.kind, "area");
  assert.equal(pickMovable(level, lookDownAt(30, 2)), null);
});

test("a dragged thing lands on the ground under the pointer, but a marked area keeps its height", () => {
  const level = createMap();
  level.collisionLayers[1]!.set(4, 2, true);
  const block = { kind: "area", area: { from: { x: 4, y: 2, z: 1 }, to: { x: 4, y: 2, z: 1 } } } as const;
  level.collisionLayers[2]!.set(4, 2, true);
  const top = { kind: "area", area: { from: { x: 4, y: 2, z: 2 }, to: { x: 4, y: 2, z: 2 } } } as const;
  const drag = (movable: Parameters<typeof grabThing>[1], isMarked: boolean, toX: number) =>
    findStep(grabThing(level, movable, lookDownAt(4, 2), isMarked)!, lookDownAt(toX, 2));
  assert.deepEqual(drag(top, false, 7), { x: 3, y: 0, z: -1 });
  assert.deepEqual(drag(top, true, 7), { x: 3, y: 0, z: 0 });
  assert.deepEqual(drag(block, true, 4), { x: 0, y: 0, z: 0 });
  placeElement(level, "bumper", { x: 4, y: 2, z: 3 });
  assert.deepEqual(drag({ kind: "element", element: { kind: "bumper", index: 0 } }, false, 6), { x: 2, y: 0, z: -2 });
  assert.deepEqual(drag({ kind: "element", element: { kind: "bumper", index: 0 } }, false, 4), { x: 0, y: 0, z: 0 });
});

test("a platform waits, travels and turns back on time", () => {
  const level = createMap();
  placeElement(level, "platform", { x: 4, y: 3, z: 2 });
  addStop(level.movingPlatforms[0]!, { x: 6, y: 3, z: 2 });
  const { waypoints } = level.movingPlatforms[0]!;
  const simulation = new MapSimulation(level);
  const { position } = simulation.platforms[0]!;
  const wait = waypoints[0]!.pauseTime;
  runTicks(simulation, wait + waypoints[1]!.travelTime / 2);
  assert.equal(position.x, 5);
  runTicks(simulation, waypoints[1]!.travelTime / 2 + wait);
  assert.equal(position.x, 6);
  runTicks(simulation, waypoints[2]!.travelTime + wait);
  assert.equal(position.x, 4);
  runTicks(simulation, waypoints[1]!.travelTime);
  assert.equal(position.x, 6);
  assert.equal(waypoints[0]!.position.x, 4);
});

test("a group only acts once all of its buttons are pressed", () => {
  const level = createMap();
  placeButtons(level, 2);
  placeElement(level, "platform", { x: 5, y: 5, z: 2 });
  addStop(level.movingPlatforms[0]!, { x: 7, y: 5, z: 2 });
  addButtonAction(level, 0, { kind: "platform", index: 0 });
  joinButtons(level, 0, 1);
  setGroupOrder(level, 0, true);
  const simulation = new MapSimulation(level);
  simulation.press({ kind: "button", index: 1 });
  assert.equal(simulation.pressedTicks[1], 0);
  simulation.press({ kind: "button", index: 0 });
  assert.ok(!simulation.platforms[0]!.isMoving);
  simulation.press({ kind: "button", index: 1 });
  runTicks(simulation, 100);
  assert.equal(simulation.platforms[0]!.position.x, 7);
});

function getCubeCell(simulation: MapSimulation): Vector {
  const { x, y, z } = simulation.shadows[0]!.cube.box;
  return { x: Math.round(x), y: Math.round(y), z: Math.round(z) };
}

test("a shadow cube climbs and drops where its drawn path does", () => {
  const level = createMap();
  level.collisionLayers[1]!.set(4, 2, true);
  placeElement(level, "shadow", { x: 2, y: 2, z: 1 });
  const cube = level.otherCubes[0]!;
  const support = new MapSupport(level);
  addRoll(support, cube, KeyDirection.East, 4);
  addRoll(support, cube, KeyDirection.South, 1);
  const simulation = new MapSimulation(level);
  simulation.press({ kind: "shadow", index: 0 });
  runTicks(simulation, 100);
  assert.deepEqual(getCubeCell(simulation), { x: 6, y: 3, z: 1 });
  assert.deepEqual(tracePath(support, cube).at(-1), { x: 6, y: 3, z: 1 });
});

test("a simulated shadow cube ends where its drawn path ends", () => {
  const level = createMap();
  placeElement(level, "shadow", { x: 2, y: 2, z: 1 });
  const cube = level.otherCubes[0]!;
  addRoll(new MapSupport(level), cube, KeyDirection.East, 3);
  addRoll(new MapSupport(level), cube, KeyDirection.South, 2);
  const simulation = new MapSimulation(level);
  runTicks(simulation, 50);
  assert.deepEqual(getCubeCell(simulation), cube.cubePosition);
  simulation.press({ kind: "shadow", index: 0 });
  runTicks(simulation, 80);
  assert.deepEqual(getCubeCell(simulation), tracePath(new MapSupport(level), cube).at(-1));
  assert.ok(simulation.shadows[0]!.isVisible);
});

test("press lengths roll a shadow cube as far as they did in the game", () => {
  for (const [hold, distance] of [[8, 1], [10, 1], [12, 1], [14, 1], [20, 2], [30, 3], [40, 4]] as const) {
    const level = createMap();
    placeElement(level, "shadow", { x: 2, y: 2, z: 1 });
    const cube = level.otherCubes[0]!;
    addRoll(new MapSupport(level), cube, KeyDirection.East, 1);
    cube.keyEvents[1]!.timeOffset = cube.keyEvents[0]!.timeOffset + hold;
    const simulation = new MapSimulation(level);
    simulation.press({ kind: "shadow", index: 0 });
    runTicks(simulation, 80);
    assert.equal(getCubeCell(simulation).x - 2, distance, `hold ${hold}`);
  }
});

test("a bumper pushes, waits and pushes again", () => {
  const level = createMap();
  placeElement(level, "bumper", { x: 2, y: 2, z: 1 });
  level.bumpers[0]!.south = { startDelay: 10, pulseRate: 60 };
  const simulation = new MapSimulation(level);
  const starts: number[] = [];
  let wasPushing = false;
  for (let tick = 1; tick <= 160; tick++) {
    simulation.tick();
    const isPushing = simulation.isSidePushing(0, "south");
    if (isPushing && !wasPushing) {
      starts.push(tick);
    }
    wasPushing = isPushing;
  }
  assert.deepEqual(starts, [11, 77, 143]);
});
