/**
 * Purpose: copy a piece of a map, turn it, and put copies of it somewhere else, also in another map.
 * State: none. A clip never changes, and pasteClip changes the level it is given.
 * Public API: Clip, copyArea, copyPart, turnClip, pasteClip, findPastePlace, listClipCells.
 *
 * Positions in a clip count from its lowest corner. Links to anything outside of it are left behind.
 */
import { BlockEventType, DARK_CUBE_SYNC } from "../level/levelTypes.ts";
import type { BlockEvent, Button, Level, OtherCube, Vector } from "../level/levelTypes.ts";
import { listBlocks } from "./blockPlatform.ts";
import { getButtonActions } from "./buttonActions.ts";
import type { ElementRef } from "./elements.ts";
import { isSameCell } from "./mapCells.ts";
import { fillBlocks, growMap } from "./mapEditing.ts";
import type { CellArea } from "./mapEditing.ts";
import { getAreaSize, getCorner, isStandingOn } from "./markedArea.ts";
import { getMovableArea } from "./moving.ts";
import { addStep, createShift, createTurn, getTurnedSize, listPartsInside, placeParts } from "./placingParts.ts";
import type { Parts, Placing, Turn } from "./placingParts.ts";
import { createGroupNumber, NO_GROUP } from "./platformGroup.ts";

const ORIGIN: Vector = { x: 0, y: 0, z: 0 };
const NOT_LINKED = -1;

/** Indices in actions, buttons and shadow cubes are relative to the clip. */
export type Clip = { size: Vector; blocks: readonly Vector[]; parts: Parts; actions: BlockEvent[] };

type Renumber = (index: number) => number;
type Numbering = { platform: Renumber; bumper: Renumber; button: Renumber };

function createRenumber<Part>(from: readonly Part[], to: readonly Part[]): Renumber {
  const numbers = new Map(to.map((part, index) => [part, index]));
  return (index) => numbers.get(from[index]!) ?? NOT_LINKED;
}

function getTargetNumber({ type, targetIndex }: BlockEvent, numbering: Numbering): number {
  switch (type) {
    case BlockEventType.MovingPlatform:
      return numbering.platform(targetIndex);
    case BlockEventType.Bumper:
      return numbering.bumper(targetIndex);
    case BlockEventType.Button:
      return numbering.button(targetIndex);
    default:
      return NOT_LINKED;
  }
}

function renumberButton(button: Button, { platform, button: renumber }: Numbering): void {
  if (button.parentIndex !== NOT_LINKED) {
    button.parentIndex = renumber(button.parentIndex);
  }
  if (button.placement.kind === "onPlatform") {
    button.placement.platformIndex = platform(button.placement.platformIndex);
  }
}

function renumberShadow(cube: OtherCube, { platform }: Numbering): void {
  if (cube.movingPlatformSync >= 0) {
    cube.movingPlatformSync = platform(cube.movingPlatformSync);
  }
  if (cube.movingPlatformSync === DARK_CUBE_SYNC && cube.darkCube && cube.darkCube.movingPlatformSync >= 0) {
    cube.darkCube.movingPlatformSync = platform(cube.darkCube.movingPlatformSync);
  }
}

/** A partner copied without its main button becomes a normal button. */
function countPartners(buttons: readonly Button[]): void {
  buttons.forEach((button, index) => {
    button.siblingCount = buttons.filter(({ parentIndex }) => parentIndex === index).length;
    if (button.siblingCount === 0 && button.parentIndex === NOT_LINKED) {
      button.sequenceInOrder = false;
    }
  });
}

function placeTriggers(cubes: readonly OtherCube[], { movePoint }: Placing): void {
  cubes.forEach((cube) => (cube.triggerPosition = movePoint(cube.triggerPosition)));
}

export function copyArea(level: Level, area: CellArea): Clip {
  const corner = getCorner(area);
  const found = listPartsInside(level, (cell) => isStandingOn(area, cell));
  const numbering: Numbering = {
    platform: createRenumber(level.movingPlatforms, found.movingPlatforms),
    bumper: createRenumber(level.bumpers, found.bumpers),
    button: createRenumber(level.buttons, found.buttons),
  };
  const parts = structuredClone(found);
  const actions: BlockEvent[] = [];
  parts.buttons.forEach((button, index) => {
    const kept = getButtonActions(level, level.buttons.indexOf(found.buttons[index]!))
      .map((action) => ({ ...action, targetIndex: getTargetNumber(action, numbering) }))
      .filter(({ targetIndex }) => targetIndex !== NOT_LINKED);
    button.eventIndices = kept.map((action) => actions.push(action) - 1);
    renumberButton(button, numbering);
  });
  countPartners(parts.buttons);
  parts.otherCubes.forEach((cube) => renumberShadow(cube, numbering));
  const shift = createShift({ x: -corner.x, y: -corner.y, z: -corner.z });
  placeParts(parts, shift);
  placeTriggers(parts.otherCubes, shift);
  return { size: getAreaSize(area), blocks: listBlocks(level, area).map(shift.movePoint), parts, actions };
}

