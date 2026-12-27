/**
 * Purpose: what clicking in the view does while the selected element is being extended.
 * State: none.
 * Public API: VIEW_ACTIONS, ViewActionTool, suggestViewAction, getLastStopHeight.
 */
import { addButtonAction } from "../src/editor/buttonActions.ts";
import type { LinkKind, LinkTarget } from "../src/editor/buttonActions.ts";
import { getMainButton, joinButtons } from "../src/editor/buttonGroups.ts";
import type { EditorSession } from "../src/editor/editorSession.ts";
import type { ViewAction } from "../src/editor/fieldBuilders.ts";
import { getHitSide, listShapeBoxes, pickElement, pickPiece, pickStandingCell } from "../src/editor/elementPicking.ts";
import { getElementPosition, isSameElement, listElements, placeElement } from "../src/editor/elements.ts";
import type { ElementKind, ElementRef } from "../src/editor/elements.ts";
import { getDistance, isBlockAt, isSameCell } from "../src/editor/mapCells.ts";
import type { CellArea } from "../src/editor/mapEditing.ts";
import { getMovableArea } from "../src/editor/moving.ts";
import { shiftArea } from "../src/editor/dragging.ts";
import { getLead, listMembers } from "../src/editor/platformGroup.ts";
import { addPiece, joinPlatforms, takeLastPiece, takePiece } from "../src/editor/platformShape.ts";
import { pickOnLayer } from "../src/editor/mapPicking.ts";
import type { Pointing } from "../src/editor/mapSlice.ts";
import { MapSupport } from "../src/editor/mapSupport.ts";
import { addStop, countStops, removeLastStop } from "../src/editor/platformPath.ts";
import { listParts } from "../src/editor/platformTrail.ts";
import { addRoll, drawPathTo, removeLastRoll, tracePath } from "../src/editor/shadowMoves.ts";
import { KeyDirection } from "../src/level/levelTypes.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";

const LINKABLE: readonly LinkKind[] = ["platform", "bumper", "button"];

type Change = (level: Level, element: ElementRef) => void;

export type ViewActionTool = {
  hint: string;
  more?: string;
  start: string;
  /** Null when a click would do nothing. */
  findPreview: (level: Level, element: ElementRef, pointing: Pointing, height: number | null) => Vector | CellArea | null;
  /** Returns the element with its current index, or null when the click missed. */
  apply: (session: EditorSession, element: ElementRef, pointing: Pointing, stroke: object, height: number | null) => ElementRef | null;
  draw?: (session: EditorSession, element: ElementRef, pointing: Pointing, stroke: object) => void;
  listTargets?: (level: Level, element: ElementRef) => ElementRef[];
  removeLast?: { label: string; apply: Change };
  steer?: (level: Level, element: ElementRef, direction: number) => void;
  /** Ends after one click. */
  isOnce?: boolean;
  /** When only suggested, a missed click goes to the tool. */
  missGoesToTool?: boolean;
};

export function getLastStopHeight(level: Level, { index }: ElementRef): number {
  const platform = level.movingPlatforms[index]!;
  return platform.waypoints[countStops(platform) - 1]!.position.z;
}

/** Uses the last stop's height unless one is chosen. */
function findStop(level: Level, element: ElementRef, pointing: Pointing, chosenHeight: number | null): Vector | null {
  const height = chosenHeight ?? getLastStopHeight(level, element);
  return pickOnLayer(level.size, pointing.ground, height, height);
}

function getStopArea(level: Level, element: ElementRef, stop: Vector): CellArea {
  const start = getElementPosition(level, element);
  const step = { x: stop.x - start.x, y: stop.y - start.y, z: stop.z - start.z };
  return shiftArea(getMovableArea(level, { kind: "element", element }), step);
}

type PieceTarget = { kind: "add"; cell: Vector } | { kind: "join"; index: number };

/** Upright slices show the free cells themselves. */
function findBesideTarget(level: Level, element: ElementRef, cell: Vector): PieceTarget | null {
  const place = { ...cell, z: cell.z + 1 };
  const distances = listMembers(level, element.index).map((index) => getDistance(getElementPosition(level, { kind: "platform", index }), place));
  if (Math.min(...distances) !== 1 || isBlockAt(level, cell)) {
    return null;
  }
  return { kind: "add", cell: place };
}

/** A free cell beside the platform, or another platform to join. */
function findPieceTarget(level: Level, element: ElementRef, pointing: Pointing): PieceTarget | null {
  const index = pickPiece(pointing.seen, pointing.sight, ["platform"])?.ref.index;
  if (index === undefined) {
    return pointing.cell && findBesideTarget(level, element, pointing.cell);
  }
  const members = listMembers(level, element.index);
  if (!members.includes(index)) {
    return { kind: "join", index };
  }
  if (pointing.cell) {
    return null;
  }
  const position = getElementPosition(level, { kind: "platform", index });
  const side = getHitSide(pointing.sight, listShapeBoxes(level, element.index, 0)[members.indexOf(index)]!);
  const cell = { x: position.x + side.x, y: position.y + side.y, z: position.z + side.z };
  const isTaken = isBlockAt(level, getPlatformCell(cell)) || members.some((member) => isSameCell(getElementPosition(level, { kind: "platform", index: member }), cell));
  if (isTaken) {
    return null;
  }
  return { kind: "add", cell };
}

