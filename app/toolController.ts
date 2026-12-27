/**
 * Purpose: turn pointer actions in the view into map edits.
 * State: the chosen tool and the gesture in progress.
 * Public API: ToolController.
 */
import { turnIntoBlocks } from "../src/editor/blockPlatform.ts";
import type { Axis } from "../src/editor/axisDrag.ts";
import type { EditorSession } from "../src/editor/editorSession.ts";
import { pickElement } from "../src/editor/elementPicking.ts";
import { getElementPosition } from "../src/editor/elements.ts";
import { countStops, removeStop } from "../src/editor/platformPath.ts";
import { removePart } from "../src/editor/platformShape.ts";
import { MAX_MAP_HEIGHT } from "../src/editor/mapEditing.ts";
import type { CellArea } from "../src/editor/mapEditing.ts";
import { isSameCell } from "../src/editor/mapCells.ts";
import { pickCell } from "../src/editor/mapPicking.ts";
import { isUpright, pickCorner } from "../src/editor/mapSlice.ts";
import type { Pointing } from "../src/editor/mapSlice.ts";
import type { Vector } from "../src/level/levelTypes.ts";
import { MoveTool } from "./moveTool.ts";
import type { Gesture } from "./moveTool.ts";
import type { PasteTool } from "./pasteTool.ts";
import { PlacingHeight } from "./placingHeight.ts";
import type { HeightUse } from "./placingHeight.ts";
import { describeArea } from "./areaText.ts";
import type { ViewAngle } from "./scene/gameView.ts";
import type { MapView } from "./scene/mapView.ts";
import type { Selection } from "./selection.ts";
import type { SimulationPlayer } from "./simulationPlayer.ts";
import { findToolTarget, isPlacedOnGround, isPlacementTool, TOOLS } from "./tools.ts";
import type { ToolName } from "./tools.ts";
import { turnAxis, VIEW_ANGLES } from "./viewAngles.ts";
import { getLastStopHeight, VIEW_ACTIONS } from "./viewActions.ts";

/** Other tools use a click on a stop themselves. */
const STOP_TOOLS: ReadonlySet<ToolName> = new Set(["select", "move", "platform"]);
/** One mouse notch goes past this. Touchpads send many small steps. */
const WHEEL_STEP = 60;
const MOVE_VIEW_HELP = "Middle-drag moves the view, scroll zooms.";
const RAISE_HELP = "Shift-scroll, Page Up and Page Down change the height. While you drag blocks or a platform, they make it taller.";
const DEEPER_HELP = "Shift-scroll, Page Up and Page Down go to the next row.";

const FLOOR_HEIGHT = 1;

type WantedBlock = { blocks: readonly Vector[]; choose: (block: Vector | null) => void };

export class ToolController {
  private readonly session: EditorSession;
  private readonly selection: Selection;
  private readonly view: MapView;
  private readonly player: SimulationPlayer;
  private readonly canvas: HTMLCanvasElement;
  private readonly moveTool: MoveTool;
  private readonly pasteTool: PasteTool;
  private readonly height: PlacingHeight;
  /** Lets a new height show without moving the pointer. */
  private pointer: PointerEvent | null = null;
  private turned = 0;
  /** While set, clicks only choose one of these blocks. */
  private wanted: WantedBlock | null = null;
  private toolName: ToolName = "block";
  private angle: ViewAngle = "game";
  private gesture: Gesture | null = null;

  constructor(canvas: HTMLCanvasElement, session: EditorSession, selection: Selection, view: MapView, player: SimulationPlayer, pasteTool: PasteTool, onHold: () => void) {
    this.canvas = canvas;
    this.session = session;
    this.selection = selection;
    this.view = view;
    this.player = player;
    this.pasteTool = pasteTool;
    this.moveTool = new MoveTool(session, selection, view, onHold);
    this.height = new PlacingHeight((steps) => this.raise(steps), () => this.followGround(), () => this.showPointed());
    // Must run before the view's own controls on the same canvas.
    canvas.addEventListener("pointerdown", (event) => this.start(event), { capture: true });
    canvas.addEventListener("pointermove", (event) => this.move(event));
    canvas.addEventListener("pointerup", (event) => this.finish(event));
    canvas.addEventListener("pointercancel", () => this.cancel());
    canvas.addEventListener("pointerleave", () => this.leave());
    // Runs first, so Shift keeps the wheel from zooming.
    canvas.addEventListener("wheel", (event) => this.turnWheel(event), { capture: true, passive: false });
    canvas.addEventListener("contextmenu", (event) => event.preventDefault());
  }

