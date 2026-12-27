import assert from "node:assert/strict";
import { test } from "node:test";
import { planGrowth } from "../src/editor/blockGrowth.ts";
import { listBlocks, turnIntoBlocks } from "../src/editor/blockPlatform.ts";
import { countMostThere, createBuildPlan, listBuildSteps, makeBuild } from "../src/editor/buildPlan.ts";
import type { BuildOrder } from "../src/editor/buildPlan.ts";
import { addButtonAction, getButtonActions } from "../src/editor/buttonActions.ts";
import { copyPart, pasteClip } from "../src/editor/clip.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import { summarizeElement } from "../src/editor/elementSummary.ts";
import { placeElement } from "../src/editor/elements.ts";
import { createNewMap } from "../src/editor/mapEditing.ts";
import { turnArea } from "../src/editor/markedArea.ts";
import { moveThing } from "../src/editor/moving.ts";
import { removePart } from "../src/editor/platformShape.ts";
import { findTrail, listParts } from "../src/editor/platformTrail.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";
import { MapSimulation } from "../src/simulation/mapSimulation.ts";

const LONGEST_TICKS = 1500;
const PACE = 6;
const START = { x: 5, y: 3, z: 0 };
const WHOLE_MAP = { from: { x: 0, y: 0, z: 0 }, to: { x: 13, y: 11, z: 5 } };

/** A floor with a hole and a wall at its side, which no single row could fill. */
function createShape(): Vector[] {
  const cells: Vector[] = [];
  for (let x = 2; x <= 8; x++) {
    for (let y = 3; y <= 6; y++) {
      if (x !== 4 || y !== 5) {
        cells.push({ x, y, z: 0 });
      }
    }
    cells.push({ x, y: 6, z: 1 }, { x, y: 6, z: 2 });
  }
  return cells;
}

function createSession(cells: readonly Vector[]): EditorSession {
  const level = createNewMap(9004, "test", { width: 14, length: 12, height: 6 }, "empty");
  listBlocks(level, WHOLE_MAP).forEach(({ x, y, z }) => level.collisionLayers[z]!.set(x, y, false));
  cells.forEach(({ x, y, z }) => level.collisionLayers[z]!.set(x, y, true));
  return new EditorSession("custom_test", level, true);
}

function build(session: EditorSession, cells: readonly Vector[], order: BuildOrder, thereCount: number): void {
  const plan = createBuildPlan(cells, START, order)!;
  session.edit((level) => makeBuild(level, plan, thereCount, PACE));
}

function sortCells(cells: readonly Vector[]): string[] {
  return cells.map(({ x, y, z }) => `${x},${y},${z}`).sort();
}

function listFilled(level: Level, simulation: MapSimulation): string[] {
  const platforms = level.movingPlatforms.map((_, index) => simulation.platforms[index]!.position);
  return [...new Set(sortCells([...platforms.map((cell) => ({ ...cell, z: cell.z - 1 })), ...listBlocks(level, WHOLE_MAP)]))];
}

function run(level: Level, ticks: number, isStarted: boolean): MapSimulation {
  const simulation = new MapSimulation(level);
  if (isStarted) {
    simulation.startPart({ kind: "platform", index: 0 });
  }
  for (let tick = 0; tick < ticks; tick++) {
    simulation.tick();
  }
  return simulation;
}

test("any connected shape builds itself from one block, in every order and with blocks already there", () => {
  const cells = createShape();
  for (const order of ["spread", "line"] as const) {
    for (const thereCount of [1, 2, 9, countMostThere(createBuildPlan(cells, START, order)!)]) {
      const session = createSession(cells);
      build(session, cells, order, thereCount);
      const { level } = session;
      assert.equal(listParts(level, "platform").length, 1, `${order} ${thereCount}`);
      assert.equal(listFilled(level, new MapSimulation(level)).length, thereCount);
      assert.deepEqual(listFilled(level, run(level, LONGEST_TICKS, false)), sortCells(cells));
      const labels = describeElement(level, { kind: "platform", index: 0 }).groups[0]!.rows.flat().map(({ label }) => label);
      assert.ok(labels.includes("Time for each block"));
    }
  }
});

