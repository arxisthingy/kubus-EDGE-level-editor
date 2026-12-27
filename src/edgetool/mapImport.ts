/**
 * Purpose: find the maps in files made with EdgeTool, or shared from this editor.
 * State: none.
 * Public API: importMaps, ImportResult, ImportedMap.
 */
import { readLevel } from "../level/levelReader.ts";
import type { Level } from "../level/levelTypes.ts";
import { readDecompiledLevel } from "./decompiledLevel.ts";
import { readPackage } from "./packageReader.ts";
import type { PackedFile } from "./packageReader.ts";
import { readSharedMap, SHARED_MAP_EXTENSION } from "../share/sharedMap.ts";
import { getExtension, getFileName, removeExtension } from "../system/paths.ts";
import { decodeText } from "../system/text.ts";
import { readRedImage } from "./pngReader.ts";
import { readXml } from "./xmlReader.ts";

const PACKAGE_EXTENSIONS = new Set([".edgemod", ".7z", ".zip"]);
const LEVELS_FOLDER = /(^|\/)levels\//i;
const LEVEL_ELEMENT = "level";

export type ImportedMap = { fileName: string; level: Level; notes: string[]; picture: Uint8Array | null; bestKeys: string | null };
export type ImportResult = { maps: ImportedMap[]; problems: string[] };

type FileIndex = Map<string, PackedFile>;

function readCompiled(file: PackedFile): ImportedMap {
  return { fileName: getFileName(removeExtension(file.path)), level: readLevel(file.bytes), notes: [], picture: null, bestKeys: null };
}

function readShared(file: PackedFile): ImportedMap {
  return { fileName: getFileName(removeExtension(file.path)), ...readSharedMap(file.bytes) };
}

/** Packages can hold other XML files, such as a description. */
function readDecompiled(file: PackedFile, index: FileIndex): ImportedMap | null {
  const element = readXml(decodeText(file.bytes));
  if (element.name.toLowerCase() !== LEVEL_ELEMENT) {
    return null;
  }
  const path = removeExtension(file.path);
  const { level, notes } = readDecompiledLevel(element, (suffix) => {
    const image = index.get((path + suffix).toLowerCase());
    if (!image) {
      return null;
    }
    return readRedImage(image.bytes);
  });
  return { fileName: getFileName(path), level, notes, picture: null, bestKeys: null };
}

function readMapFile(file: PackedFile, index: FileIndex): ImportedMap | null {
  if (getExtension(file.path) === ".bin") {
    return readCompiled(file);
  }
  if (getExtension(file.path) === SHARED_MAP_EXTENSION) {
    return readShared(file);
  }
  return readDecompiled(file, index);
}

function readMapFiles(files: readonly PackedFile[], result: ImportResult): void {
  const index: FileIndex = new Map(files.map((file) => [file.path.toLowerCase(), file]));
  for (const file of files) {
    const extension = getExtension(file.path);
    // Skip the sources of a map that is also there compiled.
    const isSource = extension === ".xml" && !index.has(`${removeExtension(file.path)}.bin`.toLowerCase());
    if (extension !== ".bin" && extension !== SHARED_MAP_EXTENSION && !isSource) {
      continue;
    }
    try {
      const map = readMapFile(file, index);
      if (map) {
        result.maps.push(map);
      }
    } catch (error) {
      result.problems.push(`${getFileName(file.path)}: ${(error as Error).message}`);
    }
  }
}

async function readPackedMaps(file: PackedFile, result: ImportResult): Promise<void> {
  const { files, otherFileCount } = await readPackage(file.bytes);
  const mapFiles = files.filter(({ path }) => LEVELS_FOLDER.test(path) || getExtension(path) !== ".bin");
  const mapCount = result.maps.length;
  readMapFiles(mapFiles, result);
  if (result.maps.length === mapCount) {
    result.problems.push(`${file.path}: no levels found in this package`);
  } else if (otherFileCount > 0) {
    result.problems.push(`${file.path}: only its levels are imported, not its ${otherFileCount} other files such as looks and sounds`);
  }
}

export async function importMaps(files: readonly PackedFile[]): Promise<ImportResult> {
  const result: ImportResult = { maps: [], problems: [] };
  const packages = files.filter(({ path }) => PACKAGE_EXTENSIONS.has(getExtension(path)));
  readMapFiles(files.filter((file) => !packages.includes(file)), result);
  for (const file of packages) {
    try {
      await readPackedMaps(file, result);
    } catch (error) {
      result.problems.push(`${file.path}: ${(error as Error).message}`);
    }
  }
  if (result.maps.length === 0 && result.problems.length === 0) {
    result.problems.push("There are no levels in these files. Block images need the level's .xml file next to them.");
  }
  return result;
}
