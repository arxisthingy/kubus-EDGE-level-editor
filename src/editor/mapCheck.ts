/**
 * Purpose: find problems that would make a map unplayable or odd.
 * State: none.
 * Public API: checkMap, findLanding, MapProblem.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import { checkElements } from "./elementCheck.ts";
import { isBlockAt } from "./mapCells.ts";
import { MapSupport } from "./mapSupport.ts";

export type MapProblem = { isBlocking: boolean; message: string };

const EXIT_RADIUS = 1;
const LOWEST_LANDING = 1;

/** Null when the cube falls out of the map. */
export function findLanding(level: Level, support = new MapSupport(level)): Vector | null {
  const { x, y, z } = level.spawnPoint;
  for (let height = z; height >= LOWEST_LANDING; height--) {
    if (support.isSupported({ x, y, z: height })) {
      return { x, y, z: height };
    }
  }
  return null;
}

function isExitSupported(level: Level, support: MapSupport): boolean {
  const { exitPoint } = level;
  for (let y = exitPoint.y - EXIT_RADIUS; y <= exitPoint.y + EXIT_RADIUS; y++) {
    for (let x = exitPoint.x - EXIT_RADIUS; x <= exitPoint.x + EXIT_RADIUS; x++) {
      if (!support.isSupported({ x, y, z: exitPoint.z })) {
        return false;
      }
    }
  }
  return true;
}

function describeFloatingPrisms(count: number): string {
  if (count === 1) {
    return "1 prism has nothing under it.";
  }
  return `${count} prisms have nothing under them.`;
}

export function checkMap(level: Level): MapProblem[] {
  const problems: MapProblem[] = [];
  const support = new MapSupport(level);
  if (level.title.trim() === "") {
    problems.push({ isBlocking: true, message: "The level needs a title." });
  }
  if (!findLanding(level, support)) {
    problems.push({ isBlocking: true, message: "The cube has nothing to land on. Put blocks under the start or move it." });
  }
  if (isBlockAt(level, level.exitPoint)) {
    problems.push({ isBlocking: true, message: "The exit is inside a block. Place it again on top." });
  } else if (!support.isSupported(level.exitPoint)) {
    problems.push({ isBlocking: true, message: "The exit has nothing under its center." });
  } else if (!isExitSupported(level, support)) {
    problems.push({ isBlocking: false, message: "Part of the 3x3 exit hangs over the edge." });
  }
  const floatingPrisms = level.prisms.filter((prism) => !support.isSupported(prism.position));
  if (floatingPrisms.length > 0) {
    problems.push({ isBlocking: false, message: describeFloatingPrisms(floatingPrisms.length) });
  }
  problems.push(...checkElements(level, support).map((message) => ({ isBlocking: false, message })));
  return problems;
}
