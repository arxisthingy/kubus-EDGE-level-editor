/**
 * Purpose: keep the user's own maps in one folder.
 * State: the .bin files in that folder.
 * Public API: MapLibrary, MapSummary.
 */
import { loadLevelFile, saveLevelFile } from "../files/levelFile.ts";
import { requireLevelName } from "../game/levelList.ts";
import type { Level } from "../level/levelTypes.ts";
import { listNames, makeFolder } from "../system/computer.ts";
import { joinPath, removeExtension } from "../system/paths.ts";

const MAP_EXTENSION = ".bin";
const FIRST_CUSTOM_ID = 9001;

export type MapSummary = { name: string; title: string; levelId: number };

export class MapLibrary {
  private readonly folder: string;

  constructor(folder: string) {
    this.folder = folder;
  }

  async list(): Promise<MapSummary[]> {
    const fileNames = (await listNames(this.folder)).filter((fileName) => fileName.endsWith(MAP_EXTENSION));
    return Promise.all(
      fileNames.sort().map(async (fileName) => {
        const name = removeExtension(fileName);
        const { title, id } = await this.load(name);
        return { name, title, levelId: id };
      }),
    );
  }

  async load(name: string): Promise<Level> {
    try {
      return await loadLevelFile(this.getPath(name));
    } catch (cause) {
      throw new Error(`Could not open ${name}: ${(cause as Error).message}`, { cause });
    }
  }

  async save(name: string, level: Level, options: { overwrite: boolean }): Promise<void> {
    const path = this.getPath(name);
    const other = (await this.list()).find((map) => map.levelId === level.id && map.name !== name);
    if (other) {
      throw new Error(`Level ID ${level.id} is already used by ${other.name}`);
    }
    await makeFolder(this.folder);
    await saveLevelFile(path, level, options);
  }

  async findFreeLevelId(): Promise<number> {
    const usedIds = (await this.list()).map((map) => map.levelId);
    return Math.max(FIRST_CUSTOM_ID - 1, ...usedIds) + 1;
  }

  private getPath(name: string): string {
    requireLevelName(name);
    return joinPath(this.folder, name + MAP_EXTENSION);
  }
}