export function copyPart(level: Level, ref: ElementRef): Clip {
  const area = getMovableArea(level, { kind: "element", element: ref });
  if (ref.kind === "platform" || ref.kind === "falling") {
    return { ...copyArea(level, area), blocks: [] };
  }
  const below = (cell: Vector) => ({ ...cell, z: cell.z - 1 });
  const clip = { ...copyArea(level, { from: below(area.from), to: below(area.to) }), blocks: [] };
  if (clip.parts.movingPlatforms.length > 0) {
    return clip;
  }
  // Nothing is under the part, so the part itself goes to the pointer.
  const lower = createShift({ x: 0, y: 0, z: -1 });
  placeParts(clip.parts, lower);
  placeTriggers(clip.parts.otherCubes, lower);
  return clip;
}

export function turnClip({ size, blocks, parts, actions }: Clip, turn: Turn): Clip {
  const placing = createTurn(turn, size, ORIGIN, ORIGIN);
  const turned = structuredClone(parts);
  placeParts(turned, placing);
  placeTriggers(turned.otherCubes, placing);
  return { size: getTurnedSize(size, turn), blocks: blocks.map(placing.movePoint), parts: turned, actions };
}

/** Null when the map is too small. */
export function findPastePlace(level: Level, { size }: Clip, cell: Vector): Vector | null {
  const { width, length } = level.size;
  if (size.x > width || size.y > length) {
    return null;
  }
  const findSide = (middle: number, side: number, room: number) => Math.min(Math.max(middle - Math.floor((side - 1) / 2), 0), room - side);
  return { x: findSide(cell.x, size.x, width), y: findSide(cell.y, size.y, length), z: cell.z };
}

/** Platforms fill the cell below their position. */
export function listClipCells({ blocks, parts }: Clip): { solid: Vector[]; small: Vector[] } {
  const { movingPlatforms, fallingPlatforms, buttons, prisms, bumpers, resizers, otherCubes } = parts;
  const platforms = [...movingPlatforms.map(({ waypoints }) => waypoints[0]!.position), ...fallingPlatforms.map(({ position }) => position)];
  const fixed = buttons.flatMap(({ placement }) => {
    if (placement.kind === "fixed") {
      return [placement.position];
    }
    return [];
  });
  const solid = [...blocks, ...platforms.map((cell) => ({ ...cell, z: cell.z - 1 })), ...bumpers.map(({ position }) => position)];
  const small = [...fixed, ...[...prisms, ...resizers].map(({ position }) => position), ...otherCubes.map(({ cubePosition }) => cubePosition)];
  return { solid, small };
}

function renumberGroups(level: Level, parts: Parts): void {
  const numbers = new Map<number, number>();
  let next = createGroupNumber(level);
  for (const platform of parts.movingPlatforms) {
    if (platform.clones >= NO_GROUP) {
      continue;
    }
    if (!numbers.has(platform.clones)) {
      numbers.set(platform.clones, next);
      next--;
    }
    platform.clones = numbers.get(platform.clones)!;
  }
}

function addParts(level: Level, parts: Parts): void {
  level.movingPlatforms.push(...parts.movingPlatforms);
  level.bumpers.push(...parts.bumpers);
  level.fallingPlatforms.push(...parts.fallingPlatforms);
  level.checkpoints.push(...parts.checkpoints);
  level.cameraTriggers.push(...parts.cameraTriggers);
  level.buttons.push(...parts.buttons);
  level.otherCubes.push(...parts.otherCubes);
  level.resizers.push(...parts.resizers);
  const remaining = level.prisms.filter(({ position }) => !parts.prisms.some((prism) => isSameCell(prism.position, position)));
  level.prisms = [...remaining, ...parts.prisms];
}

export function pasteClip(level: Level, clip: Clip, place: Vector): CellArea {
  const parts = structuredClone(clip.parts);
  const add = (count: number) => (index: number) => index + count;
  const numbering: Numbering = {
    platform: add(level.movingPlatforms.length),
    bumper: add(level.bumpers.length),
    button: add(level.buttons.length),
  };
  const actionCount = level.blockEvents.length;
  parts.buttons.forEach((button) => {
    renumberButton(button, numbering);
    button.eventIndices = button.eventIndices.map(add(actionCount));
  });
  parts.otherCubes.forEach((cube) => renumberShadow(cube, numbering));
  const shift = createShift(place);
  placeParts(parts, shift);
  placeTriggers(parts.otherCubes, shift);
  renumberGroups(level, parts);
  const top = place.z + clip.size.z - 1;
  growMap(level, top);
  clip.blocks.map(shift.movePoint).forEach((cell) => fillBlocks(level, { from: cell, to: cell }));
  level.blockEvents.push(...clip.actions.map((action) => ({ ...action, targetIndex: getTargetNumber(action, numbering) })));
  addParts(level, parts);
  return { from: place, to: addStep(place, { x: clip.size.x - 1, y: clip.size.y - 1, z: clip.size.z - 1 }) };
}
