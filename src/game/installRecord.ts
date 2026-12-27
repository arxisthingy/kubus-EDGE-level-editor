/**
 * Purpose: remember which maps this tool put into a game folder.
 * State: one JSON file per game folder. Only this module reads or writes it.
 * Public API: readInstalledMaps, writeInstalledMaps, InstalledMap.
 */
import { exists, readBytes, removeFile, writeBytes } from "../system/computer.ts";
import { joinPath } from "../system/paths.ts";
import { decodeText, encodeText } from "../system/text.ts";
import { requireLevelName } from "./levelList.ts";

const RECORD_FILE = "edge-mod-tool-maps.json";

export type InstalledMap = { name: string; levelId: number };

function parseInstalledMap(value: unknown): InstalledMap {
  const { name, levelId } = value as Partial<InstalledMap>;
  if (typeof name !== "string" || typeof levelId !== "number") {
    throw new Error(`${RECORD_FILE} is damaged`);
  }
  // Names become file paths that uninstall deletes, so never trust the file.
  requireLevelName(name);
  return { name, levelId };
}

export async function readInstalledMaps(gameFolder: string): Promise<InstalledMap[]> {
  const recordPath = joinPath(gameFolder, RECORD_FILE);
  if (!(await exists(recordPath))) {
    return [];
  }
  const values: unknown = JSON.parse(decodeText(await readBytes(recordPath)));
  if (!Array.isArray(values)) {
    throw new Error(`${RECORD_FILE} is damaged`);
  }
  return values.map(parseInstalledMap);
}

export async function writeInstalledMaps(gameFolder: string, maps: InstalledMap[]): Promise<void> {
  const recordPath = joinPath(gameFolder, RECORD_FILE);
  if (maps.length === 0) {
    await removeFile(recordPath);
    return;
  }
  await writeBytes(recordPath, encodeText(`${JSON.stringify(maps, null, 2)}\n`));
}
