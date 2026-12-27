import assert from "node:assert/strict";
import { test } from "node:test";
import { addButtonAction } from "../src/editor/buttonActions.ts";
import { pasteClip } from "../src/editor/clip.ts";
import { placeElement } from "../src/editor/elements.ts";
import { createNewMap, fillBlocks, togglePrism } from "../src/editor/mapEditing.ts";
import { addStop, setRepeats } from "../src/editor/platformPath.ts";
import { READY_PIECES } from "../src/editor/readyPieces.ts";
import { createEmptyLevel } from "../src/level/createLevel.ts";
import { readLevel } from "../src/level/levelReader.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { PlayRun } from "../src/simulation/playRun.ts";
import { RecordedRun } from "../src/simulation/recordedRun.ts";
import { RoutePlanner } from "../src/simulation/routePlanner.ts";
import { listTimeline } from "../src/simulation/timeline.ts";
import type { TimelineRow } from "../src/simulation/timeline.ts";

const STEP_MILLISECONDS = 100;
const EAST = 1;
const NORTH = 2;

function plan(level: Level): RoutePlanner {
  const planner = new RoutePlanner(level);
  while (!planner.isDone) {
    planner.advance(STEP_MILLISECONDS);
  }
  return planner;
}

function replay(level: Level, keys: readonly (number | null)[]): RecordedRun {
  const recorded = new RecordedRun(level, keys);
  recorded.seek(keys.length);
  return recorded;
}

function createPieceLevel(name: string, spawnPoint: Vector, exitPoint: Vector, floors: readonly [Vector, Vector][]): Level {
  const level = createEmptyLevel({ id: 1, title: "piece", size: { width: 18, length: 9, height: 7 }, spawnPoint, exitPoint });
  floors.forEach(([from, to]) => fillBlocks(level, { from, to }));
  pasteClip(level, READY_PIECES.find((piece) => piece.name === name)!.create(), { x: 4, y: 2, z: 1 });
  return level;
}

const WHOLE_FLOOR: readonly [Vector, Vector][] = [[{ x: 0, y: 0, z: 0 }, { x: 17, y: 8, z: 0 }]];
const START_ONLY: readonly [Vector, Vector][] = [[{ x: 1, y: 2, z: 1 }, { x: 3, y: 4, z: 1 }]];

function listCrossings(): [string, Level][] {
  const start = { x: 2, y: 3, z: 2 };
  const beyond = (x: number, y: number): [Vector, Vector] => [{ x, y: y - 1, z: 1 }, { x: x + 2, y: y + 1, z: 1 }];
  const wall: [Vector, Vector][] = [[{ x: 6, y: 0, z: 1 }, { x: 6, y: 1, z: 4 }], [{ x: 6, y: 7, z: 1 }, { x: 6, y: 8, z: 4 }]];
  return [
    ["Stairs", createPieceLevel("Stairs", { x: 2, y: 3, z: 1 }, { x: 6, y: 3, z: 4 }, WHOLE_FLOOR)],
    ["Lift", createPieceLevel("Lift", { x: 2, y: 2, z: 1 }, { x: 6, y: 3, z: 5 }, WHOLE_FLOOR)],
    ["Moving wall", createPieceLevel("Moving wall", { x: 2, y: 3, z: 1 }, { x: 14, y: 3, z: 1 }, WHOLE_FLOOR)],
    ["Button door", createPieceLevel("Button door", { x: 2, y: 4, z: 1 }, { x: 10, y: 4, z: 1 }, [...WHOLE_FLOOR, ...wall])],
    ["Edge ride", createPieceLevel("Edge ride", start, { x: 15, y: 3, z: 2 }, [...START_ONLY, beyond(14, 3)])],
    ["Falling bridge", createPieceLevel("Falling bridge", { x: 2, y: 2, z: 2 }, { x: 13, y: 2, z: 2 }, [...START_ONLY, beyond(11, 2)])],
    ["Growing bridge", createPieceLevel("Growing bridge", { x: 2, y: 2, z: 2 }, { x: 14, y: 2, z: 2 }, [...START_ONLY, beyond(12, 2)])],
  ];
}

const crossings = listCrossings();

test("there is a crossing for every ready-made piece", () => {
  assert.deepEqual(crossings.map(([name]) => name), READY_PIECES.map(({ name }) => name));
});

for (const [name, level] of crossings) {
  test(`the ready-made piece ${name} can be crossed`, () => {
    const { exitRoute } = plan(level);
    assert.ok(exitRoute, "no way was found");
    assert.ok(replay(level, exitRoute).run.isFinished);
  });
}

test("the edge ride can only be crossed on the edge", () => {
  const level = crossings.find(([name]) => name === "Edge ride")![1];
  const { edgeTicks } = replay(level, plan(level).exitRoute!).run;
  assert.ok(edgeTicks > 40, `${edgeTicks} ticks`);
  level.movingPlatforms = [];
  const without = plan(level);
  assert.equal(without.exitRoute, null);
  assert.ok(without.hasTriedAll);
});

test("the button door stays shut without its button", () => {
  const level = crossings.find(([name]) => name === "Button door")![1];
  assert.equal(level.buttons.length, 1);
  const closed = readLevel(writeLevel(level));
  closed.buttons = [];
  fillBlocks(closed, { from: { x: 6, y: 0, z: 1 }, to: { x: 6, y: 3, z: 5 } });
  fillBlocks(closed, { from: { x: 6, y: 5, z: 1 }, to: { x: 6, y: 8, z: 5 } });
  closed.movingPlatforms.forEach(({ waypoints }) => waypoints.splice(1));
  fillBlocks(closed, { from: { x: 6, y: 4, z: 3 }, to: { x: 6, y: 4, z: 5 } });
  const { exitRoute } = plan(closed);
  assert.equal(exitRoute, null);
});

