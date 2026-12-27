/**
 * Purpose: draw the three arrows that move something along one axis, and find the one under the pointer.
 * State: owns the arrows, where they are and which one is lit.
 * Public API: MoveArrows.
 *
 * The arrows are stacked from boxes with one shade per side, like everything in the game. They keep their size on the
 * screen, so they can be grabbed however far the view is zoomed out.
 */
import {
  Group,
  Mesh,
  MeshBasicMaterial,
  Vector3,
} from "three";
import type { OrthographicCamera, Raycaster } from "three";
import type { Axis } from "../../src/editor/axisDrag.ts";
import type { Vector } from "../../src/level/levelTypes.ts";
import { AID_LAYER } from "./layers.ts";
import { createDepthReset, createShadedBox } from "./solidBox.ts";
import { createTextSprite } from "./textSprite.ts";

/** Sizes in screen pixels. */
const ARROW_START = 18;
/** From tail to tip. */
const ARROW_BOXES = [
  { length: 40, width: 7 },
  { length: 7, width: 24 },
  { length: 7, width: 16 },
  { length: 7, width: 8 },
];
const ARROW_LENGTH = ARROW_BOXES.reduce((total, box) => total + box.length, 0);
const GRAB_WIDTH = 28;
const LETTER_DISTANCE = ARROW_START + ARROW_LENGTH + 18;
const LETTER_SIZE = 32;
const DRAW_ORDER = 10;
const LIT_COLOR = "#ffffff";
const AXIS_STYLES: Record<Axis, { color: string; letter: string; direction: Vector3 }> = {
  x: { color: "#ff7d8c", letter: "x", direction: new Vector3(1, 0, 0) },
  y: { color: "#a4e84a", letter: "y", direction: new Vector3(0, 0, 1) },
  z: { color: "#6fd0ff", letter: "z", direction: new Vector3(0, 1, 0) },
};

type Arrow = { axis: Axis; group: Group; material: MeshBasicMaterial; grabArea: Mesh };

function createBox(direction: Vector3, start: number, length: number, width: number, material: MeshBasicMaterial): Mesh {
  const measure = (part: number) => width + (length - width) * part;
  const geometry = createShadedBox(measure(direction.x), measure(direction.y), measure(direction.z));
  const mesh = new Mesh(geometry, material);
  mesh.position.copy(direction).multiplyScalar(start + length / 2);
  mesh.renderOrder = DRAW_ORDER;
  return mesh;
}

function createArrow(axis: Axis): Arrow {
  const { color, letter, direction } = AXIS_STYLES[axis];
  // Transparent, so it is drawn last.
  const material = new MeshBasicMaterial({ color, vertexColors: true, transparent: true });
  const group = new Group();
  let start = ARROW_START;
  for (const { length, width } of ARROW_BOXES) {
    group.add(createBox(direction, start, length, width, material));
    start += length;
  }
  const grabArea = createBox(direction, ARROW_START, ARROW_LENGTH, GRAB_WIDTH, material);
  grabArea.visible = false;
  const sprite = createTextSprite(letter, color, LETTER_SIZE);
  sprite.position.copy(direction).multiplyScalar(LETTER_DISTANCE);
  group.add(grabArea, sprite);
  return { axis, group, material, grabArea };
}

export class MoveArrows {
  readonly group = new Group();
  private readonly arrows: Arrow[] = (Object.keys(AXIS_STYLES) as Axis[]).map(createArrow);

  constructor() {
    this.group.visible = false;
    this.group.add(createDepthReset(DRAW_ORDER - 1), ...this.arrows.map((arrow) => arrow.group));
    this.group.traverse((part) => part.layers.set(AID_LAYER));
  }

  show(middle: Vector, axes: readonly Axis[]): void {
    this.group.visible = true;
    this.group.position.set(middle.x, middle.z, middle.y);
    for (const { axis, group } of this.arrows) {
      group.visible = axes.includes(axis);
    }
  }

  hide(): void {
    this.group.visible = false;
  }

  light(litAxis: Axis | null): void {
    for (const { axis, material } of this.arrows) {
      let { color } = AXIS_STYLES[axis];
      if (axis === litAxis) {
        color = LIT_COLOR;
      }
      material.color.set(color);
    }
  }

  /** One world unit is as many pixels as the camera's zoom. */
  fitScreen(camera: OrthographicCamera): void {
    this.group.scale.setScalar(1 / camera.zoom);
  }

  pick(raycaster: Raycaster): Axis | null {
    if (!this.group.visible) {
      return null;
    }
    this.group.updateMatrixWorld();
    const shown = this.arrows.filter((arrow) => arrow.group.visible);
    const [nearest] = raycaster.intersectObjects(shown.map((arrow) => arrow.grabArea), false);
    return shown.find((arrow) => arrow.grabArea === nearest?.object)?.axis ?? null;
  }
}
