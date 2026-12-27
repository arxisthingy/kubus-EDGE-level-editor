import assert from "node:assert/strict";
import { test } from "node:test";
import { createNewMap } from "../src/editor/mapEditing.ts";
import { pasteClip } from "../src/editor/clip.ts";
import { eraseBlocks } from "../src/editor/mapEditing.ts";
import { READY_PIECES } from "../src/editor/readyPieces.ts";
import { importMaps } from "../src/edgetool/mapImport.ts";
import { KeyDirection } from "../src/level/levelTypes.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { readSharedMap, writeSharedMap } from "../src/share/sharedMap.ts";
import { listEdgeRides } from "../src/simulation/edgeRides.ts";
import { PlayRun } from "../src/simulation/playRun.ts";
import { RoutePlanner } from "../src/simulation/routePlanner.ts";
import { addLoss, getFinalSeconds, packKeys, readRecord, repeatRun, suggestRankTimes, unpackKeys } from "../src/simulation/runRecord.ts";

const SIZE = { width: 16, length: 10, height: 4 };
const PNG = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 73, 72, 68, 82, 0, 0, 2, 0, 0, 0, 1, 0]);

function findExit(level = createNewMap(9001, "Race", SIZE)) {
  const planner = new RoutePlanner(level);
  while (!planner.isDone && !planner.exitRoute) {
    planner.advance(50);
  }
  return { level, keys: planner.exitRoute! };
}

test("keys come back the same after packing", () => {
  const { West, East, North, South } = KeyDirection;
  const keys = [East, East, null, North, South, South, West, null, null];
  assert.equal(packKeys(keys), "2e1x1n2s1w2x");
  assert.deepEqual(unpackKeys(packKeys(keys)), keys);
  assert.equal(packKeys([]), "");
  assert.throws(() => unpackKeys("3e2q"), /damaged/);
  assert.throws(() => unpackKeys("999999e"), /too long/);
});

test("a run repeated from its keys ends the same way, with a pose for every tick", () => {
  const { level, keys } = findExit();
  const repeated = repeatRun(level, unpackKeys(packKeys(keys)));
  assert.equal(repeated.isFinished, true);
  assert.equal(repeated.ticks, keys.length);
  assert.equal(repeated.poses.length, keys.length + 1);
  assert.notDeepEqual(repeated.poses[0]!.box, repeated.poses.at(-1)!.box);
});

test("rank times start at the run and always go up", () => {
  assert.equal(getFinalSeconds({ ticks: 300, edgeTicks: 22 }), 9);
  assert.deepEqual(suggestRankTimes(20), [20, 24, 30, 44, 66]);
  const short = suggestRankTimes(-3);
  assert.equal(short[0], 1);
  assert.ok(short.every((time, index) => index === 0 || time > short[index - 1]!));
});

test("losses are counted per place", () => {
  const cell = { x: 3, y: 1, z: 1 };
  let losses = addLoss([], cell);
  losses = addLoss(losses, { ...cell });
  losses = addLoss(losses, { x: 4, y: 1, z: 1 });
  assert.deepEqual(losses.map(({ count }) => count), [2, 1]);
  assert.throws(() => readRecord({ losses: [{ cell, count: "many" }] }), /damaged/);
});

test("a run remembers the cell the cube was lost from", () => {
  const level = createNewMap(9001, "Hole", SIZE);
  const { x, y } = level.spawnPoint;
  eraseBlocks(level, { from: { x: x + 1, y, z: 0 }, to: { x: x + 1, y, z: 0 } });
  const run = new PlayRun(level);
  while (!run.player.isLost && run.ticks < 600) {
    run.tick(KeyDirection.East);
  }
  assert.equal(run.player.isLost, true);
  assert.deepEqual(run.stoodIn, { x, y, z: 1 });
});

test("the edge ride is found with its edge time, and stairs have none", () => {
  const level = createNewMap(9001, "Ride", SIZE, "empty");
  pasteClip(level, READY_PIECES.find(({ name }) => name === "Edge ride")!.create(), { x: 3, y: 3, z: 0 });
  const { rides, isComplete } = listEdgeRides(level, 5000);
  assert.equal(isComplete, true);
  assert.ok(rides.length >= 1);
  assert.ok(rides[0]!.edgeTicks > 20 && rides[0]!.edgeTicks < 200);
  const stairs = createNewMap(9001, "Stairs", SIZE);
  pasteClip(stairs, READY_PIECES.find(({ name }) => name === "Stairs")!.create(), { x: 3, y: 3, z: 1 });
  assert.deepEqual(listEdgeRides(stairs, 5000).rides, []);
});

test("a shared file brings its level, picture and run", async () => {
  const { level, keys } = findExit();
  const bytes = new TextEncoder().encode(writeSharedMap({ level, picture: PNG, bestKeys: packKeys(keys) }));
  const { maps, problems } = await importMaps([{ path: "race.kubus", bytes }]);
  assert.deepEqual(problems, []);
  assert.deepEqual(writeLevel(maps[0]!.level), writeLevel(level));
  assert.deepEqual(maps[0]!.picture, PNG);
  assert.equal(repeatRun(level, unpackKeys(maps[0]!.bestKeys!)).isFinished, true);
});

test("a shared file keeps its level when the rest is damaged, and other files are refused", async () => {
  const { level } = findExit();
  const huge = PNG.slice();
  huge[16] = 0xff;
  const content = JSON.parse(writeSharedMap({ level, picture: huge, bestKeys: null })) as Record<string, unknown>;
  const encode = (value: unknown) => new TextEncoder().encode(JSON.stringify(value));
  const damaged = readSharedMap(encode({ ...content, bestRun: "<script>" }));
  assert.equal(damaged.picture, null);
  assert.equal(damaged.bestKeys, null);
  assert.equal(damaged.notes.length, 2);
  assert.throws(() => readSharedMap(encode({ ...content, version: 2 })), /newer version/);
  assert.throws(() => readSharedMap(encode({ level: content["level"] })), /not a shared level/);
  const { maps, problems } = await importMaps([{ path: "broken.kubus", bytes: Uint8Array.from([1, 2, 3]) }]);
  assert.equal(maps.length, 0);
  assert.match(problems[0]!, /broken\.kubus/);
});
