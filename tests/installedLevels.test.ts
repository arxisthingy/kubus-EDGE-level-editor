import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { findTrails } from "../src/editor/platformTrail.ts";
import { readLevel } from "../src/level/levelReader.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { STEAM_GAME_FOLDER } from "../src/game/steamGame.ts";

const levelsFolder = join(STEAM_GAME_FOLDER, "levels");
const isMissing = !existsSync(levelsFolder);

test("every installed level is byte-identical after read then write", { skip: isMissing }, (context) => {
  const fileNames = readdirSync(levelsFolder).filter((fileName) => fileName.endsWith(".bin"));
  assert.ok(fileNames.length > 0, `No levels in ${levelsFolder}`);
  for (const fileName of fileNames) {
    const original = readFileSync(join(levelsFolder, fileName));
    const rewritten = writeLevel(readLevel(original));
    assert.ok(original.equals(rewritten), `${fileName} changed`);
  }
  context.diagnostic(`${fileNames.length} levels checked`);
});

test("the start of Moving Walls is one shape that builds itself", { skip: isMissing }, () => {
  const level = readLevel(readFileSync(join(levelsFolder, "level535_3D.bin")));
  const trails = findTrails(level).filter(({ isBranched }) => isBranched);
  assert.deepEqual(trails.map(({ followers }) => followers.length), [68]);
});
