/**
 * Purpose: keep small notes about maps as JSON files in one folder.
 * State: the .json files in that folder.
 * Public API: JsonFolder.
 */
import { requireLevelName } from "../game/levelList.ts";
import { exists, listNames, makeFolder, moveFile, readBytes, removeFile, writeBytes } from "../system/computer.ts";
import { joinPath, removeExtension } from "../system/paths.ts";
import { decodeText, encodeText } from "../system/text.ts";

const EXTENSION = ".json";
const TEMPORARY_SUFFIX = ".new";

export class JsonFolder<Content> {
  private readonly folder: string;
  private readonly check: (value: unknown) => Content;

  /** The check throws on invalid content. */
  constructor(folder: string, check: (value: unknown) => Content) {
    this.folder = folder;
    this.check = check;
  }

  async listNames(): Promise<string[]> {
    const fileNames = await listNames(this.folder);
    return fileNames.filter((fileName) => fileName.endsWith(EXTENSION)).map(removeExtension).sort();
  }

  async load(name: string): Promise<Content | null> {
    const path = this.getPath(name);
    if (!(await exists(path))) {
      return null;
    }
    return this.check(JSON.parse(decodeText(await readBytes(path))));
  }

  async save(name: string, value: unknown): Promise<void> {
    const text = JSON.stringify(this.check(value));
    const path = this.getPath(name);
    await makeFolder(this.folder);
    await writeBytes(path + TEMPORARY_SUFFIX, encodeText(text));
    await moveFile(path + TEMPORARY_SUFFIX, path);
  }

  async remove(name: string): Promise<void> {
    await removeFile(this.getPath(name));
  }

  private getPath(name: string): string {
    requireLevelName(name);
    return joinPath(this.folder, name + EXTENSION);
  }
}