  get hint(): string {
    if (this.player.isRunning) {
      return this.player.hint;
    }
    if (this.wanted) {
      return "Click one of the marked blocks. Escape stops.";
    }
    if (this.pasteTool.isActive) {
      return this.pasteTool.hint;
    }
    if (this.selection.viewAction) {
      return VIEW_ACTIONS[this.selection.viewAction].hint;
    }
    return TOOLS[this.toolName].hint;
  }

  get help(): string {
    const lines = [this.more, this.heightHelp, VIEW_ANGLES[this.angle].help, MOVE_VIEW_HELP];
    return lines.filter((line) => line !== "").join("\n");
  }

  private get more(): string {
    if (this.player.isRunning) {
      return this.player.more;
    }
    if (this.pasteTool.isActive) {
      return this.pasteTool.more;
    }
    if (this.selection.viewAction) {
      return VIEW_ACTIONS[this.selection.viewAction].more ?? "";
    }
    return TOOLS[this.toolName].more ?? "";
  }

  private get heightHelp(): string {
    if (this.player.isRunning) {
      return "";
    }
    if (isUpright(this.height.slice)) {
      return DEEPER_HELP;
    }
    if (this.getHeightUse() === null) {
      return "";
    }
    return RAISE_HELP;
  }

  chooseTool(toolName: ToolName): void {
    this.toolName = toolName;
    this.canvas.dataset["tool"] = toolName;
    this.pasteTool.stop();
    this.moveTool.setActive(toolName === "move");
    this.selection.stopViewAction();
    this.cancel();
  }

  cancel(): void {
    this.gesture = null;
    this.showIdle();
  }

  release(): void {
    this.moveTool.release();
    this.cancel();
  }

  removeHeld(): void {
    const { element, stop } = this.selection;
    if (this.player.isRunning || !element || stop === null || countStops(this.session.level.movingPlatforms[element.index]!) < 2) {
      this.removeSelected();
      return;
    }
    this.cancel();
    this.selection.selectStop(null);
    this.session.edit((level) => removeStop(level.movingPlatforms[element.index]!, stop));
  }

  turnIntoBlocks(): CellArea | null {
    const { element } = this.selection;
    if (this.player.isRunning || element?.kind !== "platform") {
      return null;
    }
    let area: CellArea | null = null;
    this.cancel();
    this.selection.select(null);
    this.session.edit((level) => {
      area = turnIntoBlocks(level, element.index);
    });
    return area;
  }

  removeSelected(): void {
    const { element } = this.selection;
    if (this.player.isRunning) {
      return;
    }
    this.cancel();
    if (!element) {
      this.moveTool.removeHeld();
      return;
    }
    this.selection.select(null);
    this.session.edit((level) => removePart(level, element));
  }

  /** The axis is that of the 3D view. Flat views turn it. */
  nudge(axis: Axis, blocks: number): boolean {
    const turned = turnAxis(this.angle, axis, blocks);
    return !this.player.isRunning && !this.gesture && this.moveTool.nudge(turned.axis, turned.blocks);
  }

  setAngle(angle: ViewAngle): void {
    this.cancel();
    const { element } = this.selection;
    if (this.angle === "game" || element) {
      this.height.include((element && getElementPosition(this.session.level, element)) ?? this.view.middleCell);
    }
    this.angle = angle;
    this.height.setAngle(angle);
    this.view.setAngle(angle);
    this.showIdle();
  }

  lookAt(cell: Vector): void {
    this.height.include(cell);
    this.view.lookAtCell(cell);
    this.showIdle();
  }

  /** Null stops asking. */
  askForBlock(blocks: readonly Vector[] | null, choose: WantedBlock["choose"]): void {
    this.wanted = blocks && { blocks, choose };
    this.showIdle();
  }

  stopAsking(): boolean {
    const { wanted } = this;
    this.wanted = null;
    wanted?.choose(null);
    return wanted !== null;
  }

  private findWanted(pointing: Pointing): Vector | null {
    const block = pickCell(pointing.seen, pointing.sight)?.block;
    return this.wanted?.blocks.find((wanted) => block && isSameCell(wanted, block)) ?? null;
  }

  get markedArea(): CellArea | null {
    return this.moveTool.markedArea;
  }

  /** Needs the Move tool, which holds the blocks. */
  mark(area: CellArea): void {
    this.moveTool.mark(area);
  }

