import assert from "node:assert/strict";
import { test } from "node:test";
import { FormatError } from "../src/binary/binaryReader.ts";
import { BitGrid } from "../src/level/bitGrid.ts";
import { readLevel } from "../src/level/levelReader.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { createSampleLevel } from "./sampleLevel.ts";

test("a level with every element type survives write then read", () => {
  const level = createSampleLevel();
  assert.deepEqual(readLevel(writeLevel(level)), level);
});

test("a level larger than the initial write buffer survives write then read", () => {
  const level = createSampleLevel();
  level.prisms = Array.from({ length: 5000 }, (_, index) => ({ position: { x: index, y: 1, z: 2 }, energy: 1 }));
  assert.deepEqual(readLevel(writeLevel(level)), level);
});

test("editing a loaded level leaves the source bytes alone", () => {
  const source = Buffer.from(writeLevel(createSampleLevel()));
  const untouched = Buffer.from(source);
  readLevel(source).collisionLayers[0]!.set(1, 1, true);
  assert.ok(source.equals(untouched));
});

test("the first cell of a grid is the highest bit", () => {
  const grid = new BitGrid(9, 1);
  grid.set(0, 0, true);
  grid.set(8, 0, true);
  assert.deepEqual([...grid.bytes], [0x80, 0x80]);
  grid.set(0, 0, false);
  assert.equal(grid.get(0, 0), false);
  assert.equal(grid.get(8, 0), true);
  assert.throws(() => grid.get(9, 0), RangeError);
});

test("a level cut short at any byte is rejected", () => {
  const bytes = writeLevel(createSampleLevel());
  for (let length = 0; length < bytes.length; length++) {
    assert.throws(() => readLevel(bytes.slice(0, length)), FormatError, `cut at ${length}`);
  }
});

test("extra bytes after the level are rejected", () => {
  const bytes = writeLevel(createSampleLevel());
  assert.throws(() => readLevel(new Uint8Array([...bytes, 0])), FormatError);
});

test("values that do not fit the format are refused", () => {
  const level = createSampleLevel();
  level.spawnPoint.x = 40000;
  assert.throws(() => writeLevel(level), RangeError);
});

test("mismatched camera and dark cube values are refused", () => {
  const withoutCamera = { ...createSampleLevel(), camera: null };
  assert.throws(() => writeLevel(withoutCamera), RangeError);

  const withoutDarkCube = createSampleLevel();
  withoutDarkCube.otherCubes[1]!.darkCube = null;
  assert.throws(() => writeLevel(withoutDarkCube), RangeError);
});
