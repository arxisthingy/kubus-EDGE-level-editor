/**
 * Purpose: color cells of the floor and write a short text on them, with a line to another cell if there is one.
 * State: owns the marks that are shown.
 * Public API: FloorMarks, FloorMark.
 */
import { BoxGeometry, Group, MeshBasicMaterial } from "three";
import type { OrthographicCamera } from "three";
import type { Vector } from "../../src/level/levelTypes.ts";
import { createPlacement, InstancedPiece } from "./instancedPiece.ts";
import { LineDrawing } from "./lineDrawing.ts";
import { StopLabels } from "./stopLabels.ts";

const TILE_SIDE = 0.86;
const TILE_HEIGHT = 0.06;
const TILE_LIFT = TILE_HEIGHT / 2 - 0.5 + 0.02;
const TILE_OPACITY = 0.8;
const LINE_COLOR = "#ffd9a0";
const LINE_PIXELS = 2.5;

export type FloorMark = { cell: Vector; color: string; text: string; end: Vector | null };

function getMiddle({ x, y, z }: Vector): Vector {
  return { x: x + 0.5, y: y + 0.5, z: z + 0.5 };
}

export class FloorMarks {
  readonly group = new Group();
  private readonly labels = new StopLabels();
  private readonly lines = new LineDrawing({ color: LINE_COLOR, pixels: LINE_PIXELS, isAlwaysVisible: true });
  private readonly geometry = new BoxGeometry(TILE_SIDE, TILE_HEIGHT, TILE_SIDE);
  /** One per color, of which there are only a few. */
  private readonly tiles = new Map<string, InstancedPiece>();

  constructor() {
    this.group.add(this.labels.group, this.lines.lines);
  }

  show(marks: readonly FloorMark[]): void {
    for (const color of new Set([...this.tiles.keys(), ...marks.map((mark) => mark.color)])) {
      const cells = marks.filter((mark) => mark.color === color).map(({ cell }) => cell);
      this.getTiles(color).show(cells.map((cell) => createPlacement(cell, TILE_LIFT)));
    }
    this.labels.show(marks.map(({ cell, text }) => ({ text, place: getMiddle(cell) })));
    for (const { cell, end } of marks) {
      if (end) {
        this.lines.add(getMiddle(cell), getMiddle(end));
      }
    }
    this.lines.finish();
  }

  fitScreen(camera: OrthographicCamera): void {
    this.labels.fitScreen(camera);
  }

  private getTiles(color: string): InstancedPiece {
    let tiles = this.tiles.get(color);
    if (!tiles) {
      const material = new MeshBasicMaterial({ color, transparent: true, opacity: TILE_OPACITY, depthWrite: false });
      tiles = new InstancedPiece({ geometry: this.geometry, material, isAid: true }, this.group);
      this.tiles.set(color, tiles);
    }
    return tiles;
  }
}
