/**
 * Purpose: pick things up with the pointer, the arrows or the keyboard, and put them somewhere else.
 * State: what is held, so its arrows stay after the pointer lets go. Selected parts and stops are held through Selection.
 * Public API: MoveTool, Gesture.
 */
import { createAxisStep, findAxisStep, getAreaMiddle, grabAxis, listAxes } from "../src/editor/axisDrag.ts";
import type { Axis } from "../src/editor/axisDrag.ts";
import { findSliceStep, findStep, grabThing, NO_STEP, shiftArea } from "../src/editor/dragging.ts";
import type { EditorSession } from "../src/editor/editorSession.ts";
import { isSameCell } from "../src/editor/mapCells.ts";
import type { CellArea } from "../src/editor/mapEditing.ts";
import { pickCell } from "../src/editor/mapPicking.ts";
import { pickStop } from "../src/editor/elementPicking.ts";
import { isUpright, pickCorner, pickNearSlice } from "../src/editor/mapSlice.ts";
import type { Pointing } from "../src/editor/mapSlice.ts";
import { getMovableArea, isInMap, moveThing, pickMovable, removeThing } from "../src/editor/moving.ts";
import type { Movable } from "../src/editor/moving.ts";
import { isInsideArea } from "../src/editor/markedArea.ts";
import type { Vector } from "../src/level/levelTypes.ts";
import { describeArea } from "./areaText.ts";
import type { MapView } from "./scene/mapView.ts";
import type { Selection } from "./selection.ts";

const HELD_COLOR = "#ffb347";

export type Gesture = {
  move: (pointing: Pointing) => void;
  finish: () => void;
  raise?: (blocks: number) => void;
};

export class MoveTool {
  private readonly session: EditorSession;
  private readonly selection: Selection;
  private readonly view: MapView;
  private isActive = false;
  private readonly onHold: () => void;
  private held: Movable | null = null;
  private isMarked = false;

  constructor(session: EditorSession, selection: Selection, view: MapView, onHold: () => void) {
    this.onHold = onHold;
    this.session = session;
    this.selection = selection;
    this.view = view;
  }

  setActive(isActive: boolean): void {
    this.isActive = isActive;
    this.release();
  }

  get markedArea(): CellArea | null {
    if (this.held?.kind !== "area") {
      return null;
    }
    return this.held.area;
  }

  release(): void {
    this.isMarked = false;
    this.setHeld(null);
  }

  mark(area: CellArea): void {
    this.hold({ kind: "area", area });
    this.isMarked = true;
    this.showHeld();
  }

  private setHeld(held: Movable | null): void {
    if (held !== this.held) {
      this.held = held;
      this.onHold();
    }
  }

  /** Stops have arrows in every tool, so check those first. */
  startArrow(event: PointerEvent, pointing: Pointing): Gesture | null {
    const axis = this.view.pickArrow(event);
    const held = this.getHeld();
    return axis && held && this.startAxis(held, axis, pointing);
  }

  startStop(event: PointerEvent, pointing: Pointing): Gesture | null {
    const stop = this.findStop(pointing);
    if (stop?.kind !== "stop" || event.shiftKey) {
      return null;
    }
    this.selection.selectStop(stop.index);
    return this.grab(stop, pointing);
  }

  start(event: PointerEvent, pointing: Pointing): Gesture | null {
    if (event.shiftKey) {
      return this.startMark(pointing);
    }
    const movable = this.findMovable(pointing);
    if (!movable) {
      this.release();
      this.view.setLeftButtonPans(true);
      return null;
    }
    this.hold(movable);
    return this.grab(movable, pointing);
  }

  grab(movable: Movable, pointing: Pointing): Gesture | null {
    const { shownSlice } = this.view;
    if (isUpright(shownSlice)) {
      const { size } = this.session.level;
      const area = getMovableArea(this.session.level, movable);
      const from = pickNearSlice(pointing.sight, shownSlice);
      return this.createMove(movable, area, ({ sight }) => findSliceStep(size, movable, area, from, pickNearSlice(sight, shownSlice)), false);
    }
    const grab = grabThing(pointing.seen, movable, pointing.sight, this.isMarked);
    if (!grab) {
      return null;
    }
    return this.createMove(movable, grab.area, (pointer) => findStep(grab, pointer.sight), grab.keepsHeight);
  }

  /** Returns false when nothing is held. */
  nudge(axis: Axis, blocks: number): boolean {
    const held = this.getHeld();
    if (!held || !listAxes(held).includes(axis)) {
      return false;
    }
    const { level } = this.session;
    this.finishMove(held, createAxisStep(level.size, held, getMovableArea(level, held), axis, blocks));
    return true;
  }

  /** Returns false when nothing is held. */
  removeHeld(): boolean {
    const { held } = this;
    if (held?.kind !== "area" && held?.kind !== "prism") {
      return false;
    }
    this.release();
    this.session.edit((level) => removeThing(level, held));
    return true;
  }