  /** Returns false when there is nothing to raise. */
  raise(steps: number): boolean {
    if (this.player.isRunning) {
      return false;
    }
    if (this.gesture) {
      this.gesture.raise?.(steps);
      return this.gesture.raise !== undefined;
    }
    const isRaised = this.height.raise(steps, this.getShownHeight());
    if (isRaised) {
      this.showPointed();
    }
    return isRaised;
  }

  followGround(): boolean {
    const hasChanged = this.height.follow();
    this.showPointed();
    return hasChanged;
  }

  private getHeightUse(): HeightUse | null {
    const { viewAction } = this.selection;
    if (viewAction === "addStop") {
      return "stop";
    }
    if (this.pasteTool.isActive) {
      return "tool";
    }
    if (this.player.isRunning || viewAction || TOOLS[this.toolName].heightOffset === null) {
      return null;
    }
    return "tool";
  }

  private getShownHeight(): number {
    const { element, viewAction } = this.selection;
    const { level } = this.session;
    if (element && viewAction === "addStop") {
      return getLastStopHeight(level, element);
    }
    if (!this.pointer) {
      return FLOOR_HEIGHT;
    }
    let tool = TOOLS[this.toolName];
    if (this.pasteTool.isActive) {
      tool = TOOLS.block;
    }
    const { seen, ground } = this.view.point(this.pointer);
    const target = tool.findTarget(seen, ground);
    if (!target) {
      return FLOOR_HEIGHT;
    }
    return target.z - (tool.heightOffset ?? 0);
  }

  private showWorkingPlace(): void {
    let { slice } = this.height;
    if (this.player.isRunning) {
      slice = null;
    }
    this.view.setSlice(slice);
    this.view.showGrid(this.height.current);
  }

  private showPointed(): void {
    this.showWorkingPlace();
    if (this.pointer) {
      this.showTarget(this.pointer, this.view.point(this.pointer));
    }
  }

  private turnWheel(event: WheelEvent): void {
    if (!event.shiftKey) {
      return;
    }
    event.preventDefault();
    event.stopImmediatePropagation();
    // Browsers turn a wheel with Shift into sideways scrolling.
    this.turned += event.deltaY || event.deltaX;
    if (Math.abs(this.turned) >= WHEEL_STEP) {
      const steps = -Math.sign(this.turned);
      this.turned = 0;
      this.raise(steps);
    }
  }

  private leave(): void {
    this.pointer = null;
    this.showIdle();
  }

  showIdle(): void {
    this.height.setUse(this.getHeightUse(), this.session.level.size);
    this.showWorkingPlace();
    if (this.gesture) {
      return;
    }
    if (this.player.isRunning || this.selection.viewAction || this.pasteTool.isActive) {
      this.view.moveClip(null);
      this.view.showArrows(null);
      this.view.showPreview(null);
      return;
    }
    this.moveTool.showHeld();
  }

  private start(event: PointerEvent): void {
    this.cancel();
    this.view.setLeftButtonPans(false);
    if (event.button !== 0) {
      return;
    }
    const pointing = this.view.point(event);
    if (this.player.isRunning) {
      this.player.press(pointing.sight);
      return;
    }
    if (this.wanted) {
      const block = this.findWanted(pointing);
      if (block) {
        this.wanted.choose(block);
      }
      return;
    }
    if (this.pasteTool.isActive) {
      this.pasteTool.press(pointing, this.height.current);
      return;
    }
    if (this.selection.viewAction) {
      const isDone = this.startViewAction(pointing);
      if (isDone) {
        this.canvas.setPointerCapture(event.pointerId);
        return;
      }
    }
    this.gesture = this.startTool(event, pointing);
    if (this.gesture) {
      this.canvas.setPointerCapture(event.pointerId);
    }
    this.showIdle();
  }

  /** Returns false when a suggested action was missed, so the tool gets the click. */
  private startViewAction(pointing: Pointing): boolean {
    const { element, viewAction, isActionSuggested } = this.selection;
    const action = VIEW_ACTIONS[viewAction!];
    // One stroke, so the whole drag undoes at once.
    const stroke = {};
    const changed = action.apply(this.session, element!, pointing, stroke, this.height.current);
    if (!changed) {
      if (isActionSuggested && action.missGoesToTool) {
        this.selection.stopViewAction();
        return false;
      }
    } else if (action.isOnce) {
      this.selection.select(changed);
      return true;
    } else {
      this.selection.follow(changed);
    }
    const { draw } = action;
    if (draw) {
      this.gesture = { move: (pointer) => draw(this.session, element!, pointer, stroke), finish: () => {} };
    }
    return true;
  }

