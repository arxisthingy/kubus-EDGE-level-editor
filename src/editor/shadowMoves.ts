/**
 * Purpose: a shadow cube's recorded key presses, seen as a list of moves.
 * State: none. Each function changes the cube it is given.
 * Public API: ShadowMove, readMoves, writeMoves, doesStay, setStays, addRoll, removeLastRoll, drawPathTo, tracePath, traceMoves, setMoveLength,
 * TracedMove, findRollEnd, DIRECTION_STEPS, NEVER_TICKS.
 *
 * The cube disappears at its last recorded press. A last press that never comes keeps it on the map.
 */
import { KeyDirection, KeyEventType } from "../level/levelTypes.ts";
import type { KeyEvent, OtherCube, Vector } from "../level/levelTypes.ts";
import { getFallTicks, TICKS_PER_ROLL } from "./gameTiming.ts";
import { isSameCell } from "./mapCells.ts";
import type { MapSupport } from "./mapSupport.ts";

/** The official maps use this time for a press that never comes. */
export const NEVER_TICKS = 32000;
const DEFAULT_WAIT_TICKS = 6;
const LOWEST_CELL = 0;
/** Wider than any map. */
const MAX_DRAWN_ROLLS = 256;

export const DIRECTION_STEPS: Record<number, { x: number; y: number }> = {
  [KeyDirection.West]: { x: -1, y: 0 },
  [KeyDirection.East]: { x: 1, y: 0 },
  [KeyDirection.North]: { x: 0, y: -1 },
  [KeyDirection.South]: { x: 0, y: 1 },
};

export type ShadowMove = { wait: number; direction: number; hold: number };
type Recording = { moves: ShadowMove[]; end: KeyEvent | null };

/** Null when keys overlap, as in some official maps. */
function readRecording(events: readonly KeyEvent[]): Recording | null {
  const moves: ShadowMove[] = [];
  let time = 0;
  for (let index = 0; index < events.length; index += 2) {
    const press = events[index]!;
    const release = events[index + 1];
    if (press.type !== KeyEventType.Down || press.timeOffset < time) {
      return null;
    }
    if (!release) {
      return { moves, end: press };
    }
    if (release.type !== KeyEventType.Up || release.direction !== press.direction || release.timeOffset < press.timeOffset) {
      return null;
    }
    moves.push({ wait: press.timeOffset - time, direction: press.direction, hold: release.timeOffset - press.timeOffset });
    time = release.timeOffset;
  }
  return { moves, end: null };
}

export function readMoves(cube: OtherCube): ShadowMove[] | null {
  return readRecording(cube.keyEvents)?.moves ?? null;
}

function getMovesEnd(moves: readonly ShadowMove[]): number {
  return moves.reduce((time, move) => time + move.wait + move.hold, 0);
}

export function doesStay(cube: OtherCube): boolean {
  const last = cube.keyEvents.at(-1);
  return last !== undefined && last.timeOffset >= NEVER_TICKS;
}

function createEnd(moves: readonly ShadowMove[], isStaying: boolean): KeyEvent {
  let timeOffset = NEVER_TICKS;
  if (!isStaying) {
    timeOffset = getMovesEnd(moves) + TICKS_PER_ROLL;
  }
  return { timeOffset, direction: KeyDirection.West, type: KeyEventType.Down };
}

export function writeMoves(cube: OtherCube, moves: readonly ShadowMove[]): void {
  const recording = readRecording(cube.keyEvents);
  if (!recording) {
    return;
  }
  const change = getMovesEnd(moves) - getMovesEnd(recording.moves);
  const isStaying = doesStay(cube);
  let { end } = recording;
  if (end && !isStaying) {
    end = { ...end, timeOffset: end.timeOffset + change };
  }
  let time = 0;
  cube.keyEvents = moves.flatMap(({ wait, direction, hold }) => {
    const pressTime = time + wait;
    time = pressTime + hold;
    return [
      { timeOffset: pressTime, direction, type: KeyEventType.Down },
      { timeOffset: time, direction, type: KeyEventType.Up },
    ];
  });
  if (end) {
    cube.keyEvents.push(end);
  }
}

export function setStays(cube: OtherCube, isStaying: boolean): void {
  const recording = readRecording(cube.keyEvents);
  if (!recording || isStaying === doesStay(cube)) {
    return;
  }
  if (recording.end) {
    cube.keyEvents.pop();
  }
  cube.keyEvents.push(createEnd(recording.moves, isStaying));
}

type RolledBlock = { end: Vector; ticks: number };
/** isExact is false when the press does not match its blocks. */
export type TracedMove = { blocks: RolledBlock[]; isExact: boolean };

/** A climb takes two rolls, and a fall must end before the next roll. */
function rollFrom(support: MapSupport, from: Vector, direction: number): RolledBlock {
  const end = findRollEnd(support, from, direction);
  if (end.z > from.z) {
    return { end, ticks: TICKS_PER_ROLL * 2 };
  }
  return { end, ticks: TICKS_PER_ROLL + getFallTicks(from.z - end.z) };
}

