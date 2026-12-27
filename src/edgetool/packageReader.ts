/**
 * Purpose: read the files inside an EdgeTool package (.edgemod), which is a 7z or zip archive.
 * State: none.
 * Public API: readPackage, PackedFile, PackageContents.
 */
import { extractArchive, listArchive } from "../system/computer.ts";
import { getExtension } from "../system/paths.ts";
import { decodeText } from "../system/text.ts";

const MAP_EXTENSIONS: readonly string[] = [".bin", ".xml", ".png"];

const TAR_BLOCK_BYTES = 512;
const TAR_NAME = { start: 0, end: 100 };
const TAR_SIZE = { start: 124, end: 136 };
const TAR_TYPE_OFFSET = 156;
const TAR_FOLDER = { start: 345, end: 500 };
const TAR_FILE_TYPES = ["0", "\0"];

export type PackedFile = { path: string; bytes: Uint8Array };
export type PackageContents = { files: PackedFile[]; otherFileCount: number };

function readTarText(header: Uint8Array, { start, end }: { start: number; end: number }): string {
  const [text = ""] = decodeText(header.subarray(start, end)).split("\0");
  return text;
}

function readTar(archive: Uint8Array): PackedFile[] {
  const files: PackedFile[] = [];
  let offset = 0;
  while (offset + TAR_BLOCK_BYTES <= archive.length && archive[offset] !== 0) {
    const header = archive.subarray(offset, offset + TAR_BLOCK_BYTES);
    const size = Number.parseInt(readTarText(header, TAR_SIZE), 8);
    if (!(size >= 0)) {
      throw new Error("The package could not be read");
    }
    const start = offset + TAR_BLOCK_BYTES;
    if (TAR_FILE_TYPES.includes(String.fromCharCode(header[TAR_TYPE_OFFSET]!))) {
      const folder = readTarText(header, TAR_FOLDER);
      const path = [folder, readTarText(header, TAR_NAME)].filter(Boolean).join("/");
      files.push({ path, bytes: archive.subarray(start, start + size) });
    }
    offset = start + Math.ceil(size / TAR_BLOCK_BYTES) * TAR_BLOCK_BYTES;
  }
  return files;
}

async function readArchive(archive: Uint8Array): Promise<PackageContents> {
  const paths = decodeText(await listArchive(archive)).split(/\r?\n/).filter((name) => name !== "" && !name.endsWith("/"));
  const otherFileCount = paths.filter((name) => !MAP_EXTENSIONS.includes(getExtension(name))).length;
  if (otherFileCount === paths.length) {
    return { files: [], otherFileCount };
  }
  return { files: readTar(await extractArchive(archive, MAP_EXTENSIONS.map((extension) => `*${extension}`))), otherFileCount };
}

export async function readPackage(bytes: Uint8Array): Promise<PackageContents> {
  try {
    return await readArchive(bytes);
  } catch (cause) {
    if ((cause as { code?: unknown }).code === "ENOENT") {
      throw new Error("Reading packages needs bsdtar. Install it first. On Debian and Ubuntu it is in libarchive-tools.", { cause });
    }
    throw new Error("The package could not be unpacked. It may be damaged or too large.", { cause });
  }
}
