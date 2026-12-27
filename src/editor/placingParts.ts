/**
 * Purpose: move, turn or mirror a set of parts as one.
 * State: none. placeParts changes the parts it is given.
 * Public API: Parts, Turn, Placing, listPartsInside, placeParts, createShift, createTurn, getTurnedSize, addStep, getStep.
 */
import { KeyDirection } from "../level/levelTypes.ts";
import type { Bumper, Level, OtherCube, Vector } from "../level/levelTypes.ts";
import { getLead } from "./platformGroup.ts";

/** The level's own objects, not copies. */
export type Parts = Pick<
  Level,
  "movingPlatforms" | "bumpers" | "fallingPlatforms" | "checkpoints" | "cameraTriggers" | "prisms" | "buttons" | "otherCubes" | "resizers"
>;

/** Seen from above. */
export type Turn = "clockwise" | "mirrored";

export type Placing = {
  movePoint: (point: Vector) => Vector;
  /** Indexed by the old direction. */
  directions: readonly number[];
  swapsSides: boolean;
};

const { West, East, North, South } = KeyDirection;
const SAME_DIRECTIONS = [West, East, North, South];
const TURNED_DIRECTIONS: Record<Turn, readonly number[]> = {
  clockwise: [North, South, East, West],
  mirrored: [East, West, North, South],
};
const SIDE_NAMES = ["west", "east", "north", "south"] as const;

export function addStep(cell: Vector, step: Vector): Vector {
  return { x: cell.x + step.x, y: cell.y + step.y, z: cell.z + step.z };
}

export function getStep(from: Vector, to: Vector): Vector {
  return { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
}

export function createShift(step: Vector): Placing {
  return { movePoint: (point) => addStep(point, step), directions: SAME_DIRECTIONS, swapsSides: false };
}

export function getTurnedSize(size: Vector, turn: Turn): Vector {
  if (turn === "clockwise") {
    return { x: size.y, y: size.x, z: size.z };
  }
  return size;
}

export function createTurn(turn: Turn, size: Vector, corner: Vector, newCorner: Vector): Placing {
  const turnPoint = ({ x, y }: Vector) => {
    if (turn === "clockwise") {
      return { x: size.y - 1 - y, y: x };
    }
    return { x: size.x - 1 - x, y };
  };
  return {
    movePoint: (point) => {
      const { x, y } = turnPoint({ x: point.x - corner.x, y: point.y - corner.y, z: 0 });
      return { x: newCorner.x + x, y: newCorner.y + y, z: point.z - corner.z + newCorner.z };
    },
    directions: TURNED_DIRECTIONS[turn],
    swapsSides: turn === "clockwise",
  };
}

/** Platforms count by their leading piece, and bring the buttons riding on them. */
export function listPartsInside(level: Level, isInside: (cell: Vector) => boolean): Parts {
  const isPartInside = ({ position }: { position: Vector }) => isInside(position);
  const platforms = level.movingPlatforms.map((_, index) => isInside(level.movingPlatforms[getLead(level, index)]!.waypoints[0]!.position));
  return {
    movingPlatforms: level.movingPlatforms.filter((_, index) => platforms[index]),
    bumpers: level.bumpers.filter(isPartInside),
    fallingPlatforms: level.fallingPlatforms.filter(isPartInside),
    checkpoints: level.checkpoints.filter(isPartInside),
    cameraTriggers: level.cameraTriggers.filter(isPartInside),
    prisms: level.prisms.filter(isPartInside),
    buttons: level.buttons.filter(({ placement }) => {
      if (placement.kind === "onPlatform") {
        return platforms[placement.platformIndex];
      }
      return isInside(placement.position);
    }),
    otherCubes: level.otherCubes.filter(({ cubePosition }) => isInside(cubePosition)),
    resizers: level.resizers.filter(isPartInside),
  };
}

function placeBumper(bumper: Bumper, { directions }: Placing): void {
  const sides = SIDE_NAMES.map((name) => bumper[name]);
  sides.forEach((side, direction) => (bumper[SIDE_NAMES[directions[direction]!]!] = side));
}

function swapRadii(zone: { radiusX: number; radiusY: number }): void {
  Object.assign(zone, { radiusX: zone.radiusY, radiusY: zone.radiusX });
}

function placeShadow(cube: OtherCube, { movePoint, directions, swapsSides }: Placing): void {
  cube.cubePosition = movePoint(cube.cubePosition);
  cube.keyEvents.forEach((event) => (event.direction = directions[event.direction]!));
  if (cube.darkCube && swapsSides) {
    swapRadii(cube.darkCube);
  }
}

/** Shadow cube triggers stay, because they can be far away. */
export function placeParts(parts: Parts, placing: Placing): void {
  const { movePoint, swapsSides } = placing;
  parts.movingPlatforms.forEach(({ waypoints }) => waypoints.forEach((stop) => (stop.position = movePoint(stop.position))));
  parts.checkpoints.forEach((checkpoint) => {
    checkpoint.respawnZ += movePoint(checkpoint.position).z - checkpoint.position.z;
  });
  [parts.bumpers, parts.fallingPlatforms, parts.checkpoints, parts.cameraTriggers, parts.prisms, parts.resizers].flat().forEach((part) => {
    part.position = movePoint(part.position);
  });
  parts.bumpers.forEach((bumper) => placeBumper(bumper, placing));
  parts.buttons.forEach(({ placement }) => {
    if (placement.kind === "fixed") {
      placement.position = movePoint(placement.position);
    }
  });
  if (swapsSides) {
    [...parts.checkpoints, ...parts.cameraTriggers].forEach(swapRadii);
  }
  parts.otherCubes.forEach((cube) => placeShadow(cube, placing));
}
