import assert from "node:assert/strict";
import { test } from "node:test";
import { addButtonAction, getButtonActions } from "../src/editor/buttonActions.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import { pickElement, pickStop } from "../src/editor/elementPicking.ts";
import { placeElement, removeElement } from "../src/editor/elements.ts";
import { summarizeElement } from "../src/editor/elementSummary.ts";
import { createNewMap } from "../src/editor/mapEditing.ts";
import { getMovableArea, isInMap, moveThing } from "../src/editor/moving.ts";
import { addStop, countStops, setRepeats } from "../src/editor/platformPath.ts";
import { findTrails, keepTrails, listParts, setLeavesTrail } from "../src/editor/platformTrail.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { MapSimulation } from "../src/simulation/mapSimulation.ts";

const LONGEST_TICKS = 400;

function createSession(): EditorSession {
  const session = new EditorSession("custom_test", createNewMap(9003, "test", { width: 14, length: 8, height: 4 }), true);
  session.edit((level) => {
    placeElement(level, "platform", { x: 2, y: 2, z: 2 });
    addStop(level.movingPlatforms[0]!, { x: 5, y: 2, z: 2 });
    addStop(level.movingPlatforms[0]!, { x: 5, y: 4, z: 2 });
    placeElement(level, "platform", { x: 9, y: 6, z: 2 });
    placeElement(level, "button", { x: 1, y: 6, z: 1 });
  });
  return session;
}

function leaveTrail(session: EditorSession): void {
  session.edit((level) => setLeavesTrail(level, 0, true));
}

function listEnds(level: Level): string[] {
  const [trail] = findTrails(level);
  return trail!.followers.map((index) => Object.values(level.movingPlatforms[index]!.waypoints.at(-1)!.position).join());
}

test("a trail has one block for each cell the platform passes", () => {
  const session = createSession();
  leaveTrail(session);
  assert.deepEqual(listEnds(session.level), ["2,2,2", "3,2,2", "4,2,2", "5,2,2", "5,3,2"]);
  assert.equal(session.level.movingPlatforms[0]!.loopStartIndex, 0);
  assert.deepEqual(listParts(session.level, "platform").map(({ index }) => index), [0, 1]);
  assert.match(summarizeElement(session.level, { kind: "platform", index: 0 }), /leaves blocks/);
});

test("the blocks travel together and stay behind one by one", () => {
  const session = createSession();
  leaveTrail(session);
  const simulation = new MapSimulation(session.level);
  const [trail] = findTrails(session.level);
  for (let tick = 0; tick < LONGEST_TICKS; tick++) {
    simulation.tick();
    const lead = simulation.platforms[trail!.leader]!.position;
    const isNearLead = trail!.followers.some((index) => {
      const { x, y } = simulation.platforms[index]!.position;
      return Math.abs(x - lead.x) + Math.abs(y - lead.y) <= 1;
    });
    assert.ok(isNearLead, `tick ${tick}`);
  }
  const ends = trail!.followers.map((index) => Object.values(simulation.platforms[index]!.position).join());
  assert.deepEqual(ends, listEnds(session.level));
});

test("a trail follows changes to its platform and leaves other platforms their numbers", () => {
  const session = createSession();
  leaveTrail(session);
  session.edit((level) => void moveThing(level, { kind: "stop", platform: 0, index: 2 }, { x: 0, y: 2, z: 0 }));
  assert.equal(listEnds(session.level).length, 7);
  session.edit((level) => void moveThing(level, { kind: "stop", platform: 0, index: 1 }, { x: -2, y: 0, z: 0 }));
  assert.equal(new Set(listEnds(session.level)).size, listEnds(session.level).length);
  session.edit((level) => (level.movingPlatforms[0]!.fullBlock = false));
  assert.equal(session.level.movingPlatforms.filter((platform) => !platform.fullBlock).length, listEnds(session.level).length + 1);
  assert.deepEqual(session.level.movingPlatforms[1]!.waypoints[0]!.position, { x: 9, y: 6, z: 2 });
});

