/**
 * Purpose: find, place, move and remove the moving and reacting parts of a level.
 * State: none. Each function changes the level it is given.
 * Public API: ElementKind, ElementRef, hasElement, listElements, getElementCount, getElementName, isSameElement,
 * getElementPosition, placeElement, moveElement, removeElement, removeElementsOutside.
 *
 * A position is the cell something stands in. Platforms fill the cell below their position.
 */
import { ButtonMode, ButtonVisibility, DARK_CUBE_SYNC, KeyDirection, KeyEventType, ResizerDirection } from "../level/levelTypes.ts";
import type { Button, ButtonPlacement, Level, LevelSize, Vector } from "../level/levelTypes.ts";
import { forgetBumper, forgetButton, forgetPlatform } from "./buttonActions.ts";
import { isBlockAt, isSameCell } from "./mapCells.ts";
import { NO_GROUP } from "./platformGroup.ts";
import { NEVER_TICKS } from "./shadowMoves.ts";

const LISTS = {
  platform: "movingPlatforms",
  falling: "fallingPlatforms",
  button: "buttons",
  bumper: "bumpers",
  checkpoint: "checkpoints",
  resizer: "resizers",
  camera: "cameraTriggers",
  shadow: "otherCubes",
} as const satisfies Record<string, keyof Level>;

const NAMES: Record<ElementKind, string> = {
  platform: "Platform",
  falling: "Falling platform",
  button: "Button",
  bumper: "Bumper",
  checkpoint: "Checkpoint",
  resizer: "Resizer",
  camera: "Camera zone",
  shadow: "Shadow cube",
};

/** The game files use 2 for a platform that starts by itself. */
export const PLATFORM_STARTS_ITSELF = 2;
export const BUMPER_SIDE_OFF = -1;
export const DEFAULT_PULSE_TICKS = 30;
const DEFAULT_FLOAT_TICKS = 10;
const DEFAULT_ZONE_RADIUS = 1;
const DEFAULT_ZONE_ZOOM = 2;

export type ElementKind = keyof typeof LISTS;
export type ElementRef = { kind: ElementKind; index: number };

export const ELEMENT_KINDS = Object.keys(LISTS) as ElementKind[];

export function getElementCount(level: Level, kind: ElementKind): number {
  return level[LISTS[kind]].length;
}

export function hasElement(level: Level, { kind, index }: ElementRef): boolean {
  return index < getElementCount(level, kind);
}

export function listElements(level: Level, kind: ElementKind): ElementRef[] {
  return Array.from({ length: getElementCount(level, kind) }, (_, index) => ({ kind, index }));
}

export function getElementName({ kind, index }: ElementRef): string {
  return `${NAMES[kind]} ${index + 1}`;
}

export function isSameElement(first: ElementRef, second: ElementRef): boolean {
  return first.kind === second.kind && first.index === second.index;
}

export function getPlatformStart(level: Level, platformIndex: number): Vector {
  return level.movingPlatforms[platformIndex]!.waypoints[0]!.position;
}

export function getElementPosition(level: Level, { kind, index }: ElementRef): Vector {
  if (kind === "platform") {
    return getPlatformStart(level, index);
  }
  if (kind === "shadow") {
    return level.otherCubes[index]!.cubePosition;
  }
  if (kind === "button") {
    const { placement } = level.buttons[index]!;
    if (placement.kind === "onPlatform") {
      return getPlatformStart(level, placement.platformIndex);
    }
    return placement.position;
  }
  return level[LISTS[kind]][index]!.position;
}

function createButtonPlacement(level: Level, cell: Vector): ButtonPlacement {
  const platformIndex = level.movingPlatforms.findIndex((_, index) => isSameCell(getPlatformStart(level, index), cell));
  if (platformIndex >= 0 && !isBlockAt(level, { ...cell, z: cell.z - 1 })) {
    return { kind: "onPlatform", platformIndex };
  }
  return { kind: "fixed", position: { ...cell } };
}

function createButton(level: Level, cell: Vector): Button {
  return {
    visibility: ButtonVisibility.Solid,
    disableCount: 0,
    mode: ButtonMode.StayDown,
    parentIndex: -1,
    sequenceInOrder: false,
    siblingCount: 0,
    placement: createButtonPlacement(level, cell),
    eventIndices: [],
  };
}

function createBumperSide(delay: number, rate: number) {
  return { startDelay: delay, pulseRate: rate };
}

