/**
 * Purpose: show where something in mid-air is above the ground.
 * State: owns the lines under the tool's preview, and the grid at the height or in the slice that is worked in.
 * Public API: HeightGuide, addPole.
 */
import { BufferGeometry, Float32BufferAttribute, Group, LineBasicMaterial, LineSegments } from "three";
import type { Box } from "../../src/editor/elementPicking.ts";
import { findGround } from "../../src/editor/mapCells.ts";
import { MAX_MAP_HEIGHT } from "../../src/editor/mapEditing.ts";
import { isUpright } from "../../src/editor/mapSlice.ts";
import type { Slice } from "../../src/editor/mapSlice.ts";
import type { CellArea } from "../../src/editor/mapEditing.ts";
import type { Level, LevelSize, Vector } from "../../src/level/levelTypes.ts";
import { AID_LAYER } from "./layers.ts";
import { LineDrawing } from "./lineDrawing.ts";

const GUIDE_COLOR = "#ffd9a0";
const GRID_COLOR = "#8fd0f2";
const GRID_OPACITY = 0.35;
/** Keeps lines from sinking into the ground. */
const LIFT = 0.03;
const HEADROOM = 4;

/** Draws nothing for shapes on the ground. */
export function addPole(drawing: LineDrawing, level: Level, { minimum, maximum }: Box): void {
  const bottom = Math.floor(minimum.z);
  const corners = [
    { x: minimum.x, y: minimum.y, cell: { x: minimum.x, y: minimum.y, z: bottom } },
    { x: maximum.x, y: minimum.y, cell: { x: maximum.x - 1, y: minimum.y, z: bottom } },
    { x: maximum.x, y: maximum.y, cell: { x: maximum.x - 1, y: maximum.y - 1, z: bottom } },
    { x: minimum.x, y: maximum.y, cell: { x: minimum.x, y: maximum.y - 1, z: bottom } },
  ];
  const grounds = corners.map((corner) => findGround(level, corner.cell));
  if (grounds.every((ground) => ground >= bottom)) {
    return;
  }
  corners.forEach(({ x, y }, index) => {
    const next = corners[(index + 1) % corners.length]!;
    const foot: Vector = { x, y, z: grounds[index]! + LIFT };
    drawing.add({ x, y, z: minimum.z }, foot);
    drawing.add(foot, { x: next.x, y: next.y, z: foot.z });
  });
}

function createGrid(across: number, along: number): BufferGeometry {
  const points: number[] = [];
  for (let x = 0; x <= across; x++) {
    points.push(x, 0, 0, x, 0, along);
  }
  for (let y = 0; y <= along; y++) {
    points.push(0, 0, y, across, 0, y);
  }
  return new BufferGeometry().setAttribute("position", new Float32BufferAttribute(points, 3));
}

export class HeightGuide {
  readonly group = new Group();
  private readonly poles = new LineDrawing({ color: GUIDE_COLOR, pixels: 1.5, isAlwaysVisible: true });
  private readonly grid = new LineSegments(new BufferGeometry(), new LineBasicMaterial({ color: GRID_COLOR, transparent: true, opacity: GRID_OPACITY }));
  private gridSize = "";

  constructor() {
    this.grid.visible = false;
    this.grid.frustumCulled = false;
    this.grid.layers.set(AID_LAYER);
    this.group.add(this.poles.lines, this.grid);
  }

  showUnder(level: Level, area: CellArea | null): void {
    if (area) {
      const { from, to } = area;
      const minimum = { x: Math.min(from.x, to.x), y: Math.min(from.y, to.y), z: Math.min(from.z, to.z) };
      const maximum = { x: Math.max(from.x, to.x) + 1, y: Math.max(from.y, to.y) + 1, z: Math.max(from.z, to.z) + 1 };
      addPole(this.poles, level, { minimum, maximum });
    }
    this.poles.finish();
  }

  /** Null removes the grid. */
  showGrid(size: LevelSize, height: number | null, slice: Slice | null): void {
    this.grid.visible = isUpright(slice) || height !== null;
    if (isUpright(slice)) {
      this.showUprightGrid(size, slice);
    } else if (height !== null) {
      this.setGrid(size.width, size.length);
      this.grid.rotation.set(0, 0, 0);
      this.grid.position.set(0, height + LIFT, 0);
    }
  }

  private showUprightGrid(size: LevelSize, { axis, cell }: Slice): void {
    const height = Math.min(MAX_MAP_HEIGHT, size.height + HEADROOM);
    if (axis === "y") {
      this.setGrid(size.width, height);
      this.grid.rotation.set(-Math.PI / 2, 0, 0);
      this.grid.position.set(0, 0, cell + LIFT);
      return;
    }
    this.setGrid(height, size.length);
    this.grid.rotation.set(0, 0, Math.PI / 2);
    this.grid.position.set(cell + LIFT, 0, 0);
  }

  private setGrid(across: number, along: number): void {
    const gridSize = `${across},${along}`;
    if (gridSize !== this.gridSize) {
      this.gridSize = gridSize;
      this.grid.geometry.dispose();
      this.grid.geometry = createGrid(across, along);
    }
  }
}
