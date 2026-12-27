/**
 * Purpose: change the order of the checkpoints.
 * State: none. Each function changes the level it is given.
 * Public API: moveCheckpoint.
 *
 * The order is a rule of the game: a checkpoint only counts when it comes after the last one the cube reached.
 */
import type { Level } from "../level/levelTypes.ts";

export function moveCheckpoint(level: Level, from: number, to: number): void {
  const [checkpoint] = level.checkpoints.splice(from, 1);
  if (checkpoint) {
    level.checkpoints.splice(to, 0, checkpoint);
  }
}
