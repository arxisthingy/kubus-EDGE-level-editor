/**
 * Purpose: switch between the 3D view and the flat views, and say what each of them works in.
 * State: the chosen view.
 * Public API: ViewAngles, VIEW_ANGLES, ViewAngle, turnAxis.
 */
import type { Axis } from "../src/editor/axisDrag.ts";
import { getElement } from "./dom.ts";
import type { ViewAngle } from "./scene/gameView.ts";

type AngleDetails = {
  /** What Shift-scroll changes. */
  axis: Axis;
  label: string;
  help: string;
};

export const VIEW_ANGLES: Record<ViewAngle, AngleDetails> = {
  game: { axis: "z", label: "Height", help: "3D (G): right-drag turns the view." },
  top: { axis: "z", label: "Height", help: "Top (T): from above. A chosen height hides everything over it." },
  front: { axis: "y", label: "Row Y", help: "Front (F): one row, from the front. Pointing sets the height." },
  side: { axis: "x", label: "Row X", help: "Side (E): one row, from the right. Pointing sets the height." },
};

/** Arrow keys follow the screen, not the map. */
export function turnAxis(angle: ViewAngle, axis: Axis, blocks: number): { axis: Axis; blocks: number } {
  if (axis === "z" || angle === "game" || angle === "top") {
    return { axis, blocks };
  }
  if (axis === "y") {
    return { axis: "z", blocks: -blocks };
  }
  if (angle === "side") {
    return { axis: "y", blocks: -blocks };
  }
  return { axis, blocks };
}

export class ViewAngles {
  private readonly buttons = [...getElement("view-angles", HTMLDivElement).querySelectorAll("button")];
  private readonly onChange: (angle: ViewAngle) => void;

  constructor(onChange: (angle: ViewAngle) => void) {
    this.onChange = onChange;
    this.buttons.forEach((button) => button.addEventListener("click", () => this.choose(button)));
  }

  press(key: string): boolean {
    const button = this.buttons.find(({ dataset }) => dataset["key"] === key);
    if (button) {
      this.choose(button);
    }
    return button !== undefined;
  }

  private choose(chosen: HTMLButtonElement): void {
    this.buttons.forEach((button) => button.setAttribute("aria-pressed", String(button === chosen)));
    this.onChange(chosen.dataset["angle"] as ViewAngle);
  }
}
