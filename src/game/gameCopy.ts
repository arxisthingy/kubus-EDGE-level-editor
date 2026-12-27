/**
 * Purpose: make a separate copy of EDGE for testing maps.
 * State: a marker file in each copy.
 * Public API: createGameCopy, isGameCopy, isGameFolder.
 */
import { copyFolder, exists, writeBytes } from "../system/computer.ts";
import { joinPath } from "../system/paths.ts";
import { encodeText } from "../system/text.ts";

const COPY_MARKER = "edge-mod-tool-copy.txt";
const COPY_MARKER_TEXT = "This is a modded copy of EDGE made by EDGE Mod Tool.\n";
const STEAM_APP_ID = "38740";

/** The program has another name on each system, the level list does not. */
export async function isGameFolder(folder: string): Promise<boolean> {
  return (await exists(joinPath(folder, "levels/mapping.xml"))) && exists(joinPath(folder, "models"));
}

export async function isGameCopy(folder: string): Promise<boolean> {
  return (await isGameFolder(folder)) && exists(joinPath(folder, COPY_MARKER));
}

export async function createGameCopy(sourceFolder: string, targetFolder: string): Promise<void> {
  if (!(await isGameFolder(sourceFolder))) {
    throw new Error(`${sourceFolder} does not contain EDGE`);
  }
  if (await exists(targetFolder)) {
    throw new Error(`${targetFolder} already exists`);
  }
  await copyFolder(sourceFolder, targetFolder);
  // Without this file Steam does not know which game a copy outside its library is.
  await writeBytes(joinPath(targetFolder, "steam_appid.txt"), encodeText(STEAM_APP_ID));
  // Written last, so an interrupted copy is never treated as usable.
  await writeBytes(joinPath(targetFolder, COPY_MARKER), encodeText(COPY_MARKER_TEXT));
}
