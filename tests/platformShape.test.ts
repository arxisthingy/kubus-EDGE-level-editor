import assert from "node:assert/strict";
import { test } from "node:test";
import { addButtonAction, getButtonActions } from "../src/editor/buttonActions.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { describeElement } from "../src/editor/elementFields.ts";
import { getHitSide, pickElement, pickStandingCell, pickStop } from "../src/editor/elementPicking.ts";
import { placeElement } from "../src/editor/elements.ts";
import { summarizeElement } from "../src/editor/elementSummary.ts";
import { createNewMap, resizeMap } from "../src/editor/mapEditing.ts";
import { getMovableArea, moveThing, pickMovable } from "../src/editor/moving.ts";
import { listMembers } from "../src/editor/platformGroup.ts";
import { addStop, getSharedWait, setAllWaits, setRepeats } from "../src/editor/platformPath.ts";
import { addPiece, getShapeSize, joinPlatforms, MAX_PIECES, removePart, setShapeSize, takePiece } from "../src/editor/platformShape.ts";
import { listOuterEdges } from "../src/editor/shapeOutline.ts";
import { findTrail, getPartName, listParts, setLeavesTrail } from "../src/editor/platformTrail.ts";
import { readLevel } from "../src/level/levelReader.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { MapSimulation } from "../src/simulation/mapSimulation.ts";

const DOWN = { x: 0, y: 0, z: -1 };

/** A wall 2 long and 2 high that moves 4 blocks, with a single platform and a button beside it. */
function createSession(): EditorSession {
  const session = new EditorSession("custom_test", createNewMap(9004, "test", { width: 14, length: 10, height: 5 }), true);
  session.edit((level) => {
    placeElement(level, "platform", { x: 2, y: 2, z: 2 });
    addStop(level.movingPlatforms[0]!, { x: 6, y: 2, z: 2 });
    placeElement(level, "platform", { x: 2, y: 7, z: 2 });
    placeElement(level, "button", { x: 1, y: 9, z: 1 });
  });
  session.edit((level) => setShapeSize(level, 0, { x: 1, y: 2, z: 2 }));
  return session;
}

function listCells(level: Level, index: number, stop = 0): string[] {
  return listMembers(level, index)
    .map((member) => Object.values(level.movingPlatforms[member]!.waypoints[stop]!.position).join())
    .sort();
}

test("a wall is one part whose pieces all move the same way", () => {
  const { level } = createSession();
  assert.deepEqual(listCells(level, 0), ["2,2,2", "2,2,3", "2,3,2", "2,3,3"]);
  assert.deepEqual(listCells(level, 0, 1), ["6,2,2", "6,2,3", "6,3,2", "6,3,3"]);
  assert.deepEqual(listParts(level, "platform").map(({ index }) => index), [0, 1]);
  assert.match(summarizeElement(level, { kind: "platform", index: 0 }), /^4 blocks, 2 stops/);
  assert.deepEqual(getMovableArea(level, { kind: "stop", platform: 0, index: 1 }), { from: { x: 6, y: 2, z: 1 }, to: { x: 6, y: 3, z: 2 } });
});

test("the pieces are still one platform after saving and opening", () => {
  const { bytes } = createSession();
  assert.equal(listMembers(readLevel(bytes), 0).length, 4);
});

test("the pieces stay together while the level plays", () => {
  const { level } = createSession();
  const simulation = new MapSimulation(level);
  const [first, ...others] = listMembers(level, 0);
  const getGaps = () => {
    const lead = simulation.platforms[first!]!.position;
    return others.map((index) => {
      const { x, y, z } = simulation.platforms[index]!.position;
      return [x - lead.x, y - lead.y, z - lead.z].map((gap) => gap.toFixed(6)).join();
    });
  };
  const gaps = getGaps();
  for (let tick = 0; tick < 200; tick++) {
    simulation.tick();
    assert.deepEqual(getGaps(), gaps);
  }
});

test("changing the platform changes every piece", () => {
  const session = createSession();
  session.edit((level) => void moveThing(level, { kind: "stop", platform: 0, index: 1 }, { x: 1, y: 3, z: 0 }));
  assert.deepEqual(listCells(session.level, 0, 1), ["7,5,2", "7,5,3", "7,6,2", "7,6,3"]);
  session.edit((level) => {
    setAllWaits(level.movingPlatforms[0]!, 45);
    level.movingPlatforms[0]!.fullBlock = false;
  });
  for (const member of listMembers(session.level, 0)) {
    const platform = session.level.movingPlatforms[member]!;
    assert.equal(getSharedWait(platform), 45);
    assert.equal(platform.fullBlock, false);
  }
  session.edit((level) => void moveThing(level, { kind: "element", element: { kind: "platform", index: 0 } }, { x: 1, y: 0, z: 0 }));
  assert.equal(listCells(session.level, 0)[3], "3,3,3");
});

test("one button moves the whole platform and shows one link", () => {
  const session = createSession();
  session.edit((level) => addButtonAction(level, 0, { kind: "platform", index: 0 }));
  assert.equal(getButtonActions(session.level, 0).length, 4);
  assert.equal(describeElement(session.level, { kind: "button", index: 0 }).groups.filter((group) => group.target).length, 1);
  session.edit((level) => addPiece(level, 0, { x: 3, y: 2, z: 2 }));
  assert.equal(getButtonActions(session.level, 0).length, 5);
  assert.ok(listMembers(session.level, 0).every((member) => session.level.movingPlatforms[member]!.autoStart === 0));
});

