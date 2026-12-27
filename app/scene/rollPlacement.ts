/**
 * Purpose: place a cube that is turning around one of its edges.
 * State: none.
 * Public API: placeCube.
 */
import { Matrix4, Vector3 } from "three";
import { DIRECTION_STEPS } from "../../src/editor/shadowMoves.ts";
import type { Roll } from "../../src/simulation/playerMotion.ts";
import type { Box } from "../../src/simulation/solidWorld.ts";

const QUARTER_TURN = Math.PI / 2;

const axis = new Vector3();
const part = new Matrix4();

/** Reuses the matrix, because this runs every frame. */
export function placeCube(matrix: Matrix4, { box, roll }: { box: Box; roll: Roll | null }): Matrix4 {
  const { x, y, z, size } = box;
  const half = size / 2;
  const middle = { x: x + half, y: y + half, z: z + half };
  if (!roll) {
    return matrix.makeTranslation(middle.x, middle.z, middle.y).multiply(part.makeScale(size, size, size));
  }
  const step = DIRECTION_STEPS[roll.direction]!;
  let edgeHeight = -half;
  if (roll.isClimbing) {
    edgeHeight = half;
  }
  matrix.makeRotationAxis(axis.set(step.y, 0, -step.x), roll.progress * QUARTER_TURN);
  matrix.multiply(part.makeTranslation(-step.x * half, -edgeHeight, -step.y * half));
  matrix.multiply(part.makeScale(size, size, size));
  return matrix.premultiply(part.makeTranslation(middle.x + step.x * half, middle.z + edgeHeight, middle.y + step.y * half));
}