  private startTool(event: PointerEvent, pointing: Pointing): Gesture | null {
    const held = this.moveTool.startArrow(event, pointing) ?? (STOP_TOOLS.has(this.toolName) && this.moveTool.startStop(event, pointing));
    if (held) {
      return held;
    }
    if (this.toolName === "move") {
      return this.moveTool.start(event, pointing);
    }
    const element = pickElement(pointing.seen, pointing.sight);
    if (this.toolName === "select") {
      this.selection.select(element);
      return element && this.moveTool.grab({ kind: "element", element }, pointing);
    }
    if (element && this.toolName === "erase") {
      this.selection.select(null);
      this.session.edit((level) => removePart(level, element));
      return null;
    }
    // At a height of its own the tool places things in front of others.
    const isOnGround = this.height.current === null;
    if (element && isOnGround && isPlacementTool(this.toolName) && element.kind === this.toolName) {
      this.selection.select(element);
      return null;
    }
    return this.startArea(pointing);
  }

  private startArea(pointing: Pointing): Gesture | null {
    const tool = TOOLS[this.toolName];
    const from = findToolTarget(tool, pointing, this.height.current);
    if (!from) {
      return null;
    }
    const area: CellArea = { from, to: from };
    this.showArea(area);
    let floor = from.z;
    if (tool.erases) {
      floor++;
    }
    const { size } = this.session.level;
    const slice = this.view.shownSlice;
    return {
      move: (pointer) => {
        if (tool.canDrag) {
          area.to = pickCorner(size, pointer, area, floor, slice) ?? area.to;
        }
        this.showArea(area);
      },
      raise: (blocks) => {
        if (tool.canDrag && !isUpright(slice)) {
          area.to = { ...area.to, z: Math.min(MAX_MAP_HEIGHT - 1, Math.max(0, area.to.z + blocks)) };
          this.showArea(area);
        }
      },
      finish: () => tool.apply(this.session, this.selection, area),
    };
  }

  private move(event: PointerEvent): void {
    if (this.player.isRunning) {
      return;
    }
    this.pointer = event;
    const pointing = this.view.point(event);
    this.height.showPointed(this.getShownHeight());
    if (this.gesture) {
      this.gesture.move(pointing);
      return;
    }
    if (event.buttons === 0) {
      this.showTarget(event, pointing);
    }
  }

  private finish(event: PointerEvent): void {
    const { gesture } = this;
    if (event.button !== 0 || !gesture) {
      return;
    }
    this.gesture = null;
    gesture.finish();
    this.showIdle();
  }

  private showTarget(event: PointerEvent, pointing: Pointing): void {
    if (this.wanted) {
      this.showPlace(this.findWanted(pointing), TOOLS.select.color);
      return;
    }
    if (this.pasteTool.isActive) {
      this.pasteTool.hover(pointing, this.height.current);
      return;
    }
    const { element, viewAction } = this.selection;
    if (viewAction && element) {
      this.showPlace(VIEW_ACTIONS[viewAction].findPreview(this.session.level, element, pointing, this.height.current), TOOLS.select.color);
      return;
    }
    if (this.moveTool.hoverArrow(event) || (STOP_TOOLS.has(this.toolName) && this.moveTool.hoverStop(pointing))) {
      return;
    }
    if (this.toolName === "move") {
      this.moveTool.hover(pointing);
      return;
    }
    const target = findToolTarget(TOOLS[this.toolName], pointing, this.height.current);
    if (target) {
      this.showArea({ from: target, to: target });
    } else {
      this.view.showPreview(null);
    }
  }

  private showPlace(place: Vector | CellArea | null, color: string): void {
    if (place && "from" in place) {
      this.view.showPreview({ ...place, color, text: describeArea(place) });
      return;
    }
    this.view.showPreview(place && { from: place, to: place, color });
  }

  private showArea({ from, to }: CellArea): void {
    const { color, radius } = TOOLS[this.toolName];
    this.view.showPreview({
      from: { x: Math.min(from.x, to.x) - radius, y: Math.min(from.y, to.y) - radius, z: from.z },
      to: { x: Math.max(from.x, to.x) + radius, y: Math.max(from.y, to.y) + radius, z: to.z },
      color,
      text: this.describe({ from, to }),
    });
  }

  /** Blocks are measured at their top, prisms and parts at the ground below them. */
  private describe({ from, to }: CellArea): string {
    if (isPlacedOnGround(this.toolName)) {
      return describeArea({ from: { ...from, z: from.z - 1 }, to: { ...to, z: to.z - 1 } });
    }
    return describeArea({ from, to });
  }
}