  hoverArrow(event: PointerEvent): boolean {
    const axis = this.view.pickArrow(event);
    this.view.lightArrow(axis);
    if (!axis) {
      return false;
    }
    this.showHeld();
    return true;
  }

  hoverStop(pointing: Pointing): boolean {
    const stop = this.findStop(pointing);
    if (!stop) {
      return false;
    }
    this.showArea(getMovableArea(this.session.level, stop));
    return true;
  }

  hover(pointing: Pointing): void {
    const movable = this.findMovable(pointing);
    if (!movable) {
      this.showHeld();
      return;
    }
    this.showArea(getMovableArea(this.session.level, movable));
  }

  showHeld(): void {
    const held = this.getHeld();
    if (!held) {
      this.view.showArrows(null);
      this.view.showPreview(null);
      return;
    }
    const area = getMovableArea(this.session.level, held);
    this.view.showArrows(getAreaMiddle(area), listAxes(held));
    if (held.kind === "element") {
      this.view.showPreview(null);
    } else {
      this.showArea(area);
    }
  }

  private getHeld(): Movable | null {
    const { element, stop } = this.selection;
    if (element && stop !== null) {
      return { kind: "stop", platform: element.index, index: stop };
    }
    if (!this.isActive) {
      return null;
    }
    if (element) {
      return { kind: "element", element };
    }
    if (this.held && !isInMap(this.session.level, this.held)) {
      this.release();
    }
    return this.held;
  }

  private hold(movable: Movable): void {
    if (movable !== this.held) {
      this.release();
    }
    if (movable.kind === "element") {
      this.selection.select(movable.element);
      return;
    }
    this.selection.select(null);
    this.setHeld(movable);
  }

  private findStop(pointing: Pointing): Movable | null {
    const { element } = this.selection;
    if (element?.kind !== "platform") {
      return null;
    }
    const index = pickStop(pointing.seen, element.index, pointing.sight);
    if (index === null) {
      return null;
    }
    return { kind: "stop", platform: element.index, index };
  }

  private findMovable(pointing: Pointing): Movable | null {
    const { held } = this;
    const block = pickCell(pointing.seen, pointing.sight)?.block;
    if (this.isMarked && held?.kind === "area" && block && isInsideArea(held.area, block)) {
      return held;
    }
    return pickMovable(pointing.seen, pointing.sight);
  }

  private startMark(pointing: Pointing): Gesture | null {
    const from = pickCell(pointing.seen, pointing.sight)?.block;
    if (!from) {
      return null;
    }
    let to = from;
    const update = () => {
      this.setHeld({ kind: "area", area: { from, to } });
      this.showHeld();
    };
    this.mark({ from, to });
    return {
      move: (pointer) => {
        const cell = pickCorner(this.session.level.size, pointer, { from, to }, from.z + 1, this.view.shownSlice);
        if (cell) {
          to = cell;
          update();
        }
      },
      raise: (blocks) => {
        to = { ...to, z: Math.min(this.session.level.size.height - 1, Math.max(0, to.z + blocks)) };
        update();
      },
      finish: () => {},
    };
  }

  private startAxis(held: Movable, axis: Axis, pointing: Pointing): Gesture | null {
    const { level } = this.session;
    const grab = grabAxis(level.size, held, getMovableArea(level, held), axis, pointing.sight);
    if (!grab) {
      return null;
    }
    this.view.lightArrow(axis);
    return this.createMove(held, grab.area, (pointer) => findAxisStep(grab, pointer.sight), false);
  }

  private createMove(movable: Movable, area: CellArea, find: (pointing: Pointing) => Vector | null, canRaise: boolean): Gesture {
    let step = NO_STEP;
    let lift = 0;
    const show = () => {
      const moved = shiftArea(area, step);
      this.showArea(moved);
      if (this.isActive || movable.kind === "stop") {
        this.view.showArrows(getAreaMiddle(moved), listAxes(movable));
      }
    };
    return {
      move: (pointing) => {
        const found = find(pointing);
        if (found) {
          step = { ...found, z: found.z + lift };
        }
        show();
      },
      raise: (blocks) => {
        if (canRaise) {
          lift = createAxisStep(this.session.level.size, movable, area, "z", lift + blocks).z;
          step = { ...step, z: lift };
          show();
        }
      },
      finish: () => this.finishMove(movable, step),
    };
  }

  private finishMove(movable: Movable, step: Vector): void {
    if (isSameCell(step, NO_STEP)) {
      return;
    }
    this.session.edit((level) => {
      const moved = moveThing(level, movable, step);
      if (moved.kind !== "element" && moved.kind !== "stop") {
        this.setHeld(moved);
      }
    });
  }

  private showArea({ from, to }: CellArea): void {
    this.view.showPreview({ from, to, color: HELD_COLOR, text: describeArea({ from, to }) });
  }
}
