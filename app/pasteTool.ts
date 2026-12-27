/**
 * Purpose: put down copies of a clip, turned the way the user wants.
 * State: owns the last copied clip, and the one that is being put down.
 * Public API: PasteTool, Copy, COPY_SOURCE, READY_SOURCE.
 */
import { findPastePlace, pasteClip, turnClip } from "../src/editor/clip.ts";
import type { Clip } from "../src/editor/clip.ts";
import type { EditorSession } from "../src/editor/editorSession.ts";
import type { Pointing } from "../src/editor/mapSlice.ts";
import type { Turn } from "../src/editor/placingParts.ts";
import type { Vector } from "../src/level/levelTypes.ts";
import { getElement } from "./dom.ts";
import type { MapView } from "./scene/mapView.ts";
import { findToolTarget, TOOLS } from "./tools.ts";

const COPY_TEXT = "Links to buttons and platforms outside of the copy are left out.";

/** source is a saved piece's id, or marks a fresh copy or a built-in piece. */
export type Copy = { source: string; name: string; note: string; clip: Clip };
export const COPY_SOURCE = "copy";
export const READY_SOURCE = "ready";

export class PasteTool {
  private readonly session: EditorSession;
  private readonly view: MapView;
  private readonly onChange: () => void;
  private readonly showFailure: (message: string) => void;
  private readonly panel = getElement("pasting", HTMLElement);
  private readonly heading = getElement("pasting-name", HTMLHeadingElement);
  private readonly note = getElement("pasting-note", HTMLParagraphElement);
  private copied: Clip | null = null;
  private current: Copy | null = null;

  constructor(session: EditorSession, view: MapView, onChange: () => void, showFailure: (message: string) => void) {
    this.session = session;
    this.view = view;
    this.onChange = onChange;
    this.showFailure = showFailure;
    getElement("pasting-turn", HTMLButtonElement).addEventListener("click", () => this.turn("clockwise"));
    getElement("pasting-mirror", HTMLButtonElement).addEventListener("click", () => this.turn("mirrored"));
    getElement("pasting-close", HTMLButtonElement).addEventListener("click", () => this.stop());
  }

  get isActive(): boolean {
    return this.current !== null;
  }

  get shown(): Copy | null {
    return this.current;
  }

  get held(): Clip | null {
    return this.current?.clip ?? null;
  }

  get hint(): string {
    return "Click to put it down. Escape stops.";
  }

  get more(): string {
    return "R turns it, F mirrors it. You can put it down as often as you like.";
  }

  copy(clip: Clip): void {
    this.copied = clip;
  }

  startCopied(): boolean {
    if (!this.copied) {
      return false;
    }
    this.start({ source: COPY_SOURCE, name: "Copy", note: COPY_TEXT, clip: this.copied });
    return true;
  }

  start(copy: Copy): void {
    this.heading.textContent = copy.name;
    this.note.textContent = copy.note;
    this.panel.hidden = false;
    this.hold(copy);
    this.onChange();
  }

  stop(): void {
    if (!this.held) {
      return;
    }
    this.current = null;
    this.panel.hidden = true;
    this.view.showClip(null);
    this.onChange();
  }

  turn(turn: Turn): void {
    if (this.current) {
      this.hold({ ...this.current, clip: turnClip(this.current.clip, turn) });
      this.onChange();
    }
  }

  private hold(copy: Copy): void {
    this.current = copy;
    this.view.showClip(copy.clip);
  }

  hover(pointing: Pointing, height: number | null): void {
    this.view.moveClip(this.findPlace(pointing, height));
  }

  press(pointing: Pointing, height: number | null): void {
    const { held } = this;
    const place = this.findPlace(pointing, height);
    if (!held || !place) {
      return;
    }
    try {
      this.session.edit((level) => pasteClip(level, held, place));
      // Hidden until the pointer moves, so the placed copy can be seen.
      this.view.moveClip(null);
    } catch (error) {
      if (!(error instanceof RangeError)) {
        throw error;
      }
      this.showFailure(error.message);
    }
  }

  private findPlace(pointing: Pointing, height: number | null): Vector | null {
    const cell = findToolTarget(TOOLS.block, pointing, height);
    return this.held && cell && findPastePlace(this.session.level, this.held, cell);
  }
}
