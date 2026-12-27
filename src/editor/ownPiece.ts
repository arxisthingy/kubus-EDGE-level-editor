/**
 * Purpose: check a piece the user kept, before it is written down or put into a map.
 * State: none.
 * Public API: readOwnPiece, OwnPiece, MAX_PIECE_NAME_LENGTH.
 */
import { createEmptyLevel } from "../level/createLevel.ts";
import { writeLevel } from "../level/levelWriter.ts";
import { pasteClip } from "./clip.ts";
import type { Clip } from "./clip.ts";
import { MIN_MAP_SIDE } from "./mapEditing.ts";

export const MAX_PIECE_NAME_LENGTH = 40;
const ORIGIN = { x: 0, y: 0, z: 0 };

export type OwnPiece = { name: string; clip: Clip };

/** Writing it in an empty map finds anything missing or out of range. */
function requireUsableClip(clip: Clip): void {
  const { x: width, y: length, z: height } = clip.size;
  const size = { width: Math.max(width, MIN_MAP_SIDE), length: Math.max(length, MIN_MAP_SIDE), height };
  const level = createEmptyLevel({ id: 0, title: "", size, spawnPoint: ORIGIN, exitPoint: ORIGIN });
  pasteClip(level, clip, ORIGIN);
  writeLevel(level);
}

export function readOwnPiece(value: unknown): OwnPiece {
  const { name, clip } = value as OwnPiece;
  if (typeof name !== "string" || name.trim() === "" || name.length > MAX_PIECE_NAME_LENGTH) {
    throw new Error(`A piece needs a name of at most ${MAX_PIECE_NAME_LENGTH} letters`);
  }
  try {
    requireUsableClip(clip);
  } catch (cause) {
    throw new Error(`The piece ${name} is damaged`, { cause });
  }
  return { name: name.trim(), clip };
}
