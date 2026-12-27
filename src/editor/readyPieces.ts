/**
 * Purpose: ready-made pieces to put on a map.
 * State: none.
 * Public API: READY_PIECES, ReadyPiece.
 *
 * The lowest layer of a piece stands on the floor it is put on. Small parts need a block of the piece under them,
 * or the copy leaves them out.
 */
import { createEmptyLevel } from "../level/createLevel.ts";
import type { Level, Vector } from "../level/levelTypes.ts";
import { addButtonAction } from "./buttonActions.ts";
import { copyArea } from "./clip.ts";
import type { Clip } from "./clip.ts";
import { placeElement } from "./elements.ts";
import { fillBlocks } from "./mapEditing.ts";
import { addStop } from "./platformPath.ts";
import { setShapeSize } from "./platformShape.ts";
import { setLeavesTrail } from "./platformTrail.ts";

export type ReadyPiece = { name: string; hint: string; create: () => Clip };

const STAIR_HEIGHT = 3;
const RISE = 3;
const WALL_HEIGHT = 2;
const PLACEHOLDER: Vector = { x: 0, y: 0, z: 1 };

function createPiece(size: Vector, build: (level: Level) => void): Clip {
  const { x: width, y: length, z: height } = size;
  const level = createEmptyLevel({ id: 0, title: "", size: { width, length, height }, spawnPoint: PLACEHOLDER, exitPoint: PLACEHOLDER });
  build(level);
  return copyArea(level, { from: { x: 0, y: 0, z: 0 }, to: { x: width - 1, y: length - 1, z: height - 1 } });
}

function fill(level: Level, x: readonly [number, number], y: readonly [number, number], z: readonly [number, number]): void {
  fillBlocks(level, { from: { x: x[0], y: y[0], z: z[0] }, to: { x: x[1], y: y[1], z: z[1] } });
}

/** A platform's position is the cell above it. */
function addPlatform(level: Level, cell: Vector, end: Vector, size: Vector): number {
  const { index } = placeElement(level, "platform", { ...cell, z: cell.z + 1 });
  addStop(level.movingPlatforms[index]!, { ...end, z: end.z + 1 });
  setShapeSize(level, index, size);
  return index;
}

function createStairs(): Clip {
  return createPiece({ x: STAIR_HEIGHT, y: 2, z: STAIR_HEIGHT }, (level) => {
    for (let step = 0; step < STAIR_HEIGHT; step++) {
      fill(level, [step, step], [0, 1], [0, step]);
    }
  });
}

function createLift(): Clip {
  return createPiece({ x: 3, y: 2, z: RISE + 1 }, (level) => {
    fill(level, [1, 2], [0, 1], [0, RISE]);
    addPlatform(level, { x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: RISE }, { x: 1, y: 2, z: 1 });
  });
}

function createMovingWall(): Clip {
  return createPiece({ x: 6, y: 3, z: 1 }, (level) => {
    addPlatform(level, { x: 0, y: 0, z: 0 }, { x: 5, y: 0, z: 0 }, { x: 1, y: 3, z: 1 });
  });
}

function createButtonDoor(): Clip {
  return createPiece({ x: 3, y: 5, z: WALL_HEIGHT }, (level) => {
    fill(level, [2, 2], [0, 1], [0, WALL_HEIGHT - 1]);
    fill(level, [2, 2], [3, 4], [0, WALL_HEIGHT - 1]);
    fill(level, [0, 0], [2, 2], [0, 0]);
    placeElement(level, "button", { x: 0, y: 2, z: 1 });
    const door = addPlatform(level, { x: 2, y: 2, z: 0 }, { x: 2, y: 2, z: WALL_HEIGHT }, { x: 1, y: 1, z: WALL_HEIGHT });
    addButtonAction(level, 0, { kind: "platform", index: door });
  });
}

function createEdgeRide(): Clip {
  return createPiece({ x: 10, y: 3, z: 2 }, (level) => {
    fill(level, [0, 1], [1, 2], [0, 0]);
    fill(level, [8, 9], [1, 2], [0, 0]);
    addPlatform(level, { x: 1, y: 0, z: 1 }, { x: 8, y: 0, z: 1 }, { x: 1, y: 1, z: 1 });
  });
}

function createFallingBridge(): Clip {
  return createPiece({ x: 7, y: 1, z: 1 }, (level) => {
    fill(level, [0, 0], [0, 0], [0, 0]);
    fill(level, [6, 6], [0, 0], [0, 0]);
    for (let x = 1; x < 6; x++) {
      placeElement(level, "falling", { x, y: 0, z: 1 });
    }
  });
}

function createGrowingBridge(): Clip {
  return createPiece({ x: 8, y: 1, z: 1 }, (level) => {
    fill(level, [0, 1], [0, 0], [0, 0]);
    fill(level, [7, 7], [0, 0], [0, 0]);
    placeElement(level, "button", { x: 1, y: 0, z: 1 });
    const bridge = addPlatform(level, { x: 2, y: 0, z: 0 }, { x: 6, y: 0, z: 0 }, { x: 1, y: 1, z: 1 });
    addButtonAction(level, 0, { kind: "platform", index: bridge });
    setLeavesTrail(level, bridge, true);
  });
}

export const READY_PIECES: readonly ReadyPiece[] = [
  { name: "Stairs", hint: "Three steps up.", create: createStairs },
  { name: "Lift", hint: "Goes up three blocks and comes back.", create: createLift },
  { name: "Moving wall", hint: "Slides back and forth, and pushes the cube.", create: createMovingWall },
  { name: "Button door", hint: "The button lifts the door out of the wall.", create: createButtonDoor },
  { name: "Edge ride", hint: "Lean on the moving block and keep tapping. It carries you over the gap and earns edge time.", create: createEdgeRide },
  { name: "Falling bridge", hint: "Every block drops soon after the cube steps on it.", create: createFallingBridge },
  { name: "Growing bridge", hint: "The button starts a block that leaves a bridge behind.", create: createGrowingBridge },
];
