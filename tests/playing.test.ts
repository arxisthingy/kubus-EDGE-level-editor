/** Purpose: check the player's cube against what was measured in recordings of the game. */
import assert from "node:assert/strict";
import { test } from "node:test";
import { placeElement } from "../src/editor/elements.ts";
import { BUMPER_SIDE_OFF } from "../src/editor/elements.ts";
import { createNewMap, eraseBlocks, fillBlocks, placeExit, placeSpawn, togglePrism } from "../src/editor/mapEditing.ts";
import { addStop, setRepeats } from "../src/editor/platformPath.ts";
import { KeyDirection } from "../src/level/levelTypes.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";
import { PlayRun } from "../src/simulation/playRun.ts";

const { East, West } = KeyDirection;

function createMap(spawn: Vector): Level {
  const level = createNewMap(9000, "test", { width: 20, length: 12, height: 6 });
  placeSpawn(level, spawn);
  placeExit(level, { x: 18, y: 10, z: 1 });
  return level;
}

function fill(level: Level, from: Vector, to: Vector): void {
  fillBlocks(level, { from, to });
}

function addSlidingBlock(level: Level, from: Vector, to: Vector, pause: number, travel: number): void {
  const { index } = placeElement(level, "platform", from);
  const platform = level.movingPlatforms[index]!;
  addStop(platform, to);
  setRepeats(platform, false);
  platform.waypoints[0]!.pauseTime = pause;
  platform.waypoints[1]!.travelTime = travel;
}

function hold(run: PlayRun, direction: number | null, ticks: number): void {
  for (let tick = 0; tick < ticks; tick++) {
    run.tick(direction);
  }
}

/** One tick off and one tick on, the way the game was tested. */
function balance(run: PlayRun, direction: number, ticks: number): void {
  for (let tick = 0; tick < ticks; tick += 2) {
    run.tick(null);
    run.tick(direction);
  }
}

function land(level: Level): PlayRun {
  const run = new PlayRun(level);
  while (!run.player.isResting) {
    run.tick(null);
    assert.ok(run.ticks < 100, "the cube never landed");
  }
  return run;
}

function getPlace({ player }: PlayRun): number[] {
  const { x, y, z } = player.box;
  return [x, y, z].map((value) => Number(value.toFixed(2)));
}

test("the cube rolls one block in ten ticks", () => {
  const run = land(createMap({ x: 2, y: 5, z: 1 }));
  hold(run, East, 31);
  assert.deepEqual(getPlace(run), [5, 5, 1]);
});

test("the cube falls back before halfway and tips over after it", () => {
  const run = land(createMap({ x: 2, y: 5, z: 1 }));
  hold(run, East, 4);
  hold(run, null, 12);
  assert.deepEqual(getPlace(run), [2, 5, 1]);
  hold(run, East, 7);
  hold(run, null, 12);
  assert.deepEqual(getPlace(run), [3, 5, 1]);
});

test("climbing a block takes two rolls", () => {
  const level = createMap({ x: 2, y: 5, z: 1 });
  fill(level, { x: 3, y: 5, z: 1 }, { x: 4, y: 5, z: 1 });
  const run = land(level);
  hold(run, East, 21);
  hold(run, null, 5);
  assert.deepEqual(getPlace(run), [3, 5, 2]);
});

test("the cube drops back from a wall of two blocks", () => {
  const level = createMap({ x: 2, y: 5, z: 1 });
  fill(level, { x: 3, y: 5, z: 1 }, { x: 3, y: 5, z: 2 });
  const run = land(level);
  hold(run, East, 11);
  assert.ok(run.player.box.z > 1.8);
  hold(run, null, 8);
  assert.deepEqual(getPlace(run), [2, 5, 1]);
});

test("falling four blocks takes about ten ticks", () => {
  const level = createMap({ x: 2, y: 5, z: 5 });
  fill(level, { x: 2, y: 5, z: 1 }, { x: 2, y: 5, z: 4 });
  const run = land(level);
  hold(run, East, 11);
  const start = run.ticks;
  while (!run.player.isResting) {
    run.tick(null);
  }
  assert.ok(Math.abs(run.ticks - start - 10) <= 1, `took ${run.ticks - start}`);
  assert.deepEqual(getPlace(run), [3, 5, 1]);
});

test("balancing on an edge earns edge time, and plain rolls do not", () => {
  const run = land(createMap({ x: 2, y: 5, z: 1 }));
  hold(run, East, 41);
  hold(run, null, 5);
  assert.equal(run.edgeTicks, 0);
  hold(run, East, 5);
  balance(run, East, 60);
  assert.ok(run.edgeTicks >= 60);
  assert.equal(run.player.balanceTicks, run.edgeTicks);
  hold(run, null, 10);
  assert.equal(run.player.balanceTicks, 0);
});

