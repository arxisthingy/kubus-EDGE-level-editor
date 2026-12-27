/**
 * Purpose: show how the game looks at the selected camera zone, or at the start while its zoom is being chosen.
 * State: whether the user looks at the start.
 * Public API: CameraPreview.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { getLook } from "../src/editor/cameraZones.ts";
import { getStartView, getZoneView } from "../src/editor/gameCamera.ts";
import { findLanding } from "../src/editor/mapCheck.ts";
import { getElement } from "./dom.ts";
import type { PreviewTarget } from "./scene/gamePreview.ts";
import type { MapView } from "./scene/mapView.ts";
import type { Selection } from "./selection.ts";

type Shown = { target: PreviewTarget; caption: string };

export class CameraPreview {
  private readonly session: EditorSession;
  private readonly selection: Selection;
  private readonly view: MapView;
  private readonly figure = getElement("game-preview", HTMLElement);
  private readonly caption = getElement("game-preview-caption", HTMLElement);
  private readonly startButton = getElement("preview-start", HTMLButtonElement);
  private isAtStart = false;

  constructor(session: EditorSession, selection: Selection, view: MapView) {
    this.session = session;
    this.selection = selection;
    this.view = view;
    this.startButton.addEventListener("click", () => {
      this.isAtStart = !this.isAtStart;
      this.update();
    });
    selection.onChange(() => this.update());
    session.onChange(() => this.update());
  }

  private update(): void {
    const shown = this.findShown();
    this.figure.hidden = shown === null;
    this.startButton.setAttribute("aria-pressed", String(this.isAtStart));
    this.caption.textContent = shown?.caption ?? "";
    this.view.showGamePreview(shown?.target ?? null);
  }

  private findShown(): Shown | null {
    const { level } = this.session;
    const { element } = this.selection;
    if (element?.kind === "camera") {
      const zone = level.cameraTriggers[element.index]!;
      return { target: { cell: zone.position, view: getZoneView(level, getLook(level, element.index)) }, caption: "In the game, in this zone" };
    }
    const landing = findLanding(level);
    if (element || !this.isAtStart || !landing) {
      return null;
    }
    return { target: { cell: landing, view: getStartView(level) }, caption: "In the game, at the start" };
  }
}
