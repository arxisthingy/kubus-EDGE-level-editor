/**
 * Purpose: list which parts can ever be above each floor cell.
 * State: owns the lists. A changed level needs a new SolidIndex.
 * Public API: SolidIndex, Solid.
 */
import { getStopAfter } from "../editor/platformPath.ts";
import type { Level, MovingPlatform, Vector } from "../level/levelTypes.ts";

export type Solid = { kind: "block" | "platform" | "falling" | "bumper" | "resizer"; index: number };

/** Paths can leave the map. */
const EDGE = 1024;
const COLUMNS_ACROSS = 4096;
const NOTHING: readonly Solid[] = [];

function getColumnKey(x: number, y: number): number {
  return (x + EDGE) * COLUMNS_ACROSS + y + EDGE;
}

/** Includes a looping platform's way back. */
function listLegs(platform: MovingPlatform): [Vector, Vector][] {
  const stops = platform.waypoints.map(({ position }) => position);
  const legs = stops.map((stop, index): [Vector, Vector] => [stops[Math.max(index - 1, 0)]!, stop]);
  return [...legs, [stops.at(-1)!, stops[getStopAfter(platform, stops.length - 1)]!]];
}

export class SolidIndex {
  private readonly columns = new Map<number, Solid[]>();

  constructor(level: Level) {
    level.movingPlatforms.forEach((platform, index) => {
      const solid: Solid = { kind: "platform", index };
      listLegs(platform).forEach(([from, to]) => this.add(solid, from, to));
    });
    level.fallingPlatforms.forEach(({ position }, index) => this.add({ kind: "falling", index }, position, position));
    level.bumpers.forEach(({ position }, index) => this.add({ kind: "bumper", index }, position, position));
    level.resizers.forEach(({ position }, index) => this.add({ kind: "resizer", index }, position, position));
  }

  listAbove(x: number, y: number): readonly Solid[] {
    return this.columns.get(getColumnKey(x, y)) ?? NOTHING;
  }

  private add(solid: Solid, from: Vector, to: Vector): void {
    for (let x = Math.min(from.x, to.x); x <= Math.max(from.x, to.x); x++) {
      for (let y = Math.min(from.y, to.y); y <= Math.max(from.y, to.y); y++) {
        this.addToColumn(solid, getColumnKey(x, y));
      }
    }
  }

  private addToColumn(solid: Solid, key: number): void {
    const column = this.columns.get(key);
    if (!column) {
      this.columns.set(key, [solid]);
    } else if (column.at(-1) !== solid) {
      column.push(solid);
    }
  }
}
