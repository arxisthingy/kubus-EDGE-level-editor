import assert from "node:assert/strict";
import { mkdtemp, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { loadLevelFile, OfficialLevelError, saveLevelFile } from "../src/files/levelFile.ts";
import { createSampleLevel } from "./sampleLevel.ts";

const OFFICIAL_LEVEL_ID = 201;
let folder = "";

before(async () => {
  folder = await mkdtemp(join(tmpdir(), "edge-mod-tool-"));
});

after(async () => {
  await rm(folder, { recursive: true });
});

test("a custom level can be saved, loaded and deliberately replaced", async () => {
  const path = join(folder, "my_map.bin");
  const level = createSampleLevel();
  await saveLevelFile(path, level);
  await assert.rejects(saveLevelFile(path, level), { code: "EEXIST" });

  level.title = "renamed";
  await saveLevelFile(path, level, { overwrite: true });
  assert.deepEqual(await loadLevelFile(path), level);
});

test("official file names and IDs are refused even with overwrite", async () => {
  const filesBefore = await readdir(folder);
  const level = createSampleLevel();
  await assert.rejects(saveLevelFile(join(folder, "LEVEL201.bin"), level, { overwrite: true }), OfficialLevelError);

  level.id = OFFICIAL_LEVEL_ID;
  await assert.rejects(saveLevelFile(join(folder, "other_map.bin"), level, { overwrite: true }), OfficialLevelError);
  assert.deepEqual(await readdir(folder), filesBefore);
});
