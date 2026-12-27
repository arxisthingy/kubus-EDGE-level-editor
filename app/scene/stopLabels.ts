/**
 * Purpose: number the stops of the selected platform in the order it visits them.
 * State: owns the numbers on the screen.
 * Public API: StopLabels.
 */
import { Group } from "three";
import type { OrthographicCamera, Sprite } from "three";
import type { Vector } from "../../src/level/levelTypes.ts";
import { AID_LAYER } from "./layers.ts";
import { createTextSprite, removeTextSprite } from "./textSprite.ts";

const LABEL_PIXELS = 34;
const LABEL_COLOR = "#ffb347";
/** Up and left, clear of the arrows. */
const ANCHOR = { x: 1.1, y: -0.1 };

export type StopLabel = { text: string; place: Vector };
type ShownLabel = { sprite: Sprite; width: number };

export class StopLabels {
  readonly group = new Group();
  private shown: ShownLabel[] = [];
  private texts = "";

  show(labels: readonly StopLabel[]): void {
    const texts = labels.map((label) => label.text).join("|");
    if (texts !== this.texts) {
      this.texts = texts;
      this.replace(labels);
    }
    labels.forEach(({ place }, index) => this.shown[index]!.sprite.position.set(place.x, place.z, place.y));
  }

  /** Keeps the numbers the same size at every zoom. */
  fitScreen(camera: OrthographicCamera): void {
    for (const { sprite, width } of this.shown) {
      sprite.scale.set(width / camera.zoom, LABEL_PIXELS / camera.zoom, 1);
    }
  }

  private replace(labels: readonly StopLabel[]): void {
    this.shown.forEach(({ sprite }) => removeTextSprite(sprite));
    this.shown = labels.map(({ text }) => {
      const sprite = createTextSprite(text, LABEL_COLOR, LABEL_PIXELS);
      sprite.center.set(ANCHOR.x, ANCHOR.y);
      sprite.layers.set(AID_LAYER);
      this.group.add(sprite);
      return { sprite, width: sprite.scale.x };
    });
  }
}
