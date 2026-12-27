import assert from "node:assert/strict";
import { test } from "node:test";
import { findSliceStep } from "../src/editor/dragging.ts";
import { createNewMap, fillBlocks } from "../src/editor/mapEditing.ts";
import { isBlockAt } from "../src/editor/mapCells.ts";
import { pickCell } from "../src/editor/mapPicking.ts";
import { cutLevel, pickCorner, pickInSlice, pointAt, startAtSlice } from "../src/editor/mapSlice.ts";
import type { Slice } from "../src/editor/mapSlice.ts";
import { pickStandingCell } from "../src/editor/elementPicking.ts";
import type { Ray } from "../src/editor/mapPicking.ts";
import { findToolTarget, TOOLS } from "../app/tools.ts";
import { turnAxis } from "../app/viewAngles.ts";

const FRONT: Slice = { axis: "y", cell: 4 };

function createHill() {
  const level = createNewMap(9000, "slices", { width: 10, length: 8, height: 4 });
  fillBlocks(level, { from: { x: 2, y: 4, z: 1 }, to: { x: 2, y: 6, z: 2 } });
  return level;
}

function lookFromFront(x: number, z: number): Ray {
  return { origin: { x, y: 900, z }, direction: { x: 0, y: -1, z: 0 } };
}

test("a slice hides the blocks in front of it and splits the rest", () => {
  const level = createHill();
  const { seen, within, behind } = cutLevel(level, FRONT);
  assert.equal(isBlockAt(seen, { x: 2, y: 5, z: 1 }), false);
  assert.equal(isBlockAt(seen, { x: 2, y: 4, z: 1 }), true);
  assert.equal(isBlockAt(within, { x: 0, y: 3, z: 0 }), false);
  assert.equal(isBlockAt(behind, { x: 0, y: 3, z: 0 }), true);
  assert.equal(isBlockAt(level, { x: 2, y: 5, z: 1 }), true);
});

test("a cut layer is seen from its own top", () => {
  const level = createHill();
  const slice: Slice = { axis: "z", cell: 0 };
  const sight = startAtSlice({ origin: { x: 2.5, y: 4.5, z: 900 }, direction: { x: 0, y: 0, z: -1 } }, slice);
  assert.deepEqual(pickCell(cutLevel(level, slice).seen, sight)?.block, { x: 2, y: 4, z: 0 });
});

test("pointing in an upright slice gives the cell, also above the level", () => {
  const { size } = createHill();
  assert.deepEqual(pickInSlice(size, lookFromFront(3.2, 2.7), FRONT), { x: 3, y: 4, z: 2 });
  assert.deepEqual(pickInSlice(size, lookFromFront(3.2, 9.5), FRONT), { x: 3, y: 4, z: 9 });
  assert.equal(pickInSlice(size, lookFromFront(-0.5, 2), FRONT), null);
  assert.equal(pickInSlice(size, lookFromFront(3, 32.5), FRONT), null);
});

test("tools act in an upright slice", () => {
  const { seen } = cutLevel(createHill(), FRONT);
  const point = (x: number, z: number) => pointAt(seen, startAtSlice(lookFromFront(x, z), FRONT), FRONT);
  assert.deepEqual(findToolTarget(TOOLS.block, point(5.5, 3.5), null), { x: 5, y: 4, z: 3 });
  assert.equal(findToolTarget(TOOLS.block, point(2.5, 1.5), null), null);
  assert.deepEqual(findToolTarget(TOOLS.erase, point(2.5, 1.5), null), { x: 2, y: 4, z: 1 });
  assert.equal(findToolTarget(TOOLS.erase, point(5.5, 2.5), null), null);
  // The start falls to the ground, or stands on the block pointed at.
  assert.deepEqual(findToolTarget(TOOLS.spawn, point(5.5, 3.5), null), { x: 5, y: 4, z: 1 });
  assert.deepEqual(findToolTarget(TOOLS.spawn, point(2.5, 1.5), null), { x: 2, y: 4, z: 3 });
  assert.deepEqual(findToolTarget(TOOLS.prism, point(5.5, 3.5), null), { x: 5, y: 4, z: 3 });
  assert.deepEqual(findToolTarget(TOOLS.prism, point(2.5, 1.5), null), { x: 2, y: 4, z: 3 });
});

test("the ground of an upright slice is right below the pointer", () => {
  const level = createHill();
  const { ground } = pointAt(level, lookFromFront(2.5, 6.5), FRONT);
  assert.deepEqual(pickStandingCell(level, ground), { x: 2, y: 4, z: 3 });
});

test("dragging in an upright slice sets the height and keeps the row", () => {
  const level = createHill();
  const from = { x: 3, y: 4, z: 1 };
  const pointing = pointAt(level, lookFromFront(6.5, 5.5), FRONT);
  assert.deepEqual(pickCorner(level.size, pointing, { from, to: from }, 1, FRONT), { x: 6, y: 4, z: 5 });
  const area = { from, to: from };
  assert.deepEqual(findSliceStep(level.size, { kind: "area", area }, area, from, { x: 20, y: 4, z: 9 }), { x: 6, y: 0, z: 2 });
  assert.deepEqual(findSliceStep(level.size, { kind: "spawn" }, area, from, { x: 4, y: 4, z: 3 }), { x: 1, y: 0, z: 0 });
});

test("arrow keys follow the screen in the flat views", () => {
  assert.deepEqual(turnAxis("front", "y", -1), { axis: "z", blocks: 1 });
  assert.deepEqual(turnAxis("side", "x", 1), { axis: "y", blocks: -1 });
  assert.deepEqual(turnAxis("top", "y", -1), { axis: "y", blocks: -1 });
});