test("blocks are taken away one by one, also the first", () => {
  const session = createSession();
  let index = 0;
  session.edit((level) => (index = takePiece(level, 0)));
  assert.deepEqual(listCells(session.level, index), ["2,2,3", "2,3,2", "2,3,3"]);
  for (let count = 0; count < 5; count++) {
    session.edit((level) => (index = takePiece(level, index)));
  }
  assert.equal(listCells(session.level, index).length, 1);
  assert.equal(session.level.movingPlatforms.length, 2);
});

test("a new size keeps the corner and the number", () => {
  const session = createSession();
  session.edit((level) => setShapeSize(level, 0, { x: 3, y: 1, z: 1 }));
  assert.deepEqual(listCells(session.level, 0), ["2,2,2", "3,2,2", "4,2,2"]);
  assert.deepEqual(getShapeSize(session.level, 0), { x: 3, y: 1, z: 1 });
  let index = 0;
  session.edit((level) => {
    addPiece(level, 0, { x: 2, y: 2, z: 3 });
    index = takePiece(level, 0);
  });
  session.edit((level) => setShapeSize(level, index, { x: 1, y: 1, z: 1 }));
  assert.deepEqual(listCells(session.level, index), ["2,2,2"]);
  assert.throws(() => session.edit((level) => setShapeSize(level, index, { x: MAX_PIECES + 1, y: 1, z: 1 })), RangeError);
});

test("another platform can be stuck on", () => {
  const session = createSession();
  let index = 0;
  const single = 1;
  session.edit((level) => (index = joinPlatforms(level, single, 0)));
  assert.equal(index, 0);
  assert.equal(listMembers(session.level, 0).length, 5);
  assert.ok(listMembers(session.level, 0).every((member) => session.level.movingPlatforms[member]!.waypoints.length === 1));
  assert.equal(listParts(session.level, "platform").length, 1);
});

test("a wall can leave blocks behind", () => {
  const session = createSession();
  session.edit((level) => setLeavesTrail(level, 0, true));
  const countAll = () => session.level.movingPlatforms.length;
  // Four pieces leave four blocks each, beside the other platform.
  assert.equal(countAll(), 4 + 16 + 1);
  assert.equal(listParts(session.level, "platform").length, 2);
  session.edit((level) => void moveThing(level, { kind: "stop", platform: 0, index: 1 }, { x: 1, y: 0, z: 0 }));
  assert.equal(countAll(), 4 + 20 + 1);
  session.edit((level) => setShapeSize(level, 0, { x: 1, y: 2, z: 1 }));
  assert.equal(countAll(), 2 + 10 + 1);
  assert.ok(findTrail(session.level, 0));
  session.edit((level) => setLeavesTrail(level, 0, false));
  assert.equal(countAll(), 3);
  session.edit((level) => {
    setLeavesTrail(level, 0, true);
    removePart(level, { kind: "platform", index: 0 });
  });
  assert.equal(countAll(), 1);
});

test("pointing at any piece finds the platform", () => {
  const { level } = createSession();
  const ray = { origin: { x: 2.5, y: 3.5, z: 9 }, direction: DOWN };
  const element = { kind: "platform", index: 0 };
  assert.deepEqual(pickElement(level, ray), element);
  assert.deepEqual(pickMovable(level, ray), { kind: "element", element });
  assert.deepEqual(pickStandingCell(level, ray), { x: 2, y: 3, z: 3 });
  assert.equal(pickStop(level, 0, { ...ray, origin: { x: 6.5, y: 3.5, z: 9 } }), 1);
  const box = { minimum: { x: 0, y: 0, z: 0 }, maximum: { x: 1, y: 1, z: 1 } };
  assert.deepEqual(getHitSide(ray, box), { x: 0, y: 0, z: 1 });
  assert.deepEqual(getHitSide({ origin: { x: 5, y: 0.5, z: 0.6 }, direction: { x: -1, y: 0, z: 0.01 } }, box), { x: 1, y: 0, z: 0 });
});

test("a smaller level keeps the pieces that still fit", () => {
  const session = createSession();
  session.edit((level) => setShapeSize(level, 0, { x: 10, y: 1, z: 1 }));
  session.edit((level) => resizeMap(level, { width: 8, length: 10, height: 5 }));
  assert.equal(listMembers(session.level, 0).length, 6);
});

test("the wait of all stops is shared, or known to differ", () => {
  const { level } = createSession();
  const platform = level.movingPlatforms[0]!;
  setRepeats(platform, true);
  setAllWaits(platform, 12);
  assert.ok(platform.waypoints.every((stop) => stop.pauseTime === 12));
  platform.waypoints[1]!.pauseTime = 13;
  assert.equal(getSharedWait(platform), null);
});

test("platforms are numbered as the user counts them", () => {
  const session = createSession();
  session.edit((level) => setLeavesTrail(level, 0, true));
  session.edit((level) => {
    placeElement(level, "platform", { x: 9, y: 9, z: 2 });
    addButtonAction(level, 0, { kind: "platform", index: level.movingPlatforms.length - 1 });
  });
  const last = session.level.movingPlatforms.length - 1;
  assert.equal(getPartName(session.level, { kind: "platform", index: last }), "Platform 3");
  assert.equal(summarizeElement(session.level, { kind: "button", index: 0 }), "controls platform 3");
});

test("lines between touching cells are left out of an outline", () => {
  const cell = { x: 0, y: 0, z: 0 };
  assert.equal(listOuterEdges([cell]).length, 12);
  // Four edges run along both cells, and four go around each end.
  assert.equal(listOuterEdges([cell, { ...cell, x: 1 }]).length, 16);
  assert.equal(listOuterEdges([cell, { ...cell, x: 1 }, { ...cell, y: 1 }]).length, 22);
});
