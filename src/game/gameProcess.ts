/**
 * Purpose: find out whether EDGE is running.
 * State: none.
 * Public API: isGameRunning, isGameListed.
 */
import { listPrograms } from "../system/computer.ts";
import { getFileName } from "../system/paths.ts";

/** Proton runs edge.exe on Linux. */
const GAME_PROGRAMS: ReadonlySet<string> = new Set(["edge.exe", "edge.bin.x86", "edge"]);

export function isGameListed(programs: readonly string[]): boolean {
  return programs.some((program) => GAME_PROGRAMS.has(getFileName(program.trim()).toLowerCase()));
}

export async function isGameRunning(): Promise<boolean> {
  return isGameListed(await listPrograms());
}
