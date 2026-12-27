/**
 * Purpose: load and save level files on disk without touching official maps.
 * State: none.
 * Public API: loadLevelFile, saveLevelFile, OfficialLevelError.
 */
import { readLevel } from "../level/levelReader.ts";
import type { Level } from "../level/levelTypes.ts";
import { writeLevel } from "../level/levelWriter.ts";
import { isOfficialLevelFile, isOfficialLevelId } from "../level/officialLevels.ts";
import { moveFile, readBytes, writeBytes } from "../system/computer.ts";
import { getFileName } from "../system/paths.ts";

const TEMPORARY_SUFFIX = ".new";

export type SaveOptions = { overwrite: boolean };

export class OfficialLevelError extends Error {
  override name = "OfficialLevelError";
}

function requireCustomLevel(path: string, level: Level): void {
  const fileName = getFileName(path);
  if (isOfficialLevelFile(fileName)) {
    throw new OfficialLevelError(`${fileName} is an official level. Save under a different file name.`);
  }
  if (isOfficialLevelId(level.id)) {
    throw new OfficialLevelError(`Level ID ${level.id} belongs to an official level. Choose a different ID.`);
  }
}

export async function loadLevelFile(path: string): Promise<Level> {
  return readLevel(await readBytes(path));
}

export async function saveLevelFile(path: string, level: Level, options: SaveOptions = { overwrite: false }): Promise<void> {
  requireCustomLevel(path, level);
  const bytes = writeLevel(level);
  if (!options.overwrite) {
    await writeBytes(path, bytes, { isNew: true });
    return;
  }
  // Replacing in one step keeps the old map intact if writing fails halfway.
  const temporaryPath = `${path}${TEMPORARY_SUFFIX}`;
  await writeBytes(temporaryPath, bytes);
  await moveFile(temporaryPath, path);
}