test("a block arrives next to one that is there already", () => {
  const cells = createShape();
  for (const order of ["spread", "line"] as const) {
    const { cells: steps, parents } = planGrowth(cells, START, order)!;
    assert.equal(steps.length, cells.length);
    parents.slice(1).forEach((parent, index) => {
      const [from, to] = [steps[parent]!, steps[index + 1]!];
      assert.ok(parent <= index);
      assert.equal(Math.abs(from.x - to.x) + Math.abs(from.y - to.y) + Math.abs(from.z - to.z), 1);
    });
  }
  assert.equal(planGrowth([...cells, { x: 12, y: 1, z: 0 }], START, "spread"), null);
});

test("the view shows each way once, up to every block that arrives", () => {
  const cells = createShape();
  const plan = createBuildPlan(cells, START, "spread")!;
  const { start, arriving, ways } = listBuildSteps(plan, 5);
  assert.deepEqual(start, [START]);
  assert.equal(arriving.length, cells.length - 5);
  const steps = ways.reduce((total, way) => total + way.length - 1, 0);
  assert.ok(steps < cells.length && steps >= arriving.length);
});

test("a shape that builds itself is moved, linked, copied, turned and removed as one part", () => {
  const cells = createShape();
  const session = createSession(cells);
  build(session, cells, "spread", 1);
  const count = session.level.movingPlatforms.length;
  const part = { kind: "platform", index: 0 } as const;
  session.edit((level) => {
    placeElement(level, "button", { x: 12, y: 1, z: 1 });
    addButtonAction(level, 0, part);
  });
  assert.equal(getButtonActions(session.level, 0).length, count);
  assert.match(summarizeElement(session.level, part), /blocks build themselves, started by button 1/);
  assert.equal(listFilled(session.level, run(session.level, LONGEST_TICKS, false)).length, 1);
  session.edit((level) => moveThing(level, { kind: "element", element: part }, { x: 1, y: 2, z: 1 }));
  const moved = sortCells(cells.map(({ x, y, z }) => ({ x: x + 1, y: y + 2, z: z + 1 })));
  assert.deepEqual(listFilled(session.level, run(session.level, LONGEST_TICKS, true)), moved);
  const clip = copyPart(session.level, part);
  session.edit((level) => pasteClip(level, clip, { x: 6, y: 1, z: 3 }));
  assert.equal(listParts(session.level, "platform").length, 2);
  session.edit((level) => turnArea(level, { from: { x: 6, y: 5, z: 1 }, to: { x: 6, y: 5, z: 1 } }, "clockwise"));
  assert.equal(findTrail(session.level, 0)!.followers.length, count - 1);
  session.edit((level) => removePart(level, part));
  assert.equal(session.level.movingPlatforms.length, count);
});

test("a shape that builds itself can be blocks again", () => {
  const cells = createShape();
  const session = createSession(cells);
  build(session, cells, "line", 1);
  session.edit((level) => turnIntoBlocks(level, 0));
  assert.equal(session.level.movingPlatforms.length, 0);
  assert.deepEqual(sortCells(listBlocks(session.level, WHOLE_MAP)), sortCells(cells));
});

test("the pace and the first wait change for all blocks together", () => {
  const cells = createShape();
  const session = createSession(cells);
  build(session, cells, "spread", 4);
  const [, pace, delay] = describeElement(session.level, { kind: "platform", index: 0 }).groups[0]!.rows.slice(1).flat();
  session.edit((level) => pace!.apply(level, 3));
  session.edit((level) => delay!.apply(level, 60));
  assert.equal(listParts(session.level, "platform").length, 1);
  assert.equal(listFilled(session.level, run(session.level, 60, false)).length, 4);
  assert.deepEqual(listFilled(session.level, run(session.level, 100, false)), sortCells(cells));
});