/** The only piece cannot be taken away. */
function findPiece(level: Level, element: ElementRef, pointing: Pointing): number | null {
  const index = pickPiece(pointing.seen, pointing.sight, ["platform"])?.ref.index;
  const members = listMembers(level, element.index);
  if (index === undefined || members.length < 2 || !members.includes(index)) {
    return null;
  }
  return index;
}

function applyPiece(session: EditorSession, element: ElementRef, pointing: Pointing): ElementRef | null {
  const target = findPieceTarget(session.level, element, pointing);
  if (!target) {
    return null;
  }
  let { index } = element;
  session.edit((level) => {
    if (target.kind === "join") {
      index = joinPlatforms(level, index, target.index);
    } else {
      addPiece(level, index, target.cell);
    }
  });
  return { ...element, index };
}

function findTarget(element: ElementRef, pointing: Pointing): LinkTarget | null {
  const target = pickElement(pointing.seen, pointing.sight, LINKABLE);
  if (!target || isSameElement(target, element)) {
    return null;
  }
  return target as LinkTarget;
}

type Roll = { direction: number; blockCount: number; end: Vector };

function findPathCell(level: Level, element: ElementRef, pointing: Pointing): { start: Vector; cell: Vector | null } {
  const start = tracePath(new MapSupport(level), level.otherCubes[element.index]!).at(-1)!;
  return { start, cell: pickOnLayer(level.size, pointing.ground, start.z, start.z) };
}

function findRoll(level: Level, element: ElementRef, pointing: Pointing): Roll | null {
  const { start, cell } = findPathCell(level, element, pointing);
  if (!cell) {
    return null;
  }
  const across = cell.x - start.x;
  const along = cell.y - start.y;
  const blockCount = Math.max(Math.abs(across), Math.abs(along));
  if (blockCount === 0) {
    return null;
  }
  if (Math.abs(across) >= Math.abs(along)) {
    return { direction: pickDirection(across, KeyDirection.West, KeyDirection.East), blockCount, end: { ...start, x: cell.x } };
  }
  return { direction: pickDirection(along, KeyDirection.North, KeyDirection.South), blockCount, end: { ...start, y: cell.y } };
}

function pickDirection(distance: number, backwards: number, forwards: number): number {
  if (distance < 0) {
    return backwards;
  }
  return forwards;
}

function findPartner(level: Level, element: ElementRef, pointing: Pointing): number | null {
  const partner = pickElement(pointing.seen, pointing.sight, ["button"]);
  if (!partner || getMainButton(level, partner.index) === getMainButton(level, element.index)) {
    return null;
  }
  return partner.index;
}

/** Platforms fill the cell below their position. */
function getPlatformCell(position: Vector): Vector {
  return { ...position, z: position.z - 1 };
}

function findButtonCell(level: Level, element: ElementRef, pointing: Pointing): Vector | null {
  const button = pickElement(pointing.seen, pointing.sight, ["button"]);
  if (button) {
    return getElementPosition(level, button);
  }
  const cell = pickStandingCell(pointing.seen, pointing.ground);
  const isTaken = cell !== null && listElements(level, "bumper").some((bumper) => isSameElement(bumper, element) && isAt(level, bumper, cell));
  if (isTaken) {
    return null;
  }
  return cell;
}

function isAt(level: Level, ref: ElementRef, cell: Vector): boolean {
  const { x, y, z } = getElementPosition(level, ref);
  return x === cell.x && y === cell.y && z === cell.z;
}

function connectButton(session: EditorSession, element: ElementRef, pointing: Pointing): ElementRef | null {
  const button = pickElement(pointing.seen, pointing.sight, ["button"]);
  const cell = findButtonCell(session.level, element, pointing);
  if (!cell) {
    return null;
  }
  session.edit((level) => {
    const { index } = button ?? placeElement(level, "button", cell);
    addButtonAction(level, getMainButton(level, index), element as LinkTarget);
  });
  return element;
}

