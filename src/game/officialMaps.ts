/**
 * Purpose: read the game's own maps, so they can be the start of new ones. This module never writes.
 * State: none.
 * Public API: listOfficialMaps, loadOfficialMap, OfficialMap.
 */
import { getAttribute, readXml } from "../edgetool/xmlReader.ts";
import { loadLevelFile } from "../files/levelFile.ts";
import type { Level } from "../level/levelTypes.ts";
import { isOfficialLevelFile } from "../level/officialLevels.ts";
import { readBytes } from "../system/computer.ts";
import { joinPath } from "../system/paths.ts";
import { decodeLatin1 } from "../system/text.ts";
import { requireLevelName } from "./levelList.ts";

/** These only show the closing screens. */
const ENDING_PREFIX = "ending_";

export type OfficialMap = { name: string; title: string; section: string };

function isOfficialMap(name: string): boolean {
  return isOfficialLevelFile(`${name}.bin`) && !name.toLowerCase().startsWith(ENDING_PREFIX);
}

function getMapPath(gameFolder: string, name: string): string {
  return joinPath(gameFolder, "levels", `${name}.bin`);
}

/** In the game's order. */
export async function listOfficialMaps(gameFolder: string): Promise<OfficialMap[]> {
  const list = readXml(decodeLatin1(await readBytes(joinPath(gameFolder, "levels/mapping.xml"))));
  const sections = new Map<string, string>();
  for (const section of list.children) {
    for (const entry of section.children) {
      const name = getAttribute(entry, "filename");
      if (name && isOfficialMap(name) && !sections.has(name)) {
        sections.set(name, section.name);
      }
    }
  }
  return Promise.all(
    [...sections].map(async ([name, section]) => {
      const { title } = await loadLevelFile(getMapPath(gameFolder, name));
      return { name, title, section };
    }),
  );
}

export async function loadOfficialMap(gameFolder: string, name: string): Promise<Level> {
  requireLevelName(name);
  if (!isOfficialMap(name)) {
    throw new Error(`${name} is not one of the game's own levels`);
  }
  return loadLevelFile(getMapPath(gameFolder, name));
}
