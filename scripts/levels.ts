/**
 * Purpose: command line for copying the game and installing maps.
 * State: none.
 * Public API: none. Run without arguments to see the usage.
 */
import { resolve } from "node:path";
import { createGameCopy } from "../src/game/gameCopy.ts";
import { readInstalledMaps } from "../src/game/installRecord.ts";
import { installMap, uninstallMap } from "../src/game/mapInstaller.ts";
import type { CustomMap } from "../src/game/mapInstaller.ts";
import { STEAM_GAME_FOLDER } from "../src/game/steamGame.ts";
import { MapLibrary } from "../src/service/mapLibrary.ts";

const MAPS_FOLDER = resolve(import.meta.dirname, "..", "maps");
const STEAM_TARGET = "steam";
const USAGE = `Usage: node scripts/levels.ts <command>
  copy <new folder>               copy the Steam game for testing
  install <steam | folder> <level name>
  uninstall <steam | folder> <level name>
  list <steam | folder>           show the levels this tool installed`;

type Target = { folder: string; allowOriginalGame: boolean };

function parseTarget(target: string): Target {
  if (target === STEAM_TARGET) {
    return { folder: STEAM_GAME_FOLDER, allowOriginalGame: true };
  }
  return { folder: resolve(target), allowOriginalGame: false };
}

async function copyGame(folder: string): Promise<void> {
  await createGameCopy(STEAM_GAME_FOLDER, resolve(folder));
  console.log(`Copied the game to ${resolve(folder)}`);
}

async function install(target: string, mapName: string): Promise<void> {
  const { folder, allowOriginalGame } = parseTarget(target);
  const map: CustomMap = { name: mapName, level: await new MapLibrary(MAPS_FOLDER).load(mapName), section: "bonus" };
  await installMap(folder, map, { allowOriginalGame });
  console.log(`Installed ${map.name} in ${folder}`);
}

async function uninstall(target: string, mapName: string): Promise<void> {
  const { folder, allowOriginalGame } = parseTarget(target);
  await uninstallMap(folder, mapName, { allowOriginalGame });
  console.log(`Removed ${mapName} from ${folder}`);
}

async function list(target: string): Promise<void> {
  const { folder } = parseTarget(target);
  const installedMaps = await readInstalledMaps(folder);
  console.log(`${installedMaps.length} custom levels in ${folder}`);
  for (const { name, levelId } of installedMaps) {
    console.log(`  ${name} (ID ${levelId})`);
  }
}

async function run(command?: string, target?: string, mapName?: string): Promise<void> {
  if (command === "copy" && target) {
    return copyGame(target);
  }
  if (command === "install" && target && mapName) {
    return install(target, mapName);
  }
  if (command === "uninstall" && target && mapName) {
    return uninstall(target, mapName);
  }
  if (command === "list" && target) {
    return list(target);
  }
  throw new Error(USAGE);
}

try {
  await run(...process.argv.slice(2));
} catch (error) {
  console.error((error as Error).message);
  process.exitCode = 1;
}
