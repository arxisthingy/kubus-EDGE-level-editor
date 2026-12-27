/**
 * Purpose: what each tool points at, looks like and does.
 * State: none.
 * Public API: TOOLS, Tool, ToolName, isPlacementTool, isPlacedOnGround, findToolTarget.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { pickStandingCell } from "../src/editor/elementPicking.ts";
import { placeElement } from "../src/editor/elements.ts";
import type { ElementKind, ElementRef } from "../src/editor/elements.ts";
import { setShapeSize } from "../src/editor/platformShape.ts";
import { isBlockAt, isInsideMap } from "../src/editor/mapCells.ts";
import { eraseBlocks, fillBlocks, growMap, placeExit, placeSpawn, togglePrism } from "../src/editor/mapEditing.ts";
import type { CellArea } from "../src/editor/mapEditing.ts";
import { pickCell, pickInLayer } from "../src/editor/mapPicking.ts";
import type { Ray } from "../src/editor/mapPicking.ts";
import type { Pointing } from "../src/editor/mapSlice.ts";
import type { Level, Vector } from "../src/level/levelTypes.ts";
import type { Selection } from "./selection.ts";
import { suggestViewAction } from "./viewActions.ts";

const EXIT_RADIUS = 1;
const ZONE_RADIUS = 1;
const PLACED_COLOR = "#dba570";

export type ToolName = "select" | "block" | "erase" | "spawn" | "exit" | "prism" | "move" | ElementKind;

export type Tool = {
  hint: string;
  more?: string;
  color: string;
  canDrag: boolean;
  radius: number;
  findTarget: (level: Level, ray: Ray) => Vector | null;
  /** Distance from the chosen height. Null for tools that work on the ground. */
  heightOffset: number | null;
  /** Acts on blocks instead of free cells. */
  erases?: boolean;
  apply: (session: EditorSession, selection: Selection, area: CellArea) => void;
};

function findFreeCell(level: Level, ray: Ray): Vector | null {
  const picked = pickCell(level, ray);
  if (!picked || !isInsideMap(level.size, picked.free)) {
    return null;
  }
  return picked.free;
}

/** Blocks and platforms lie under their height. */
const BELOW_HEIGHT = -1;

export function findToolTarget(tool: Tool, { seen, sight, ground, cell }: Pointing, height: number | null): Vector | null {
  if (cell) {
    return findSliceTarget(tool, seen, ground, cell);
  }
  if (height === null || tool.heightOffset === null) {
    return tool.findTarget(seen, sight);
  }
  const target = pickInLayer(seen.size, sight, height + tool.heightOffset);
  if (!target || isBlockAt(seen, target)) {
    return null;
  }
  return target;
}

/** In an upright slice most things go exactly where the pointer is. */
function findSliceTarget(tool: Tool, seen: Level, ground: Ray, cell: Vector): Vector | null {
  const isTaken = isBlockAt(seen, cell);
  if (tool.erases) {
    return pickIf(isTaken, cell);
  }
  if (tool.heightOffset === BELOW_HEIGHT) {
    return pickIf(!isTaken, cell);
  }
  if (tool.heightOffset !== null && !isTaken) {
    return cell;
  }
  return tool.findTarget(seen, ground);
}

function pickIf(isFitting: boolean, cell: Vector): Vector | null {
  if (!isFitting) {
    return null;
  }
  return cell;
}

type Place = (level: Level) => ElementRef;

function placeAndSelect(session: EditorSession, selection: Selection, kind: ElementKind, place: Place): void {
  let placed: ElementRef | null = null;
  session.edit((level) => {
    placed = place(level);
  });
  selection.select(placed);
  const next = suggestViewAction(session.level, kind);
  if (next) {
    selection.startViewAction(next, true);
  }
}

function createPlacementTool(kind: ElementKind, hint: string, radius = 0): Tool {
  return {
    hint,
    color: PLACED_COLOR,
    canDrag: false,
    radius,
    findTarget: pickStandingCell,
    heightOffset: null,
    apply: (session, selection, area) => placeAndSelect(session, selection, kind, (level) => placeElement(level, kind, area.from)),
  };
}

/** A falling platform's position is the cell above it. */
function createFallingTool(hint: string): Tool {
  return {
    ...createPlacementTool("falling", hint),
    findTarget: findFreeCell,
    heightOffset: BELOW_HEIGHT,
    apply: (session, selection, { from }) =>
      placeAndSelect(session, selection, "falling", (level) => {
        growMap(level, from.z);
        return placeElement(level, "falling", { ...from, z: from.z + 1 });
      }),
  };
}

