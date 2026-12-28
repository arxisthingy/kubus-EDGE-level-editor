/**
 * Purpose: read which levels the game lists, and the ones among its bonus levels. This module never writes.
 * State: none.
 * Public API: readListedLevels, loadBonusLevels, getLevelPath, ListedLevel, NamedLevel.
 */
import { getAttribute, readXml } from "../edgetool/xmlReader.ts";
import { loadLevelFile } from "../files/levelFile.ts";
import type { Level } from "../level/levelTypes.ts";
import { exists, readBytes } from "../system/computer.ts";
import { joinPath } from "../system/paths.ts";
import { decodeLatin1 } from "../system/text.ts";

const LIST_PATH = "levels/mapping.xml";
const BONUS_SECTION = "bonus";

export type ListedLevel = { name: string; section: string };
export type NamedLevel = { name: string; level: Level };

export function getLevelPath(gameFolder: string, name: string): string {
  return joinPath(gameFolder, "levels", `${name}.bin`);
}

/** In the game's order. */
export async function readListedLevels(gameFolder: string): Promise<ListedLevel[]> {
  const list = readXml(decodeLatin1(await readBytes(joinPath(gameFolder, LIST_PATH))));
  return list.children.flatMap((section) =>
    section.children.flatMap((entry) => {
      const name = getAttribute(entry, "filename");
      return name ? [{ name, section: section.name }] : [];
    }),
  );
}

async function loadListedLevel(gameFolder: string, name: string): Promise<NamedLevel[]> {
  try {
    return [{ name, level: await loadLevelFile(getLevelPath(gameFolder, name)) }];
  } catch (error) {
    // Other tools can leave a broken level in the list. The rest is still useful.
    console.warn(`${name} could not be read`, error);
    return [];
  }
}

export async function loadBonusLevels(gameFolder: string): Promise<NamedLevel[]> {
  if (!(await exists(joinPath(gameFolder, LIST_PATH)))) {
    return [];
  }
  const names = (await readListedLevels(gameFolder)).filter(({ section }) => section.toLowerCase() === BONUS_SECTION).map(({ name }) => name);
  return (await Promise.all(names.map((name) => loadListedLevel(gameFolder, name)))).flat();
}