export const VIEW_ACTIONS: Record<ViewAction, ViewActionTool> = {
  addStop: {
    hint: "Click where the platform goes next. Escape ends.",
    more: "Shift-scroll changes the height. Backspace takes the last stop away.",
    start: "Add stops",
    findPreview: (level, element, pointing, height) => {
      const stop = findStop(level, element, pointing, height);
      return stop && getStopArea(level, element, stop);
    },
    apply: (session, element, pointing, _stroke, height) => {
      const stop = findStop(session.level, element, pointing, height);
      if (!stop) {
        return null;
      }
      session.edit((level) => addStop(level.movingPlatforms[element.index]!, stop));
      return element;
    },
    removeLast: { label: "Remove last stop", apply: (level, { index }) => removeLastStop(level.movingPlatforms[index]!) },
  },
  addPiece: {
    hint: "Click a side of the platform to add a block. Escape ends.",
    more: "Click another platform to stick it on. They then move together. In the front and side views, click the free cell beside the platform.",
    start: "Add blocks",
    findPreview: (level, element, pointing) => {
      const target = findPieceTarget(level, element, pointing);
      if (target?.kind === "join") {
        return getMovableArea(level, { kind: "element", element: { kind: "platform", index: getLead(level, target.index) } });
      }
      return target && getPlatformCell(target.cell);
    },
    apply: applyPiece,
    listTargets: (level, element) => listParts(level, "platform").filter((target) => !isSameElement(target, element)),
    removeLast: { label: "Remove last block", apply: (level, { index }) => takeLastPiece(level, index) },
  },
  takePiece: {
    hint: "Click each block that should go. Escape ends.",
    start: "Take blocks away",
    findPreview: (level, element, pointing) => {
      const index = findPiece(level, element, pointing);
      if (index === null) {
        return null;
      }
      return getPlatformCell(getElementPosition(level, { kind: "platform", index }));
    },
    apply: (session, element, pointing) => {
      const piece = findPiece(session.level, element, pointing);
      if (piece === null) {
        return null;
      }
      let { index } = element;
      session.edit((level) => {
        index = takePiece(level, piece);
      });
      return { ...element, index };
    },
  },
  link: {
    hint: "Click each outlined part it should control. Escape ends.",
    start: "Choose what it controls",
    findPreview: (level, element, pointing) => {
      const target = findTarget(element, pointing);
      return target && getMovableArea(level, { kind: "element", element: target });
    },
    apply: (session, element, pointing) => {
      const target = findTarget(element, pointing);
      if (!target) {
        return null;
      }
      session.edit((level) => addButtonAction(level, element.index, target));
      return element;
    },
    listTargets: (level, element) => LINKABLE.flatMap((kind) => listParts(level, kind)).filter((target) => !isSameElement(target, element)),
    missGoesToTool: true,
  },
  chooseButton: {
    hint: "Click the button that starts it, or a block for a new one.",
    start: "Choose its button",
    findPreview: findButtonCell,
    apply: connectButton,
    listTargets: (level) => listElements(level, "button"),
    isOnce: true,
  },
  joinButton: {
    hint: "Click each button that must be pressed as well. Escape ends.",
    start: "Press together with",
    findPreview: (level, element, pointing) => {
      const partner = findPartner(level, element, pointing);
      if (partner === null) {
        return null;
      }
      return getElementPosition(level, { kind: "button", index: partner });
    },
    apply: (session, element, pointing) => {
      const partner = findPartner(session.level, element, pointing);
      if (partner === null) {
        return null;
      }
      let { index } = element;
      session.edit((level) => {
        index = joinButtons(level, element.index, partner);
      });
      return { kind: "button", index };
    },
    listTargets: (level, element) => {
      const main = getMainButton(level, element.index);
      return listElements(level, "button").filter(({ index }) => getMainButton(level, index) !== main);
    },
  },
  addRoll: {
    hint: "Drag from the cube to draw its path. Escape ends.",
    more: "You can also click ahead or use the arrow keys. Backspace goes one block back.",
    start: "Draw its path",
    findPreview: (level, element, pointing) => findRoll(level, element, pointing)?.end ?? null,
    apply: (session, element, pointing, stroke) => {
      const roll = findRoll(session.level, element, pointing);
      if (!roll) {
        return null;
      }
      session.edit((level) => addRoll(new MapSupport(level), level.otherCubes[element.index]!, roll.direction, roll.blockCount), stroke);
      return element;
    },
    draw: (session, element, pointing, stroke) => {
      const { start, cell } = findPathCell(session.level, element, pointing);
      if (cell && (cell.x !== start.x || cell.y !== start.y)) {
        session.edit((level) => drawPathTo(new MapSupport(level), level.otherCubes[element.index]!, cell), stroke);
      }
    },
    removeLast: { label: "Go one block back", apply: (level, { index }) => removeLastRoll(new MapSupport(level), level.otherCubes[index]!) },
    steer: (level, { index }, direction) => addRoll(new MapSupport(level), level.otherCubes[index]!, direction, 1),
  },
  placeTrigger: {
    hint: "Click where the player's cube starts it.",
    start: "Choose what starts it",
    findPreview: (_level, _element, pointing) => pickStandingCell(pointing.seen, pointing.ground),
    apply: (session, element, pointing) => {
      const cell = pickStandingCell(pointing.seen, pointing.ground);
      if (!cell) {
        return null;
      }
      session.edit((level) => (level.otherCubes[element.index]!.triggerPosition = cell));
      return element;
    },
    isOnce: true,
  },
};

/** Null when the part already works. */
export function suggestViewAction(level: Level, kind: ElementKind): ViewAction | null {
  if (kind === "platform") {
    return "addStop";
  }
  if (kind === "shadow") {
    return "addRoll";
  }
  const hasTarget = level.movingPlatforms.length > 0 || level.bumpers.length > 0;
  if (kind === "button" && hasTarget) {
    return "link";
  }
  return null;
}