function placePlatform(level: Level, { from, to }: CellArea): ElementRef {
  growMap(level, Math.max(from.z, to.z));
  const corner = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) + 1 };
  const placed = placeElement(level, "platform", corner);
  const size = { x: Math.abs(to.x - from.x) + 1, y: Math.abs(to.y - from.y) + 1, z: Math.abs(to.z - from.z) + 1 };
  setShapeSize(level, placed.index, size);
  return placed;
}

function createPlatformTool(hint: string): Tool {
  return {
    ...createPlacementTool("platform", hint),
    canDrag: true,
    findTarget: findFreeCell,
    heightOffset: BELOW_HEIGHT,
    apply: (session, selection, area) => placeAndSelect(session, selection, "platform", (level) => placePlatform(level, area)),
  };
}

const PLACEMENT_TOOLS: Record<ElementKind, Tool> = {
  platform: createPlatformTool("Click or drag to make a platform."),
  falling: createFallingTool("Click to add a platform that falls under the cube."),
  button: createPlacementTool("button", "Click a block or platform to put a button on it."),
  bumper: createPlacementTool("bumper", "Click a block to add a bumper."),
  checkpoint: createPlacementTool("checkpoint", "Click a block to add a checkpoint.", ZONE_RADIUS),
  resizer: createPlacementTool("resizer", "Click a block to add a pad that changes the cube's size."),
  camera: createPlacementTool("camera", "Click a block to change the view around it.", ZONE_RADIUS),
  shadow: createPlacementTool("shadow", "Click a block to add a shadow cube."),
};

export const TOOLS: Record<ToolName, Tool> = {
  ...PLACEMENT_TOOLS,
  select: {
    hint: "Click a part to change it, drag it to move it.",
    color: "#ffb347",
    canDrag: false,
    radius: 0,
    findTarget: () => null,
    heightOffset: null,
    apply: () => {},
  },
  move: {
    hint: "Drag anything, or click it and drag an arrow.",
    more: "Shift-drag marks blocks, to move them together or make a platform of them. Dragging empty space moves the view.",
    color: "#ffb347",
    canDrag: false,
    radius: 0,
    findTarget: () => null,
    heightOffset: null,
    apply: () => {},
  },
  block: {
    hint: "Click or drag to add blocks.",
    color: PLACED_COLOR,
    canDrag: true,
    radius: 0,
    findTarget: findFreeCell,
    heightOffset: BELOW_HEIGHT,
    apply: (session, _selection, area) =>
      session.edit((level) => {
        growMap(level, Math.max(area.from.z, area.to.z));
        fillBlocks(level, area);
      }),
  },
  erase: {
    hint: "Click a block or part to remove it.",
    more: "Drag to remove an area of blocks.",
    color: "#e5534b",
    canDrag: true,
    radius: 0,
    findTarget: (level, ray) => pickCell(level, ray)?.block ?? null,
    heightOffset: null,
    erases: true,
    apply: (session, _selection, area) => session.edit((level) => eraseBlocks(level, area)),
  },
  spawn: {
    hint: "Click where the cube lands at the start.",
    color: "#7fd4ff",
    canDrag: false,
    radius: 0,
    findTarget: pickStandingCell,
    heightOffset: null,
    apply: (session, _selection, area) => session.edit((level) => placeSpawn(level, area.from)),
  },
  exit: {
    hint: "Click where the middle of the exit goes.",
    color: "#e0808b",
    canDrag: false,
    radius: EXIT_RADIUS,
    findTarget: pickStandingCell,
    heightOffset: null,
    apply: (session, _selection, area) => session.edit((level) => placeExit(level, area.from)),
  },
  prism: {
    hint: "Click to add a prism, and again to remove it.",
    color: "#ffd21f",
    canDrag: false,
    radius: 0,
    findTarget: pickStandingCell,
    heightOffset: 0,
    apply: (session, _selection, area) => session.edit((level) => togglePrism(level, area.from)),
  },
};

/** True for things that stand in the cell instead of filling it. */
export function isPlacedOnGround(name: ToolName): boolean {
  return TOOLS[name].findTarget === pickStandingCell;
}

export function isPlacementTool(name: ToolName): name is ElementKind {
  return name in PLACEMENT_TOOLS;
}
