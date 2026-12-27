/**
 * Purpose: find which element or surface a line of sight points at.
 * State: none.
 * Public API: Box, getHitDistance, getElementBox, getPlatformBox, listShapeBoxes,
 * joinBoxes, getHitSide, pickPiece, pickElement, pickStop, pickStandingCell.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import { ELEMENT_KINDS, getElementPosition } from "./elements.ts";
import type { ElementKind, ElementRef } from "./elements.ts";
import { findSurface } from "./mapCells.ts";
import { pickCell } from "./mapPicking.ts";
import type { Ray } from "./mapPicking.ts";
import { getLead, listMembers } from "./platformGroup.ts";
import { countStops } from "./platformPath.ts";
import { findTrail, listPieces } from "./platformTrail.ts";

const AXES = ["x", "y", "z"] as const;
/** Flat things need some height to be hit from the side. */
const FLAT_HEIGHT = 0.12;
const HALF_PLATFORM_HEIGHT = 0.5;
/** Below what stands in a zone, so the smaller thing is hit first. */
const ZONE_HEIGHT = 0.06;

export type Box = { minimum: Vector; maximum: Vector };
type Hit = { ref: ElementRef; distance: number };

function createBox({ x, y, z }: Vector, bottom: number, top: number, radiusX = 0, radiusY = 0): Box {
  return {
    minimum: { x: x - radiusX, y: y - radiusY, z: z + bottom },
    maximum: { x: x + 1 + radiusX, y: y + 1 + radiusY, z: z + top },
  };
}

export function getPlatformBox(position: Vector, isFullBlock: boolean): Box {
  if (isFullBlock) {
    return createBox(position, -1, 0);
  }
  return createBox(position, -HALF_PLATFORM_HEIGHT, 0);
}

export function joinBoxes(boxes: readonly Box[]): Box {
  const [first, ...others] = boxes;
  const joined = structuredClone(first!);
  for (const { minimum, maximum } of others) {
    for (const axis of AXES) {
      joined.minimum[axis] = Math.min(joined.minimum[axis], minimum[axis]);
      joined.maximum[axis] = Math.max(joined.maximum[axis], maximum[axis]);
    }
  }
  return joined;
}

export function listShapeBoxes(level: Level, index: number, stop: number): Box[] {
  return listMembers(level, index).map((member) => {
    const { waypoints, fullBlock } = level.movingPlatforms[member]!;
    return getPlatformBox(waypoints[stop]!.position, fullBlock);
  });
}

export function getElementBox(level: Level, ref: ElementRef): Box {
  const position = getElementPosition(level, ref);
  switch (ref.kind) {
    case "platform":
      return joinBoxes(listShapeBoxes(level, ref.index, 0));
    case "falling":
      return createBox(position, -FLAT_HEIGHT, 0);
    case "bumper":
    case "shadow":
      return createBox(position, 0, 1);
    case "checkpoint": {
      const { radiusX, radiusY } = level.checkpoints[ref.index]!;
      return createBox(position, 0, ZONE_HEIGHT, radiusX, radiusY);
    }
    case "camera": {
      const { radiusX, radiusY } = level.cameraTriggers[ref.index]!;
      return createBox(position, 0, ZONE_HEIGHT, radiusX, radiusY);
    }
    default:
      return createBox(position, 0, FLAT_HEIGHT);
  }
}

export function getHitDistance(ray: Ray, box: Box): number | null {
  let entry = 0;
  let exit = Infinity;
  for (const axis of AXES) {
    const speed = ray.direction[axis];
    if (speed === 0) {
      if (ray.origin[axis] < box.minimum[axis] || ray.origin[axis] > box.maximum[axis]) {
        return null;
      }
      continue;
    }
    const first = (box.minimum[axis] - ray.origin[axis]) / speed;
    const second = (box.maximum[axis] - ray.origin[axis]) / speed;
    entry = Math.max(entry, Math.min(first, second));
    exit = Math.min(exit, Math.max(first, second));
  }
  if (entry > exit) {
    return null;
  }
  return entry;
}

export function getHitSide({ origin, direction }: Ray, { minimum, maximum }: Box): Vector {
  let side: Vector = { x: 0, y: 0, z: 0 };
  let entry = -Infinity;
  for (const axis of AXES) {
    const speed = direction[axis];
    if (speed === 0) {
      continue;
    }
    let near = minimum[axis];
    if (speed < 0) {
      near = maximum[axis];
    }
    const distance = (near - origin[axis]) / speed;
    if (distance > entry) {
      entry = distance;
      side = { x: 0, y: 0, z: 0, [axis]: -Math.sign(speed) };
    }
  }
  return side;
}

function getPieceBox(level: Level, ref: ElementRef): Box {
  if (ref.kind !== "platform") {
    return getElementBox(level, ref);
  }
  const { waypoints, fullBlock } = level.movingPlatforms[ref.index]!;
  return getPlatformBox(waypoints[0]!.position, fullBlock);
}

function getBlockDistance(level: Level, ray: Ray): number {
  const block = pickCell(level, ray)?.block;
  if (!block) {
    return Infinity;
  }
  return getHitDistance(ray, createBox(block, 0, 1)) ?? Infinity;
}

export function pickPiece(level: Level, ray: Ray, kinds: readonly ElementKind[]): Hit | null {
  let nearest: Hit | null = null;
  let limit = getBlockDistance(level, ray);
  for (const kind of kinds) {
    for (const ref of listPieces(level, kind)) {
      const distance = getHitDistance(ray, getPieceBox(level, ref));
      if (distance !== null && distance < limit) {
        limit = distance;
        nearest = { ref, distance };
      }
    }
  }
  return nearest;
}

export function pickElement(level: Level, ray: Ray, kinds: readonly ElementKind[] = ELEMENT_KINDS): ElementRef | null {
  const ref = pickPiece(level, ray, kinds)?.ref ?? null;
  if (ref?.kind !== "platform") {
    return ref;
  }
  return { ...ref, index: getLead(level, ref.index) };
}

/** Skips the first stop, which is the platform itself. */
export function pickStop(level: Level, platformIndex: number, ray: Ray): number | null {
  const platform = level.movingPlatforms[platformIndex]!;
  if (findTrail(level, platformIndex)?.isBranched) {
    return null;
  }
  let limit = pickPiece(level, ray, ELEMENT_KINDS)?.distance ?? getBlockDistance(level, ray);
  let nearest: number | null = null;
  for (let index = 1; index < countStops(platform); index++) {
    for (const box of listShapeBoxes(level, platformIndex, index)) {
      const distance = getHitDistance(ray, box);
      if (distance !== null && distance < limit) {
        limit = distance;
        nearest = index;
      }
    }
  }
  return nearest;
}

export function pickStandingCell(level: Level, ray: Ray): Vector | null {
  const platform = pickPiece(level, ray, ["platform", "falling"]);
  if (platform) {
    return { ...getElementPosition(level, platform.ref) };
  }
  const block = pickCell(level, ray)?.block;
  if (!block) {
    return null;
  }
  return findSurface(level, block);
}
