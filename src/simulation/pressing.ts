/**
 * Purpose: find which part a click stands on while the map is running.
 * State: none.
 * Public API: pickPressed, isInTrigger.
 */
import { pickElement, pickStandingCell } from "../editor/elementPicking.ts";
import type { ElementRef } from "../editor/elements.ts";
import type { Ray } from "../editor/mapPicking.ts";
import type { Level, OtherCube, Vector } from "../level/levelTypes.ts";
import type { MapSimulation } from "./mapSimulation.ts";

const PRESSABLE = ["button", "falling", "shadow"] as const;
/** A click starts these without their button. */
const STARTABLE = ["platform", "bumper"] as const;

/** Platforms are put where they are now, so buttons on them can be hit. */
function createPosedLevel(level: Level, simulation: MapSimulation): Level {
  const movingPlatforms = level.movingPlatforms.map((platform, index) => {
    const start = { ...platform.waypoints[0]!, position: simulation.platforms[index]!.position };
    return { ...platform, waypoints: [start, ...platform.waypoints.slice(1)] };
  });
  return { ...level, movingPlatforms };
}

export function isInTrigger({ triggerPosition, darkCube }: OtherCube, cell: Vector): boolean {
  const isNear = (first: number, second: number, radius: number) => Math.abs(first - second) <= radius;
  return (
    isNear(cell.x, triggerPosition.x, darkCube?.radiusX ?? 0) &&
    isNear(cell.y, triggerPosition.y, darkCube?.radiusY ?? 0) &&
    cell.z === triggerPosition.z
  );
}

export function pickPressed(level: Level, simulation: MapSimulation, ray: Ray): ElementRef | null {
  const posed = createPosedLevel(level, simulation);
  const element = pickElement(posed, ray, PRESSABLE);
  if (element) {
    return element;
  }
  const cell = pickStandingCell(level, ray);
  const shadowIndex = level.otherCubes.findIndex((cube) => cell && isInTrigger(cube, cell));
  if (shadowIndex < 0) {
    return pickElement(posed, ray, STARTABLE);
  }
  return { kind: "shadow", index: shadowIndex };
}