test("one button starts the whole trail but shows one link", () => {
  const session = createSession();
  leaveTrail(session);
  session.edit((level) => addButtonAction(level, 0, { kind: "platform", index: 0 }));
  const count = listEnds(session.level).length + 1;
  assert.equal(getButtonActions(session.level, 0).length, count);
  assert.equal(describeElement(session.level, { kind: "button", index: 0 }).groups.filter((group) => group.target).length, 1);
  assert.equal(summarizeElement(session.level, { kind: "button", index: 0 }), "controls platform 1");
  session.edit((level) => addStop(level.movingPlatforms[0]!, { x: 8, y: 4, z: 2 }));
  assert.equal(getButtonActions(session.level, 0).length, listEnds(session.level).length + 1);
});

test("a trail goes away when it is turned off or its platform is removed", () => {
  const session = createSession();
  leaveTrail(session);
  session.edit((level) => setLeavesTrail(level, 0, false));
  assert.equal(session.level.movingPlatforms.length, 2);
  leaveTrail(session);
  session.edit((level) => removeElement(level, { kind: "platform", index: 0 }));
  assert.equal(session.level.movingPlatforms.length, 1);
});

test("a diagonal path gets whole cells", () => {
  const { level } = createSession();
  const draft = structuredClone(level.movingPlatforms[0]!);
  const diagonal = [draft.waypoints[0]!, { position: { x: 6, y: 4, z: 3 }, travelTime: 25, pauseTime: 3 }];
  level.movingPlatforms.splice(0, level.movingPlatforms.length, { ...draft, waypoints: diagonal });
  setLeavesTrail(level, 0, true);
  assert.equal(findTrails(level)[0]!.followers.length, 4);
  for (const { waypoints } of level.movingPlatforms) {
    assert.ok(waypoints.every(({ position, travelTime }) => [...Object.values(position), travelTime].every(Number.isInteger)));
  }
});

test("a stop is found under the pointer and moved on its own", () => {
  const session = createSession();
  const ray = { origin: { x: 5.5, y: 4.5, z: 9 }, direction: { x: 0, y: 0, z: -1 } };
  assert.equal(pickStop(session.level, 0, ray), 2);
  assert.equal(pickStop(session.level, 0, { ...ray, origin: { x: 2.5, y: 2.5, z: 9 } }), null);
  const stop = { kind: "stop", platform: 0, index: 2 } as const;
  assert.deepEqual(getMovableArea(session.level, stop).from, { x: 5, y: 4, z: 1 });
  const [, second, third] = session.level.movingPlatforms[0]!.waypoints;
  session.edit((level) => {
    level.movingPlatforms[0]!.waypoints[1]!.travelTime = 99;
    moveThing(level, stop, { x: 1, y: 0, z: 1 });
  });
  const moved = session.level.movingPlatforms[0]!;
  assert.deepEqual(moved.waypoints[2]!.position, { x: 6, y: 4, z: 3 });
  assert.deepEqual(moved.waypoints[1]!.position, second!.position);
  assert.equal(moved.waypoints[1]!.travelTime, 99);
  assert.equal(moved.waypoints[2]!.travelTime, third!.travelTime * 2);
  assert.ok(isInMap(session.level, stop));
  assert.ok(!isInMap(session.level, { ...stop, index: countStops(moved) }));
});

test("the first stop takes the end of the loop along", () => {
  const session = createSession();
  session.edit((level) => {
    setRepeats(level.movingPlatforms[0]!, true);
    moveThing(level, { kind: "stop", platform: 0, index: 0 }, { x: 0, y: 1, z: 0 });
  });
  const { waypoints } = session.level.movingPlatforms[0]!;
  assert.deepEqual(waypoints.at(-1)!.position, waypoints[0]!.position);
});

test("changing one thing leaves a level without trails alone", () => {
  const { level } = createSession();
  const before = JSON.stringify(level);
  keepTrails(level, () => {});
  assert.equal(JSON.stringify(level), before);
  assert.deepEqual(pickElement(level, { origin: { x: 9.5, y: 6.5, z: 9 }, direction: { x: 0, y: 0, z: -1 } }), { kind: "platform", index: 1 });
});
