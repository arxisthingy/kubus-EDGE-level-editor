/**
 * Purpose: draw lines that keep their thickness on the screen.
 * State: each LineDrawing owns one set of lines, and collects the next set until finish.
 * Public API: LineDrawing.
 */
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import type { Box } from "../../src/editor/elementPicking.ts";
import type { Vector } from "../../src/level/levelTypes.ts";
import { AID_LAYER } from "./layers.ts";

const OUTLINE_PADDING = 0.03;
/** Each bit of a corner picks the far side on one axis. */
const BOX_EDGES = [[0, 1], [2, 3], [4, 5], [6, 7], [0, 2], [1, 3], [4, 6], [5, 7], [0, 4], [1, 5], [2, 6], [3, 7]] as const;

export type LineStyle = { color: string; pixels: number; isAlwaysVisible: boolean };

function pickSide(bit: number, near: number, far: number): number {
  if (bit === 0) {
    return near;
  }
  return far;
}

export class LineDrawing {
  readonly lines: LineSegments2;
  private points: number[] = [];

  constructor({ color, pixels, isAlwaysVisible }: LineStyle) {
    this.lines = new LineSegments2(new LineSegmentsGeometry(), new LineMaterial({ color, linewidth: pixels, depthTest: !isAlwaysVisible }));
    this.lines.visible = false;
    this.lines.frustumCulled = false;
    this.lines.renderOrder = 1;
    this.lines.layers.set(AID_LAYER);
  }

  add(from: Vector, to: Vector): void {
    this.points.push(from.x, from.z, from.y, to.x, to.z, to.y);
  }

  addBox({ minimum, maximum }: Box): void {
    const getCorner = (corner: number): Vector => ({
      x: pickSide(corner & 1, minimum.x - OUTLINE_PADDING, maximum.x + OUTLINE_PADDING),
      y: pickSide(corner & 2, minimum.y - OUTLINE_PADDING, maximum.y + OUTLINE_PADDING),
      z: pickSide(corner & 4, minimum.z - OUTLINE_PADDING, maximum.z + OUTLINE_PADDING),
    });
    for (const [first, second] of BOX_EDGES) {
      this.add(getCorner(first), getCorner(second));
    }
  }

  finish(): void {
    this.lines.visible = this.points.length > 0;
    if (this.lines.visible) {
      this.lines.geometry.dispose();
      this.lines.geometry = new LineSegmentsGeometry();
      this.lines.geometry.setPositions(this.points);
    }
    this.points = [];
  }
}
