/**
 * Purpose: read the game's own maps, so they can be the start of new ones. This module never writes.
 * State: none.
 * Public API: listOfficialMaps, loadOfficialMap, OfficialMap.
 */
import { loadLevelFile } from "../files/levelFile.ts";
import type { Level } from "../level/levelTypes.ts";
import { isOfficialLevelFile } from "../level/officialLevels.ts";
import { getLevelPath, readListedLevels } from "./gameLevels.ts";
import { requireLevelName } from "./levelList.ts";

/** These only show the closing screens. */
const ENDING_PREFIX = "ending_";

export type OfficialMap = { name: string; title: string; section: string };

function isOfficialMap(name: string): boolean {
  return isOfficialLevelFile(`${name}.bin`) && !name.toLowerCase().startsWith(ENDING_PREFIX);
}

/** In the game's order. */
export async function listOfficialMaps(gameFolder: string): Promise<OfficialMap[]> {
  const sections = new Map<string, string>();
  for (const { name, section } of await readListedLevels(gameFolder)) {
    if (isOfficialMap(name) && !sections.has(name)) {
      sections.set(name, section);
    }
  }
  return Promise.all(
    [...sections].map(async ([name, section]) => {
      const { title } = await loadLevelFile(getLevelPath(gameFolder, name));
      return { name, title, section };
    }),
  );
}

export async function loadOfficialMap(gameFolder: string, name: string): Promise<Level> {
  requireLevelName(name);
  if (!isOfficialMap(name)) {
    throw new Error(`${name} is not one of the game's own levels`);
  }
  return loadLevelFile(getLevelPath(gameFolder, name));
}
