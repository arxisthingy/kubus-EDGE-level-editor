import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, test } from "node:test";
import { loadLevelFile } from "../src/files/levelFile.ts";
import { createGameCopy } from "../src/game/gameCopy.ts";
import { readInstalledMaps } from "../src/game/installRecord.ts";
import { addLevelToList } from "../src/game/levelList.ts";
import { installMap, uninstallMap } from "../src/game/mapInstaller.ts";
import { createFirstMap, FIRST_MAP_NAME } from "./firstMap.ts";

const LEVEL_LIST = '<levels><standard><level filename="level1"/></standard><bonus><level filename="level2"/></bonus></levels>';
const LIST_WITH_MAP = LEVEL_LIST.replace("</bonus>", `<level filename="${FIRST_MAP_NAME}"/></bonus>`);
const BACKUP_NAME = "mapping.xml.edge-mod-tool-backup";
const firstMap = { name: FIRST_MAP_NAME, level: createFirstMap(), section: "bonus" } as const;
const isGameRunning = async () => false;
const copyOnly = { allowOriginalGame: false, isGameRunning };
const originalAllowed = { allowOriginalGame: true, isGameRunning };

let folder = "";
let gameFolder = "";
let listPath = "";

async function listFiles(): Promise<string[]> {
  return (await readdir(gameFolder, { recursive: true })).sort();
}

beforeEach(async () => {
  folder = await mkdtemp(join(tmpdir(), "edge-mod-tool-"));
  gameFolder = join(folder, "game");
  listPath = join(gameFolder, "levels", "mapping.xml");
  await mkdir(join(gameFolder, "levels"), { recursive: true });
  await mkdir(join(gameFolder, "models"));
  await writeFile(listPath, LEVEL_LIST);
});

afterEach(async () => {
  await rm(folder, { recursive: true });
});

test("a level installs into a copy, even twice, and leaves the original game alone", async () => {
  const filesBefore = await listFiles();
  const copyFolder = join(folder, "copy");
  await createGameCopy(gameFolder, copyFolder);
  await installMap(copyFolder, firstMap, copyOnly);
  await installMap(copyFolder, firstMap, copyOnly);

  assert.equal(await readFile(join(copyFolder, "levels", "mapping.xml"), "latin1"), LIST_WITH_MAP);
  assert.deepEqual(await loadLevelFile(join(copyFolder, "levels", `${FIRST_MAP_NAME}.bin`)), firstMap.level);
  assert.equal((await readInstalledMaps(copyFolder)).length, 1);
  assert.deepEqual(await listFiles(), filesBefore);
  assert.equal(await readFile(listPath, "latin1"), LEVEL_LIST);
  await assert.rejects(createGameCopy(gameFolder, copyFolder), /already exists/);
});

test("the original game is only changed when allowed, and never while running", async () => {
  const filesBefore = await listFiles();
  const running = { allowOriginalGame: true, isGameRunning: async () => true };
  await assert.rejects(installMap(gameFolder, firstMap, copyOnly), /will not be changed/);
  await assert.rejects(installMap(gameFolder, firstMap, running), /The game is running/);
  assert.deepEqual(await listFiles(), filesBefore);
});

test("uninstalling from the original game leaves only the list backup", async () => {
  const filesBefore = await listFiles();
  await installMap(gameFolder, firstMap, originalAllowed);
  assert.equal(await readFile(listPath, "latin1"), LIST_WITH_MAP);
  assert.equal(await readFile(join(gameFolder, "levels", BACKUP_NAME), "latin1"), LEVEL_LIST);

  await uninstallMap(gameFolder, FIRST_MAP_NAME, originalAllowed);
  assert.equal(await readFile(listPath, "latin1"), LEVEL_LIST);
  assert.deepEqual(await listFiles(), [...filesBefore, join("levels", BACKUP_NAME)].sort());
});

test("reinstalling works after Steam restores the list, and refreshes the backup", async () => {
  await installMap(gameFolder, firstMap, originalAllowed);
  const updatedList = LEVEL_LIST.replace("level2", "level3");
  await writeFile(listPath, updatedList);
  await installMap(gameFolder, firstMap, originalAllowed);
  assert.equal(await readFile(join(gameFolder, "levels", BACKUP_NAME), "latin1"), updatedList);
  assert.match(await readFile(listPath, "latin1"), new RegExp(FIRST_MAP_NAME));
});

test("the backup stays original when a second level is added", async () => {
  await installMap(gameFolder, firstMap, originalAllowed);
  const secondMap = { ...firstMap, name: "custom_second", level: { ...firstMap.level, id: 9002 } };
  await installMap(gameFolder, secondMap, originalAllowed);
  assert.equal(await readFile(join(gameFolder, "levels", BACKUP_NAME), "latin1"), LEVEL_LIST);

  await uninstallMap(gameFolder, FIRST_MAP_NAME, originalAllowed);
  assert.deepEqual(await readInstalledMaps(gameFolder), [{ name: "custom_second", levelId: 9002 }]);
  assert.ok(existsSync(join(gameFolder, "levels", "custom_second.bin")));
});

test("files and levels that are not ours are refused", async () => {
  const foreignPath = join(gameFolder, "levels", `${FIRST_MAP_NAME}.bin`);
  await writeFile(foreignPath, "someone else's level");
  await assert.rejects(installMap(gameFolder, firstMap, originalAllowed), /not installed by this tool/);
  await assert.rejects(uninstallMap(gameFolder, FIRST_MAP_NAME, originalAllowed), /not installed by this tool/);
  assert.equal(await readFile(foreignPath, "utf8"), "someone else's level");
  assert.equal(await readFile(listPath, "latin1"), LEVEL_LIST);

  const official = { ...firstMap, name: "level201" };
  await assert.rejects(installMap(gameFolder, official, originalAllowed), /official level/);
  assert.deepEqual(await readInstalledMaps(gameFolder), []);
});

test("two levels cannot share a level ID", async () => {
  await installMap(gameFolder, firstMap, originalAllowed);
  await assert.rejects(installMap(gameFolder, { ...firstMap, name: "custom_other" }, originalAllowed), /already used/);
});

test("names that could break the list or leave the folder are refused", async () => {
  assert.throws(() => addLevelToList(LEVEL_LIST, 'a"/>', "bonus"), RangeError);
  await writeFile(join(gameFolder, "edge-mod-tool-maps.json"), '[{"name":"../edge","levelId":1}]');
  await assert.rejects(uninstallMap(gameFolder, "custom_other", originalAllowed), RangeError);
});
