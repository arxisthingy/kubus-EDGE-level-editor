/**
 * Purpose: remember which element is selected, which of its stops is held, and what clicking in the view adds to it.
 * State: owns the selected element, its held stop and the view action under way.
 * Public API: Selection.
 */
import { isLensPartner } from "../src/editor/cameraZones.ts";
import type { ViewAction } from "../src/editor/fieldBuilders.ts";
import { hasElement } from "../src/editor/elements.ts";
import type { ElementRef } from "../src/editor/elements.ts";
import { getLead } from "../src/editor/platformGroup.ts";
import { countStops } from "../src/editor/platformPath.ts";
import type { Level } from "../src/level/levelTypes.ts";

type Listener = () => void;

export class Selection {
  private selected: ElementRef | null = null;
  private heldStop: number | null = null;
  private action: ViewAction | null = null;
  private isSuggested = false;
  private readonly listeners = new Set<Listener>();

  get element(): ElementRef | null {
    return this.selected;
  }

  get stop(): number | null {
    return this.heldStop;
  }

  get viewAction(): ViewAction | null {
    return this.action;
  }

  /** Suggested by the editor, not chosen by the user. */
  get isActionSuggested(): boolean {
    return this.isSuggested;
  }

  onChange(listener: Listener): void {
    this.listeners.add(listener);
  }

  select(element: ElementRef | null): void {
    this.selected = element;
    this.heldStop = null;
    this.action = null;
    this.notify();
  }

  selectStop(stop: number | null): void {
    this.heldStop = stop;
    this.action = null;
    this.notify();
  }

  /** The same element under a new index. */
  follow(element: ElementRef): void {
    this.selected = element;
    this.notify();
  }

  startViewAction(action: ViewAction, isSuggested = false): void {
    this.heldStop = null;
    this.action = action;
    this.isSuggested = isSuggested;
    this.notify();
  }

  stopViewAction(): void {
    if (this.action) {
      this.action = null;
      this.notify();
    }
  }

  /** Undo or another map can remove the selected element. */
  dropMissing(level: Level): void {
    if (this.selected && !hasElement(level, this.selected)) {
      this.select(null);
      return;
    }
    // Undo can turn a leading piece into a follower.
    if (this.selected?.kind === "platform" && getLead(level, this.selected.index) !== this.selected.index) {
      this.select({ kind: "platform", index: getLead(level, this.selected.index) });
      return;
    }
    if (this.selected?.kind === "camera" && isLensPartner(level, this.selected.index)) {
      this.select({ kind: "camera", index: this.selected.index - 1 });
      return;
    }
    const isStopMissing = this.selected?.kind === "platform" && this.heldStop !== null && this.heldStop >= countStops(level.movingPlatforms[this.selected.index]!);
    if (isStopMissing) {
      this.selectStop(null);
    }
  }

  refresh(): void {
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