test("the way past every prism is told apart from the shortest way", () => {
  const level = createNewMap(900, "prisms", { width: 12, length: 9, height: 4 });
  level.spawnPoint = { x: 2, y: 4, z: 1 };
  level.exitPoint = { x: 9, y: 4, z: 1 };
  level.prisms = [];
  togglePrism(level, { x: 0, y: 0, z: 1 });
  togglePrism(level, { x: 0, y: 8, z: 1 });
  const { exitRoute, fullRoute, mostPrisms } = plan(level);
  assert.equal(mostPrisms, 2);
  assert.ok(fullRoute!.length > exitRoute!.length);
  assert.equal(replay(level, fullRoute!).run.prismCount, 2);
});

function createTimedLevel(): Level {
  const level = createNewMap(900, "timeline", { width: 12, length: 9, height: 4 });
  placeElement(level, "platform", { x: 6, y: 1, z: 2 });
  addStop(level.movingPlatforms[0]!, { x: 8, y: 1, z: 2 });
  placeElement(level, "platform", { x: 6, y: 7, z: 2 });
  addStop(level.movingPlatforms[1]!, { x: 8, y: 7, z: 2 });
  placeElement(level, "button", { x: 1, y: 7, z: 1 });
  addButtonAction(level, 0, { kind: "platform", index: 1 });
  return level;
}

function listRows(level: Level, recorded: RecordedRun): TimelineRow[] {
  return listTimeline(level, { tick: () => recorded.tick(null), getSimulation: () => recorded.run.simulation }, 300);
}

test("the timeline shows when parts move, also after a button was clicked", () => {
  const level = createTimedLevel();
  const quiet = listRows(level, new RecordedRun(level));
  assert.ok(quiet[0]!.spans.length > 0);
  assert.deepEqual(quiet[1]!.spans, []);
  assert.ok(quiet[1]!.hasButton);
  const recorded = new RecordedRun(level);
  recorded.seek(0);
  for (let tick = 0; tick < 40; tick++) {
    recorded.tick(null);
  }
  recorded.press({ kind: "button", index: 0 }, false);
  const pressed = listRows(level, recorded.repeat());
  assert.ok(pressed[1]!.spans[0]!.from >= 40);
});

test("going back shows the same moment again, and steering from there replaces the rest", () => {
  const level = createTimedLevel();
  const recorded = new RecordedRun(level);
  for (let tick = 0; tick < 120; tick++) {
    recorded.tick(tick >= 60 ? EAST : null);
  }
  const last = { ...recorded.run.player.box };
  recorded.seek(70);
  recorded.seek(120);
  assert.deepEqual({ ...recorded.run.player.box }, last);
  recorded.seek(70);
  assert.equal(recorded.recordedTicks, 120);
  recorded.tick(EAST);
  assert.equal(recorded.recordedTicks, 71);
});

test("a mini cube climbs a wall that a full cube cannot", () => {
  const level = createNewMap(900, "mini", { width: 12, length: 9, height: 6 });
  level.spawnPoint = { x: 2, y: 4, z: 1 };
  fillBlocks(level, { from: { x: 6, y: 0, z: 1 }, to: { x: 11, y: 8, z: 3 } });
  level.exitPoint = { x: 9, y: 4, z: 4 };
  assert.equal(plan(level).exitRoute, null);
  placeElement(level, "resizer", { x: 4, y: 4, z: 1 });
  assert.ok(plan(level).exitRoute);
});

test("a lost cube comes back to how things were at the checkpoint", () => {
  const level = createNewMap(900, "checkpoint", { width: 12, length: 9, height: 4 });
  level.spawnPoint = { x: 1, y: 0, z: 1 };
  placeElement(level, "checkpoint", { x: 3, y: 0, z: 1 });
  placeElement(level, "falling", { x: 2, y: 5, z: 2 });
  placeElement(level, "platform", { x: 6, y: 6, z: 2 });
  addStop(level.movingPlatforms[0]!, { x: 8, y: 6, z: 2 });
  placeElement(level, "platform", { x: 6, y: 7, z: 2 });
  addStop(level.movingPlatforms[1]!, { x: 8, y: 7, z: 2 });
  level.movingPlatforms.forEach((platform) => {
    platform.autoStart = 0;
    setRepeats(platform, false);
  });
  const run = new PlayRun(level);
  const wait = (ticks: number, key: number | null) => {
    for (let tick = 0; tick < ticks; tick++) {
      run.tick(key);
    }
  };
  run.simulation.startPart({ kind: "platform", index: 0 });
  wait(100, null);
  const settled = run.simulation.platforms[0]!.position.x;
  assert.notEqual(settled, 6);
  wait(20, EAST);
  run.simulation.startPart({ kind: "platform", index: 1 });
  wait(100, null);
  assert.notEqual(run.simulation.platforms[1]!.position.x, 6);
  wait(12, NORTH);
  while (run.lostCubes === 0) {
    run.tick(null);
  }
  assert.equal(run.simulation.platforms[0]!.position.x, settled);
  assert.equal(run.simulation.platforms[1]!.position.x, 6);
  assert.equal(Math.round(run.player.box.x), 3);
});
