/**
 * Purpose: describe what can be changed about a shadow cube.
 * State: none. Applying a field changes the level it is given.
 * Public API: describeShadow.
 */
import { KeyDirection } from "../level/levelTypes.ts";
import type { Level, OtherCube } from "../level/levelTypes.ts";
import { createChoice, createGroup, createNumber, createPositionRow, createStepGroup, createTicks, describePosition, describeReach, NO, YES } from "./fieldBuilders.ts";
import type { ElementDetails, Field, FieldGroup, Option } from "./fieldBuilders.ts";
import { formatSeconds } from "./gameTiming.ts";
import { MapSupport } from "./mapSupport.ts";
import { doesStay, readMoves, setMoveLength, setStays, traceMoves, writeMoves } from "./shadowMoves.ts";
import type { ShadowMove, TracedMove } from "./shadowMoves.ts";

const DIRECTIONS: readonly Option[] = [
  [KeyDirection.North, "North"],
  [KeyDirection.East, "East"],
  [KeyDirection.South, "South"],
  [KeyDirection.West, "West"],
];

const MAX_BLOCKS = 256;

function changeMove(cube: OtherCube, index: number, change: Partial<ShadowMove>): void {
  const moves = readMoves(cube)!;
  moves[index] = { ...moves[index]!, ...change };
  writeMoves(cube, moves);
}

/** Presses that do not cover whole blocks are shown as a time. */
function describeHold({ hold }: ShadowMove, { blocks, isExact }: TracedMove, index: number, get: (level: Level) => OtherCube): Field {
  if (blocks.length === 0 || !isExact) {
    return createTicks("Key held for", hold, (level, value) => changeMove(get(level), index, { hold: value }));
  }
  return createNumber("Blocks", blocks.length, 1, MAX_BLOCKS, (level, value) => setMoveLength(new MapSupport(level), get(level), index, value));
}

function summarizeMove({ direction, wait }: ShadowMove, { blocks }: TracedMove): string {
  const name = DIRECTIONS.find(([value]) => value === direction)![1];
  return `${name} ${blocks.length}, after ${formatSeconds(wait)}`;
}

function describeMoves(moves: readonly ShadowMove[], traced: readonly TracedMove[], get: (level: Level) => OtherCube): FieldGroup[] {
  return moves.map((move, index) => {
    const direction = createChoice("Rolls", move.direction, DIRECTIONS, (level, value) => changeMove(get(level), index, { direction: value }));
    const wait = createTicks("Waits first", move.wait, (level, value) => changeMove(get(level), index, { wait: value }));
    const hold = describeHold(move, traced[index]!, index, get);
    const remove = {
      label: `Remove move ${index + 1}`,
      apply: (level: Level) => writeMoves(get(level), readMoves(get(level))!.filter((_, other) => other !== index)),
    };
    return createStepGroup(`Move ${index + 1}`, summarizeMove(move, traced[index]!), [[direction, hold], [wait]], remove);
  });
}

function describePathNote(moves: readonly ShadowMove[]): string | null {
  if (moves.length === 0) {
    return "It stands still until you draw its path.";
  }
  return null;
}

export function describeShadow(level: Level, index: number): Omit<ElementDetails, "name"> {
  const cube = level.otherCubes[index]!;
  const get = (draft: Level) => draft.otherCubes[index]!;
  const position = createGroup([describePosition(level, { kind: "shadow", index })]);
  const trigger = createGroup([createPositionRow(cube.triggerPosition, (draft, cell) => (get(draft).triggerPosition = cell))], "Starts when the cube is at");
  if (cube.darkCube) {
    trigger.rows.push(describeReach(cube.darkCube, (draft) => get(draft).darkCube!));
  }
  const moves = readMoves(cube);
  if (!moves) {
    const note = `It follows ${cube.keyEvents.length} recorded key presses that overlap. They are kept as they are.`;
    return { note, groups: [position, trigger], viewActions: ["placeTrigger"] };
  }
  position.rows.push([
    createChoice("After the last move", Number(doesStay(cube)), [[YES, "Stays there"], [NO, "Disappears"]], (draft, value) => setStays(get(draft), value === YES)),
  ]);
  return {
    note: describePathNote(moves),
    groups: [position, trigger, ...describeMoves(moves, traceMoves(new MapSupport(level), cube), get)],
    viewActions: ["addRoll", "placeTrigger"],
  };
}