const PLACERS: Record<ElementKind, (level: Level, position: Vector) => void> = {
  platform: (level, position) =>
    level.movingPlatforms.push({
      autoStart: PLATFORM_STARTS_ITSELF,
      loopStartIndex: 0,
      clones: NO_GROUP,
      fullBlock: true,
      waypoints: [{ position, travelTime: 0, pauseTime: 0 }],
    }),
  falling: (level, position) => level.fallingPlatforms.push({ position, floatTime: DEFAULT_FLOAT_TICKS }),
  button: (level, position) => level.buttons.push(createButton(level, position)),
  bumper: (level, position) =>
    level.bumpers.push({
      enabled: true,
      position,
      north: createBumperSide(BUMPER_SIDE_OFF, BUMPER_SIDE_OFF),
      east: createBumperSide(BUMPER_SIDE_OFF, BUMPER_SIDE_OFF),
      south: createBumperSide(0, DEFAULT_PULSE_TICKS),
      west: createBumperSide(BUMPER_SIDE_OFF, BUMPER_SIDE_OFF),
    }),
  checkpoint: (level, position) =>
    level.checkpoints.push({ position, respawnZ: position.z, radiusX: DEFAULT_ZONE_RADIUS, radiusY: DEFAULT_ZONE_RADIUS }),
  resizer: (level, position) => level.resizers.push({ position, visible: true, direction: ResizerDirection.Shrink }),
  camera: (level, position) =>
    level.cameraTriggers.push({
      position,
      zoom: DEFAULT_ZONE_ZOOM,
      radiusX: DEFAULT_ZONE_RADIUS,
      radiusY: DEFAULT_ZONE_RADIUS,
      advanced: null,
    }),
  shadow: (level, position) =>
    level.otherCubes.push({
      triggerPosition: { ...position },
      movingPlatformSync: DARK_CUBE_SYNC,
      darkCube: { radiusX: DEFAULT_ZONE_RADIUS, radiusY: DEFAULT_ZONE_RADIUS, movingPlatformSync: -1 },
      cubePosition: position,
      keyEvents: [{ timeOffset: NEVER_TICKS, direction: KeyDirection.West, type: KeyEventType.Down }],
    }),
};

export function placeElement(level: Level, kind: ElementKind, position: Vector): ElementRef {
  PLACERS[kind](level, { ...position });
  return { kind, index: getElementCount(level, kind) - 1 };
}

function shift(position: Vector, step: Vector): void {
  position.x += step.x;
  position.y += step.y;
  position.z += step.z;
}

/** Also moves a platform's path and a checkpoint's return height. A shadow cube's trigger stays. */
export function moveElement(level: Level, ref: ElementRef, position: Vector): void {
  const { kind, index } = ref;
  const start = getElementPosition(level, ref);
  const step = { x: position.x - start.x, y: position.y - start.y, z: position.z - start.z };
  if (kind === "button") {
    level.buttons[index]!.placement = createButtonPlacement(level, position);
    return;
  }
  if (kind === "platform") {
    level.movingPlatforms[index]!.waypoints.forEach((waypoint) => shift(waypoint.position, step));
    return;
  }
  if (kind === "checkpoint") {
    level.checkpoints[index]!.respawnZ += step.z;
  }
  shift(start, step);
}

function removePlatform(level: Level, platformIndex: number): void {
  for (let index = level.buttons.length - 1; index >= 0; index--) {
    const { placement } = level.buttons[index]!;
    if (placement.kind === "onPlatform" && placement.platformIndex === platformIndex) {
      removeButton(level, index);
    }
  }
  forgetPlatform(level, platformIndex);
  level.movingPlatforms.splice(platformIndex, 1);
  const follow = (syncIndex: number) => {
    if (syncIndex === platformIndex) {
      return -1;
    }
    if (syncIndex > platformIndex) {
      return syncIndex - 1;
    }
    return syncIndex;
  };
  for (const cube of level.otherCubes) {
    if (cube.movingPlatformSync !== DARK_CUBE_SYNC) {
      cube.movingPlatformSync = follow(cube.movingPlatformSync);
    }
    if (cube.darkCube) {
      cube.darkCube.movingPlatformSync = follow(cube.darkCube.movingPlatformSync);
    }
  }
}

function removeButton(level: Level, index: number): void {
  forgetButton(level, index);
  level.buttons.splice(index, 1);
}

/** Also removes buttons riding on a removed platform, and links to what is removed. */
export function removeElement(level: Level, { kind, index }: ElementRef): void {
  if (kind === "platform") {
    removePlatform(level, index);
    return;
  }
  if (kind === "button") {
    removeButton(level, index);
    return;
  }
  if (kind === "bumper") {
    forgetBumper(level, index);
  }
  level[LISTS[kind]].splice(index, 1);
}

export function removeElementsOutside(level: Level, size: LevelSize): void {
  for (const kind of ELEMENT_KINDS) {
    for (let index = getElementCount(level, kind) - 1; index >= 0; index--) {
      // Removing a platform may already have removed this one.
      if (!hasElement(level, { kind, index })) {
        continue;
      }
      const { x, y, z } = getElementPosition(level, { kind, index });
      if (x >= size.width || y >= size.length || z > size.height) {
        removeElement(level, { kind, index });
      }
    }
  }
}
