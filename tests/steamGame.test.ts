import assert from "node:assert/strict";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { afterEach, beforeEach, test } from "node:test";
import { isGameListed } from "../src/game/gameProcess.ts";
import { findGame, listSteamFolders } from "../src/game/steamGame.ts";
import { getTarProgram } from "../src/system/computer.ts";
import { getExtension, getFileName, joinPath, removeExtension } from "../src/system/paths.ts";
import { decodeLatin1, encodeLatin1 } from "../src/system/text.ts";

let folder = "";

async function createGame(...path: string[]): Promise<string> {
  const game = joinPath(folder, ...path);
  await mkdir(joinPath(game, "levels"), { recursive: true });
  await mkdir(joinPath(game, "models"));
  await writeFile(joinPath(game, "levels", "mapping.xml"), "<levels/>");
  return game;
}

beforeEach(async () => {
  folder = (await mkdtemp(joinPath(tmpdir(), "steam-game-"))).replaceAll("\\", "/");
});

afterEach(async () => {
  await rm(folder, { recursive: true });
});

test("the game is found in Steam's own folder on Linux and macOS", async () => {
  for (const [platform, steam] of [["linux", ".local/share/Steam"], ["darwin", "Library/Application Support/Steam"]] as const) {
    const game = await createGame(steam, "steamapps/common/EDGE");
    assert.equal(await findGame(listSteamFolders({ platform, home: folder, steamFolder: null, gameFolder: null })), game);
  }
});

test("the game is found in a library on another drive", async () => {
  const steam = joinPath(folder, "Steam");
  const library = joinPath(folder, "Other drive");
  await mkdir(joinPath(steam, "steamapps"), { recursive: true });
  const list = `"libraryfolders"\n{\n\t"0"\n\t{\n\t\t"path"\t\t"${library.replaceAll("\\", "\\\\")}"\n\t}\n}\n`;
  await writeFile(joinPath(steam, "steamapps", "libraryfolders.vdf"), list);
  const usual = joinPath(steam, "steamapps", "common", "EDGE");
  assert.equal(await findGame([steam]), usual);
  const game = await createGame("Other drive", "steamapps", "common", "EDGE");
  assert.equal(await findGame([steam]), game);
});

test("a chosen folder wins, and may hold a Mac app", async () => {
  await createGame("Steam", "steamapps", "common", "EDGE");
  const bundled = await createGame("Mine", "EDGE.app", "Contents", "Resources");
  assert.equal(await findGame([joinPath(folder, "Steam")], joinPath(folder, "Mine")), bundled);
  assert.equal(await findGame([joinPath(folder, "Steam")], joinPath(folder, "Missing")), joinPath(folder, "Missing"));
});

test("a running game is recognized on each system", () => {
  assert.ok(isGameListed(["systemd", "EDGE.bin.x86", ""]));
  assert.ok(isGameListed(["wineserver", "edge.exe"]));
  assert.ok(isGameListed(["/sbin/launchd", "/Users/me/EDGE.app/Contents/MacOS/EDGE"]));
  assert.ok(!isGameListed(["msedge", "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge", "edge-helper"]));
});

test("packages are read with a program that knows 7z", () => {
  assert.equal(getTarProgram("darwin"), "/usr/bin/tar");
  assert.equal(getTarProgram("linux"), "bsdtar");
  assert.match(getTarProgram("win32"), /System32[\\/]tar\.exe$/);
});

test("paths are taken apart with either slash", () => {
  assert.deepEqual([getFileName("a/b\\c.BIN"), getExtension("a.b/c"), getExtension("C.BIN"), removeExtension("a/b.0.png")], ["c.BIN", "", ".bin", "a/b.0"]);
});

test("latin1 text comes back byte for byte", () => {
  const bytes = Uint8Array.from({ length: 256 }, (_, byte) => byte);
  assert.deepEqual(encodeLatin1(decodeLatin1(bytes)), bytes);
});