test("a low tilt that falls back earns no edge time", () => {
  const run = land(createMap({ x: 2, y: 5, z: 1 }));
  hold(run, East, 4);
  hold(run, null, 10);
  assert.deepEqual(getPlace(run), [2, 5, 1]);
  assert.equal(run.edgeTicks, 0);
});

test("edge time starts at the first tick of letting go, as in the game", () => {
  const run = land(createMap({ x: 2, y: 5, z: 1 }));
  hold(run, East, 5);
  assert.equal(run.edgeTicks, 0);
  hold(run, null, 1);
  assert.equal(run.edgeTicks, 1);
});

test("a balancing cube is carried over a gap in any direction, and falls when it lets go", () => {
  for (const end of [{ x: 9, y: 2, z: 2 }, { x: 3, y: 8, z: 2 }]) {
    const level = createMap({ x: 2, y: 2, z: 1 });
    addSlidingBlock(level, { x: 3, y: 2, z: 2 }, end, 60, 90);
    eraseBlocks(level, { from: { x: end.x - 2, y: end.y - 1, z: 0 }, to: { x: end.x, y: end.y, z: 0 } });
    const run = land(level);
    hold(run, East, 5);
    balance(run, East, 160);
    assert.deepEqual(getPlace(run), [end.x - 1, end.y, 1]);
    hold(run, null, 20);
    assert.ok(run.player.box.z < 0);
  }
});

test("a sliding block pushes the cube and crushes it against a wall", () => {
  const level = createMap({ x: 5, y: 5, z: 1 });
  addSlidingBlock(level, { x: 1, y: 5, z: 2 }, { x: 8, y: 5, z: 2 }, 60, 70);
  fill(level, { x: 8, y: 5, z: 1 }, { x: 8, y: 5, z: 2 });
  const run = land(level);
  while (!run.player.isLost && run.ticks < 200) {
    run.tick(null);
  }
  assert.ok(run.player.isCrushed);
  assert.ok(run.player.box.x > 6.5);
  hold(run, null, 40);
  assert.equal(run.lostCubes, 1);
  assert.ok(!run.player.isLost);
});

test("a bumper rolls the cube five times, over a block in its way", () => {
  const level = createMap({ x: 3, y: 2, z: 1 });
  const off = { startDelay: BUMPER_SIDE_OFF, pulseRate: BUMPER_SIDE_OFF };
  const pusher = level.bumpers[placeElement(level, "bumper", { x: 2, y: 2, z: 1 }).index]!;
  Object.assign(pusher, { north: { ...off }, west: { ...off }, south: { ...off }, east: { startDelay: 60, pulseRate: 600 } });
  const bystander = level.bumpers[placeElement(level, "bumper", { x: 5, y: 2, z: 1 }).index]!;
  Object.assign(bystander, { north: { ...off }, west: { ...off }, south: { ...off }, east: { ...off } });
  const run = land(level);
  hold(run, null, 90);
  assert.deepEqual(getPlace(run), [7, 2, 1]);
});

test("the cube rides a platform, presses buttons, collects prisms and reaches the exit", () => {
  const level = createMap({ x: 2, y: 10, z: 1 });
  eraseBlocks(level, { from: { x: 5, y: 9, z: 0 }, to: { x: 9, y: 11, z: 0 } });
  addSlidingBlock(level, { x: 5, y: 10, z: 1 }, { x: 9, y: 10, z: 1 }, 60, 40);
  const button = placeElement(level, "button", { x: 11, y: 10, z: 1 });
  togglePrism(level, { x: 12, y: 10, z: 1 });
  const run = land(level);
  hold(run, East, 31);
  assert.deepEqual(getPlace(run), [5, 10, 1]);
  while (run.simulation.platforms[0]!.isMoving) {
    run.tick(null);
  }
  assert.deepEqual(getPlace(run), [9, 10, 1]);
  hold(run, East, 100);
  assert.ok(run.simulation.pressedTicks[button.index] !== undefined);
  assert.equal(run.prismCount, 1);
  assert.ok(run.isFinished);
});

test("a copy of a run goes on in the same way", () => {
  const level = createMap({ x: 5, y: 5, z: 1 });
  addSlidingBlock(level, { x: 3, y: 5, z: 2 }, { x: 10, y: 5, z: 2 }, 30, 70);
  const run = land(level);
  hold(run, West, 13);
  const copy = run.clone();
  hold(run, East, 60);
  hold(copy, East, 60);
  assert.deepEqual(getPlace(copy), getPlace(run));
  assert.equal(copy.simulation.describeMoment(), run.simulation.describeMoment());
});
