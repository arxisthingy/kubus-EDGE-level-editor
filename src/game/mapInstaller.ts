/**
 * Purpose: install custom maps into a game folder and take them out again.
 * State: none here. What is installed is kept by installRecord.
 * Public API: installMap, uninstallMap, CustomMap, InstallOptions.
 */
import { saveLevelFile } from "../files/levelFile.ts";
import type { Level } from "../level/levelTypes.ts";
import { writeLevel } from "../level/levelWriter.ts";
import { isOfficialLevelFile } from "../level/officialLevels.ts";
import { hashAsset, hashToHex, MODELS_NAMESPACE } from "../model/assetHash.ts";
import { createLevelModel } from "../model/levelModel.ts";
import { writeModel } from "../model/modelWriter.ts";
import { copyFile, exists, moveFile, readBytes, removeFile, writeBytes } from "../system/computer.ts";
import { joinPath } from "../system/paths.ts";
import { decodeLatin1, encodeLatin1 } from "../system/text.ts";
import { isGameCopy, isGameFolder } from "./gameCopy.ts";
import { isGameRunning } from "./gameProcess.ts";
import { readInstalledMaps, writeInstalledMaps } from "./installRecord.ts";
import type { InstalledMap } from "./installRecord.ts";
import { addLevelToList, isLevelListed, removeLevelFromList, requireLevelName } from "./levelList.ts";
import type { LevelSection } from "./levelList.ts";

const BACKUP_SUFFIX = ".edge-mod-tool-backup";
const TEMPORARY_SUFFIX = ".edge-mod-tool-new";

export type CustomMap = { name: string; level: Level; section: LevelSection };

export type InstallOptions = {
  /** Must be true to change the original game. */
  allowOriginalGame: boolean;
  isGameRunning?: () => Promise<boolean>;
};

/** The list declares iso-8859-1, so reading it as anything else could damage names. */
async function readList(listPath: string): Promise<string> {
  return decodeLatin1(await readBytes(listPath));
}

type MapFiles = { levelPath: string; modelPath: string };

function getListPath(gameFolder: string): string {
  return joinPath(gameFolder, "levels", "mapping.xml");
}

function getMapFiles(gameFolder: string, mapName: string): MapFiles {
  const modelFileName = `${hashToHex(hashAsset(mapName, MODELS_NAMESPACE))}.eso`;
  return {
    levelPath: joinPath(gameFolder, "levels", `${mapName}.bin`),
    modelPath: joinPath(gameFolder, "models", modelFileName),
  };
}

async function requireChangeableFolder(gameFolder: string, options: InstallOptions): Promise<void> {
  if (!(await isGameFolder(gameFolder))) {
    throw new Error(`${gameFolder} is not a folder of the game`);
  }
  if (!options.allowOriginalGame && !(await isGameCopy(gameFolder))) {
    throw new Error(`${gameFolder} is not a copy made by this tool, so it will not be changed`);
  }
  const checkRunning = options.isGameRunning ?? isGameRunning;
  if (await checkRunning()) {
    throw new Error("The game is running. Close it first.");
  }
}

function requireFreeLevelId(map: CustomMap, installedMaps: InstalledMap[]): void {
  const other = installedMaps.find((installed) => installed.levelId === map.level.id && installed.name !== map.name);
  if (other) {
    throw new Error(`Level ID ${map.level.id} is already used by ${other.name}. They would share one record.`);
  }
}

/** Never replaces somebody else's file, unless the content is the same. */
async function requireOwnFile(path: string, newBytes: Uint8Array, isRecorded: boolean): Promise<void> {
  if (isRecorded || !(await exists(path))) {
    return;
  }
  const existingBytes = await readBytes(path);
  if (existingBytes.length !== newBytes.length || existingBytes.some((byte, index) => byte !== newBytes[index])) {
    throw new Error(`${path} already exists and was not installed by this tool`);
  }
}

async function replaceList(listPath: string, listXml: string): Promise<void> {
  const temporaryPath = listPath + TEMPORARY_SUFFIX;
  await writeBytes(temporaryPath, encodeLatin1(listXml));
  await moveFile(temporaryPath, listPath);
}

/** Skips lists with custom maps, so the backup always holds the original. */
async function backUpOriginalList(listPath: string, listXml: string, mapNames: string[]): Promise<void> {
  const hasCustomMap = mapNames.some((mapName) => isLevelListed(listXml, mapName));
  if (!hasCustomMap) {
    await copyFile(listPath, listPath + BACKUP_SUFFIX);
  }
}

export async function installMap(gameFolder: string, map: CustomMap, options: InstallOptions): Promise<void> {
  requireLevelName(map.name);
  await requireChangeableFolder(gameFolder, options);
  const installedMaps = await readInstalledMaps(gameFolder);
  requireFreeLevelId(map, installedMaps);

  const { levelPath, modelPath } = getMapFiles(gameFolder, map.name);
  const modelBytes = writeModel(createLevelModel(map.level, map.name));
  const isRecorded = installedMaps.some((installed) => installed.name === map.name);
  await requireOwnFile(levelPath, writeLevel(map.level), isRecorded);
  await requireOwnFile(modelPath, modelBytes, isRecorded);

  const listPath = getListPath(gameFolder);
  const listXml = await readList(listPath);
  const updatedList = addLevelToList(listXml, map.name, map.section);
  const otherMaps = installedMaps.filter((installed) => installed.name !== map.name);
  await backUpOriginalList(listPath, listXml, [map.name, ...otherMaps.map((installed) => installed.name)]);

  await saveLevelFile(levelPath, map.level, { overwrite: true });
  // Recorded before the model, so an interrupted install can still be uninstalled.
  await writeInstalledMaps(gameFolder, [...otherMaps, { name: map.name, levelId: map.level.id }]);
  await writeBytes(modelPath, modelBytes);
  // Listed last, so the game never lists a map whose files are missing.
  await replaceList(listPath, updatedList);
}

export async function uninstallMap(gameFolder: string, mapName: string, options: InstallOptions): Promise<void> {
  requireLevelName(mapName);
  await requireChangeableFolder(gameFolder, options);
  const installedMaps = await readInstalledMaps(gameFolder);
  const isRecorded = installedMaps.some((installed) => installed.name === mapName);
  if (!isRecorded || isOfficialLevelFile(`${mapName}.bin`)) {
    throw new Error(`${mapName} was not installed by this tool`);
  }

  const listPath = getListPath(gameFolder);
  const listXml = await readList(listPath);
  await replaceList(listPath, removeLevelFromList(listXml, mapName));
  const { levelPath, modelPath } = getMapFiles(gameFolder, mapName);
  await removeFile(levelPath);
  await removeFile(modelPath);
  await writeInstalledMaps(gameFolder, installedMaps.filter((installed) => installed.name !== mapName));
}
