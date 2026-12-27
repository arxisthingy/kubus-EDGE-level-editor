/**
 * Purpose: put a map, a picture of it and the best run into one file, and read such a file again.
 * State: none.
 * Public API: writeSharedMap, readSharedMap, encodeBytes, decodeBytes, SharedMap, SHARED_MAP_EXTENSION.
 *
 * These files come from other people. The run is only its keys, so its time is always worked out again and never taken on trust.
 */
import { readLevel } from "../level/levelReader.ts";
import type { Level } from "../level/levelTypes.ts";
import { writeLevel } from "../level/levelWriter.ts";
import { unpackKeys } from "../simulation/runRecord.ts";

export const SHARED_MAP_EXTENSION = ".kubus";
const FORMAT = "kubus-map";
const VERSION = 1;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const PNG_SIZE_OFFSET = 16;
const PNG_HEADER_BYTES = 24;
const MAX_PICTURE_SIDE = 2048;
const MAX_PICTURE_BYTES = 4 * 1024 * 1024;

export type SharedMap = { level: Level; picture: Uint8Array | null; bestKeys: string | null };

export function encodeBytes(bytes: Uint8Array): string {
  let letters = "";
  for (const byte of bytes) {
    letters += String.fromCharCode(byte);
  }
  return btoa(letters);
}

export function decodeBytes(text: string): Uint8Array {
  return Uint8Array.from(atob(text), (letter) => letter.charCodeAt(0));
}

export function writeSharedMap({ level, picture, bestKeys }: SharedMap): string {
  const content: Record<string, unknown> = { format: FORMAT, version: VERSION, title: level.title, level: encodeBytes(writeLevel(level)) };
  if (picture) {
    content["picture"] = encodeBytes(picture);
  }
  if (bestKeys !== null) {
    content["bestRun"] = bestKeys;
  }
  return JSON.stringify(content, null, 1);
}

/** A picture with a huge size could fill the memory when it is shown. */
function isUsablePicture(bytes: Uint8Array): boolean {
  if (bytes.length < PNG_HEADER_BYTES || bytes.length > MAX_PICTURE_BYTES || PNG_SIGNATURE.some((byte, index) => bytes[index] !== byte)) {
    return false;
  }
  const header = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const sides = [header.getUint32(PNG_SIZE_OFFSET), header.getUint32(PNG_SIZE_OFFSET + 4)];
  return sides.every((side) => side > 0 && side <= MAX_PICTURE_SIDE);
}

function parseContent(bytes: Uint8Array): Record<string, unknown> {
  let content: unknown;
  try {
    content = JSON.parse(new TextDecoder().decode(bytes));
  } catch (cause) {
    throw new Error("This is not a shared level, or it is damaged", { cause });
  }
  if (typeof content !== "object" || content === null || !("format" in content) || content.format !== FORMAT) {
    throw new Error("This is not a shared level");
  }
  return content as Record<string, unknown>;
}

function readPicture(value: unknown, notes: string[]): Uint8Array | null {
  if (typeof value !== "string") {
    return null;
  }
  try {
    const picture = decodeBytes(value);
    if (isUsablePicture(picture)) {
      return picture;
    }
  } catch {
    // Unusable.
  }
  notes.push("its picture cannot be shown");
  return null;
}

function readKeys(value: unknown, notes: string[]): string | null {
  if (typeof value !== "string") {
    return null;
  }
  try {
    unpackKeys(value);
    return value;
  } catch (error) {
    notes.push(`its best run was left out. ${(error as Error).message}`);
    return null;
  }
}

/** Skips a picture or run that cannot be used, and says so in the notes. */
export function readSharedMap(bytes: Uint8Array): SharedMap & { notes: string[] } {
  const content = parseContent(bytes);
  if (content["version"] !== VERSION) {
    throw new Error("This level was shared by a newer version of Kubus");
  }
  if (typeof content["level"] !== "string") {
    throw new Error("There is no level in this file");
  }
  const notes: string[] = [];
  return {
    level: readLevel(decodeBytes(content["level"])),
    picture: readPicture(content["picture"], notes),
    bestKeys: readKeys(content["bestRun"], notes),
    notes,
  };
}
