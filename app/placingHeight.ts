/**
 * Purpose: the slider that chooses the height, row or column to work in.
 * State: the chosen heights, where null follows the pointer, and the row and column of the front and side views.
 * Public API: PlacingHeight, HeightUse.
 *
 * A height is where the top of a block is, as in the settings of a platform. The floor's top is at 1.
 */
import { MAX_MAP_HEIGHT } from "../src/editor/mapEditing.ts";
import { isUpright } from "../src/editor/mapSlice.ts";
import type { Slice } from "../src/editor/mapSlice.ts";
import type { LevelSize } from "../src/level/levelTypes.ts";
import { getElement } from "./dom.ts";
import type { ViewAngle } from "./scene/gameView.ts";
import { VIEW_ANGLES } from "./viewAngles.ts";

const LOWEST_HEIGHT = 1;
/** Building above the map makes it higher. */
const HEADROOM = 4;

export type HeightUse = "tool" | "stop";
type Range = { lowest: number; highest: number };

export class PlacingHeight {
  private readonly heights: Record<HeightUse, number | null> = { tool: null, stop: null };
  private readonly depths = { front: 0, side: 0 };
  private readonly control = getElement("height-control", HTMLDivElement);
  private readonly label = getElement("height-label", HTMLSpanElement);
  private readonly value = getElement("height-value", HTMLOutputElement);
  private readonly slider = getElement("height-slider", HTMLInputElement);
  private readonly automaticButton = getElement("height-auto", HTMLButtonElement);
  private use: HeightUse | null = null;
  private angle: ViewAngle = "game";
  private size: LevelSize = { width: 1, length: 1, height: 1 };
  private pointed: number | null = null;

  /** Buttons go through the controller, which knows what is pointed at. */
  constructor(raise: (steps: number) => void, follow: () => void, change: () => void) {
    getElement("height-up", HTMLButtonElement).addEventListener("click", () => raise(1));
    getElement("height-down", HTMLButtonElement).addEventListener("click", () => raise(-1));
    this.slider.addEventListener("input", () => {
      this.set(Number(this.slider.value));
      change();
    });
    this.automaticButton.addEventListener("click", follow);
  }

  /** Null follows the ground. */
  get current(): number | null {
    return this.use && this.heights[this.use];
  }

  /** Null shows the whole map. */
  get slice(): Slice | null {
    const { axis } = VIEW_ANGLES[this.angle];
    if (this.angle === "front" || this.angle === "side") {
      return { axis, cell: this.depths[this.angle] };
    }
    const { current } = this;
    if (this.angle === "game" || current === null) {
      return null;
    }
    return { axis, cell: current - 1 };
  }

  /** Null when nothing with a height is being placed. */
  setUse(use: HeightUse | null, size: LevelSize): void {
    if (use !== "stop") {
      this.heights.stop = null;
    }
    this.use = use;
    if (this.angle === "top") {
      this.use ??= "tool";
    }
    this.size = size;
    this.depths.front = Math.min(this.depths.front, size.length - 1);
    this.depths.side = Math.min(this.depths.side, size.width - 1);
    this.show();
  }

  setAngle(angle: ViewAngle): void {
    this.angle = angle;
  }

  /** Goes to this cell's rows. The height only changes once one is chosen. */
  include({ x, y, z }: { x: number; y: number; z: number }): void {
    if (this.current !== null) {
      this.heights[this.use!] = Math.max(LOWEST_HEIGHT, z);
    }
    this.depths.front = Math.max(0, y);
    this.depths.side = Math.max(0, x);
  }

  /** Starts from shownHeight when no height is chosen. */
  raise(steps: number, shownHeight: number): boolean {
    if (!this.use && !isUpright(this.slice)) {
      return false;
    }
    this.set((this.getChosen() ?? shownHeight) + steps);
    return true;
  }

  follow(): boolean {
    if (!this.use || this.heights[this.use] === null || isUpright(this.slice)) {
      return false;
    }
    this.heights[this.use] = null;
    this.show();
    return true;
  }

  showPointed(height: number | null): void {
    if (height !== this.pointed) {
      this.pointed = height;
      this.show();
    }
  }

  private getRange(): Range {
    if (this.angle === "front") {
      return { lowest: 0, highest: this.size.length - 1 };
    }
    if (this.angle === "side") {
      return { lowest: 0, highest: this.size.width - 1 };
    }
    const highest = Math.max(this.size.height + HEADROOM, this.current ?? 0);
    return { lowest: LOWEST_HEIGHT, highest: Math.min(MAX_MAP_HEIGHT, highest) };
  }

  private getChosen(): number | null {
    if (this.angle === "front" || this.angle === "side") {
      return this.depths[this.angle];
    }
    return this.current;
  }

  private set(chosen: number): void {
    if (this.angle === "front" || this.angle === "side") {
      const { lowest, highest } = this.getRange();
      this.depths[this.angle] = Math.min(highest, Math.max(lowest, chosen));
    } else if (this.use) {
      this.heights[this.use] = Math.min(MAX_MAP_HEIGHT, Math.max(LOWEST_HEIGHT, chosen));
    }
    this.show();
  }

  private show(): void {
    const isFixed = isUpright(this.slice);
    this.control.hidden = this.use === null && !isFixed;
    if (this.control.hidden) {
      return;
    }
    const { lowest, highest } = this.getRange();
    const chosen = this.getChosen();
    const { label } = VIEW_ANGLES[this.angle];
    this.label.textContent = label;
    this.slider.ariaLabel = label;
    this.slider.min = String(lowest);
    this.slider.max = String(highest);
    this.slider.value = String(chosen ?? this.pointed ?? lowest);
    this.value.textContent = String(chosen ?? this.pointed ?? "-");
    this.automaticButton.hidden = isFixed;
    this.automaticButton.setAttribute("aria-pressed", String(chosen === null));
  }
}