/** Past halfway the cube tips over by itself. */
function getShortestPress(from: Vector, { end }: RolledBlock): number {
  if (end.z > from.z) {
    return TICKS_PER_ROLL * 1.5;
  }
  return TICKS_PER_ROLL / 2;
}

function traceMove(support: MapSupport, start: Vector, { direction, hold }: ShadowMove): TracedMove {
  const blocks: RolledBlock[] = [];
  let from = start;
  let ticksLeft = hold;
  while (ticksLeft > 0) {
    const block = rollFrom(support, from, direction);
    if (isSameCell(block.end, from) || ticksLeft < getShortestPress(from, block)) {
      break;
    }
    blocks.push(block);
    ticksLeft -= block.ticks;
    from = block.end;
  }
  return { blocks, isExact: ticksLeft === 0 };
}

export function traceMoves(support: MapSupport, cube: OtherCube): TracedMove[] {
  let from = cube.cubePosition;
  return (readMoves(cube) ?? []).map((move) => {
    const traced = traceMove(support, from, move);
    from = traced.blocks.at(-1)?.end ?? from;
    return traced;
  });
}

export function tracePath(support: MapSupport, cube: OtherCube): Vector[] {
  return [{ ...cube.cubePosition }, ...traceMoves(support, cube).flatMap(({ blocks }) => blocks.map(({ end }) => ({ ...end })))];
}

function getPressLength(support: MapSupport, start: Vector, direction: number, blockCount: number): number {
  let from = start;
  let ticks = 0;
  for (let count = 0; count < blockCount; count++) {
    const block = rollFrom(support, from, direction);
    ticks += block.ticks;
    from = block.end;
  }
  return ticks;
}

export function setMoveLength(support: MapSupport, cube: OtherCube, index: number, blockCount: number): void {
  const moves = readMoves(cube)!;
  const start = traceMoves(support, cube).slice(0, index).flatMap(({ blocks }) => blocks).at(-1)?.end ?? cube.cubePosition;
  moves[index]!.hold = getPressLength(support, start, moves[index]!.direction, blockCount);
  writeMoves(cube, moves);
}

export function addRoll(support: MapSupport, cube: OtherCube, direction: number, blockCount: number): void {
  const moves = readMoves(cube);
  if (!moves) {
    return;
  }
  const hold = getPressLength(support, tracePath(support, cube).at(-1)!, direction, blockCount);
  const last = moves.at(-1);
  // Rolling on in one direction is a single longer press.
  if (last?.direction === direction) {
    last.hold += hold;
  } else {
    moves.push({ wait: DEFAULT_WAIT_TICKS, direction, hold });
  }
  writeMoves(cube, moves);
}

export function removeLastRoll(support: MapSupport, cube: OtherCube): void {
  const moves = readMoves(cube);
  const last = moves?.at(-1);
  if (!moves || !last) {
    return;
  }
  const { blocks } = traceMoves(support, cube).at(-1)!;
  last.hold = blocks.slice(0, -1).reduce((ticks, block) => ticks + block.ticks, 0);
  if (last.hold === 0) {
    moves.pop();
  }
  writeMoves(cube, moves);
}

/** The same cell when blocked. */
export function findRollEnd(support: MapSupport, from: Vector, direction: number): Vector {
  const step = DIRECTION_STEPS[direction]!;
  const end = { x: from.x + step.x, y: from.y + step.y, z: from.z };
  if (support.isBlock(end)) {
    end.z++;
    if (support.isBlock(end) || support.isBlock({ ...from, z: end.z })) {
      return { ...from };
    }
    return end;
  }
  while (end.z > LOWEST_CELL && !support.isSupported(end)) {
    end.z--;
  }
  return end;
}

function findDirection(from: Vector, to: Vector): number {
  const across = to.x - from.x;
  const along = to.y - from.y;
  if (Math.abs(across) >= Math.abs(along)) {
    if (across < 0) {
      return KeyDirection.West;
    }
    return KeyDirection.East;
  }
  if (along < 0) {
    return KeyDirection.North;
  }
  return KeyDirection.South;
}

/** Going straight back shortens the path. */
export function drawPathTo(support: MapSupport, cube: OtherCube, cell: Vector): void {
  for (let roll = 0; roll < MAX_DRAWN_ROLLS; roll++) {
    const path = tracePath(support, cube);
    const end = path.at(-1)!;
    if (end.x === cell.x && end.y === cell.y) {
      return;
    }
    const direction = findDirection(end, cell);
    const step = DIRECTION_STEPS[direction]!;
    const previous = path.at(-2);
    if (previous && previous.x === end.x + step.x && previous.y === end.y + step.y) {
      removeLastRoll(support, cube);
      continue;
    }
    if (isSameCell(findRollEnd(support, end, direction), end)) {
      return;
    }
    addRoll(support, cube, direction, 1);
  }
}
