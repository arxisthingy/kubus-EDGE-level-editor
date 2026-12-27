import assert from "node:assert/strict";
import { test } from "node:test";
import { moveCheckpoint } from "../src/editor/checkpointOrder.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { placeElement } from "../src/editor/elements.ts";
import { createNewMap } from "../src/editor/mapEditing.ts";
import { KeyDirection } from "../src/level/levelTypes.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { PlayRun } from "../src/simulation/playRun.ts";

const LONGEST_RUN_TICKS = 600;

function createMap(columns: readonly number[]): Level {
  const level = createNewMap(9003, "order", { width: 12, length: 5, height: 4 });
  level.spawnPoint = { x: 1, y: 2, z: 1 };
  level.exitPoint = { x: 10, y: 3, z: 1 };
  for (const x of columns) {
    placeElement(level, "checkpoint", { x, y: 2, z: 1 });
    Object.assign(level.checkpoints.at(-1)!, { radiusX: 0, radiusY: 0 });
  }
  return level;
}

function listColumns(level: Readonly<Level>): number[] {
  return level.checkpoints.map(({ position }) => position.x);
}

function runUntil(run: PlayRun, direction: number | null, isDone: () => boolean): void {
  for (let tick = 0; tick < LONGEST_RUN_TICKS && !isDone(); tick++) {
    run.tick(direction);
  }
  assert.ok(isDone());
}

/** Returns the column the cube comes back in. */
function findReturnColumn(level: Level): number {
  const run = new PlayRun(level);
  runUntil(run, null, () => run.player.isResting);
  runUntil(run, KeyDirection.East, () => run.player.isResting && run.stoodIn.x >= 6);
  runUntil(run, KeyDirection.West, () => run.player.isResting && run.stoodIn.x <= 3);
  runUntil(run, KeyDirection.North, () => run.lostCubes === 1);
  return Math.floor(run.player.box.x + 0.5);
}

test("a checkpoint can move forward and back in the order, and undo brings it back", () => {
  const session = new EditorSession("order", createMap([2, 4, 6, 8]), false);
  session.edit((level) => moveCheckpoint(level, 0, 2));
  assert.deepEqual(listColumns(session.level), [4, 6, 2, 8]);
  session.edit((level) => moveCheckpoint(level, 3, 0));
  assert.deepEqual(listColumns(session.level), [8, 4, 6, 2]);
  session.undo();
  session.undo();
  assert.deepEqual(listColumns(session.level), [2, 4, 6, 8]);
});

test("only a checkpoint later in the order than the last one counts", () => {
  assert.equal(findReturnColumn(createMap([3, 5])), 5);
  assert.equal(findReturnColumn(createMap([5, 3])), 3);
});
