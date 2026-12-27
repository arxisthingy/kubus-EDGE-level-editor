/**
 * Purpose: pick up anything on the map and put it somewhere else.
 * State: none. moveThing changes the level it is given.
 * Public API: Movable, pickMovable, getMovableArea, moveThing, removeThing, isInMap.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import { ELEMENT_KINDS, getElementPosition, hasElement, moveElement } from "./elements.ts";
import type { ElementRef } from "./elements.ts";
import { getHitDistance, pickPiece } from "./elementPicking.ts";
import type { Box } from "./elementPicking.ts";
import { listBlocks } from "./blockPlatform.ts";
import { isSameCell } from "./mapCells.ts";
import { findLanding } from "./mapCheck.ts";
import type { CellArea } from "./mapEditing.ts";
import { pickCell } from "./mapPicking.ts";
import type { Ray } from "./mapPicking.ts";
import { moveArea, removeArea } from "./markedArea.ts";
import { addStep } from "./placingParts.ts";
import { getLead, listMembers } from "./platformGroup.ts";
import { countStops, moveStop, removeStop } from "./platformPath.ts";
import { removePart } from "./platformShape.ts";

const EXIT_RADIUS = 1;
const EXIT_HEIGHT = 0.1;

export type Movable =
  | { kind: "element"; element: ElementRef }
  | { kind: "stop"; platform: number; index: number }
  | { kind: "prism"; index: number }
  | { kind: "spawn" }
  | { kind: "exit" }
  | { kind: "area"; area: CellArea };

type Candidate = { movable: Movable; distance: number | null };

function createCellBox({ x, y, z }: Vector, radius: number, height: number): Box {
  return { minimum: { x: x - radius, y: y - radius, z }, maximum: { x: x + 1 + radius, y: y + 1 + radius, z: z + height } };
}

function listCandidates(level: Level, ray: Ray): Candidate[] {
  const candidates: Candidate[] = level.prisms.map((prism, index) => ({
    movable: { kind: "prism", index },
    distance: getHitDistance(ray, createCellBox(prism.position, 0, 1)),
  }));
  candidates.push({ movable: { kind: "exit" }, distance: getHitDistance(ray, createCellBox(level.exitPoint, EXIT_RADIUS, EXIT_HEIGHT)) });
  const landing = findLanding(level);
  if (landing) {
    candidates.push({ movable: { kind: "spawn" }, distance: getHitDistance(ray, createCellBox(landing, 0, 1)) });
  }
  const hit = pickPiece(level, ray, ELEMENT_KINDS);
  if (hit) {
    let element = hit.ref;
    if (element.kind === "platform") {
      element = { ...element, index: getLead(level, element.index) };
    }
    candidates.push({ movable: { kind: "element", element }, distance: hit.distance });
  }
  return candidates;
}

export function pickMovable(level: Level, ray: Ray): Movable | null {
  const block = pickCell(level, ray)?.block ?? null;
  let nearest: Movable | null = null;
  let limit = Infinity;
  if (block) {
    nearest = { kind: "area", area: { from: block, to: block } };
    limit = getHitDistance(ray, createCellBox(block, 0, 1)) ?? Infinity;
  }
  for (const { movable, distance } of listCandidates(level, ray)) {
    if (distance !== null && distance <= limit) {
      nearest = movable;
      limit = distance;
    }
  }
  return nearest;
}

/** Platforms fill the cell below their position. */
function getPlatformArea(positions: readonly Vector[]): CellArea {
  const from = { ...positions[0]! };
  const to = { ...positions[0]! };
  for (const { x, y, z } of positions) {
    Object.assign(from, { x: Math.min(from.x, x), y: Math.min(from.y, y), z: Math.min(from.z, z) });
    Object.assign(to, { x: Math.max(to.x, x), y: Math.max(to.y, y), z: Math.max(to.z, z) });
  }
  return { from: { ...from, z: from.z - 1 }, to: { ...to, z: to.z - 1 } };
}

function getStopArea(level: Level, platformIndex: number, stop: number): CellArea {
  return getPlatformArea(listMembers(level, platformIndex).map((member) => level.movingPlatforms[member]!.waypoints[stop]!.position));
}

export function getMovableArea(level: Level, movable: Movable): CellArea {
  switch (movable.kind) {
    case "area":
      return movable.area;
    case "prism": {
      const { position } = level.prisms[movable.index]!;
      return { from: position, to: position };
    }
    case "spawn": {
      const cell = findLanding(level) ?? level.spawnPoint;
      return { from: cell, to: cell };
    }
    case "exit": {
      const { x, y, z } = level.exitPoint;
      return { from: { x: x - EXIT_RADIUS, y: y - EXIT_RADIUS, z }, to: { x: x + EXIT_RADIUS, y: y + EXIT_RADIUS, z } };
    }
    case "element": {
      const position = getElementPosition(level, movable.element);
      if (movable.element.kind === "platform") {
        return getStopArea(level, movable.element.index, 0);
      }
      if (movable.element.kind === "falling") {
        return getPlatformArea([position]);
      }
      return { from: position, to: position };
    }
    case "stop":
      return getStopArea(level, movable.platform, movable.index);
  }
}

/** Moving can renumber prisms, so use the returned one. */
export function moveThing(level: Level, movable: Movable, step: Vector): Movable {
  switch (movable.kind) {
    case "area": {
      const { from, to } = movable.area;
      moveArea(level, movable.area, step);
      return { kind: "area", area: { from: addStep(from, step), to: addStep(to, step) } };
    }
    case "prism": {
      const target = addStep(level.prisms[movable.index]!.position, step);
      const prism = level.prisms[movable.index]!;
      level.prisms = level.prisms.filter((other) => other === prism || !isSameCell(other.position, target));
      prism.position = target;
      return { kind: "prism", index: level.prisms.indexOf(prism) };
    }
    case "spawn":
      level.spawnPoint = addStep(level.spawnPoint, step);
      return movable;
    case "exit":
      level.exitPoint = addStep(level.exitPoint, step);
      return movable;
    case "element":
      moveElement(level, movable.element, addStep(getElementPosition(level, movable.element), step));
      return movable;
    case "stop": {
      const platform = level.movingPlatforms[movable.platform]!;
      moveStop(platform, movable.index, addStep(platform.waypoints[movable.index]!.position, step));
      return movable;
    }
  }
}

/** Every map needs a start and an exit, so those stay. */
export function removeThing(level: Level, movable: Movable): void {
  if (movable.kind === "area") {
    removeArea(level, movable.area);
  } else if (movable.kind === "prism") {
    level.prisms.splice(movable.index, 1);
  } else if (movable.kind === "element") {
    removePart(level, movable.element);
  } else if (movable.kind === "stop") {
    removeStop(level.movingPlatforms[movable.platform]!, movable.index);
  }
}

/** Undo or resizing can remove what was picked up. */
export function isInMap(level: Level, movable: Movable): boolean {
  if (movable.kind === "area") {
    return listBlocks(level, movable.area).length > 0;
  }
  if (movable.kind === "prism") {
    return movable.index < level.prisms.length;
  }
  if (movable.kind === "stop") {
    const platform = level.movingPlatforms[movable.platform];
    return platform !== undefined && movable.index < countStops(platform);
  }
  return movable.kind !== "element" || hasElement(level, movable.element);
}
