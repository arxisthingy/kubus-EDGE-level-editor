/**
 * Purpose: tell what is solid around the cube at this moment: blocks, platforms, falling platforms and bumpers.
 * State: none. It reads the level and its running parts.
 * Public API: SolidWorld, Box, Ground.
 */
import { isBlockAt } from "../editor/mapCells.ts";
import type { Level, Vector } from "../level/levelTypes.ts";
import type { MapSimulation } from "./mapSimulation.ts";
import type { Solid, SolidIndex } from "./solidIndex.ts";

/** A platform's position is the cell above it, where the cube stands. */
const FULL_THICKNESS = 1;
const HALF_THICKNESS = 0.5;
/** Falling adds up rounding errors. */
const ROUNDING_MARGIN = 1e-6;
/** Touching is not overlapping. */
const TOUCH_MARGIN = 0.1;
/** Official maps often leave out the block under a resizer, which holds the cube up by itself. */
const RESIZER_THICKNESS = 0;
/** How far the cube may hang over an edge before the ground stops holding it. */
const OVERHANG_SHARE = 0.25;
/** Ground up to this much higher still lifts the cube. */
const STEP_UP = 0.12;

/** x, y and z are the lowest corner. */
export type Box = Vector & { size: number };
export type Ground = { solid: Solid; top: number };

type Point = { x: number; y: number };
type Extent = { x: number; y: number; bottom: number; top: number };

const BLOCK: Solid = { kind: "block", index: 0 };

function overlaps(start: number, end: number, otherStart: number, otherEnd: number): boolean {
  return start < otherEnd && otherStart < end;
}

export class SolidWorld {
  private readonly level: Level;
  private readonly simulation: MapSimulation;
  private readonly index: SolidIndex;
  /** Reused, to avoid a new object per part. */
  private readonly extent: Extent = { x: 0, y: 0, bottom: 0, top: 0 };

  constructor(level: Level, simulation: MapSimulation, index: SolidIndex) {
    this.level = level;
    this.simulation = simulation;
    this.index = index;
  }

  /** Zero for blocks. A falling platform lets go of the cube before it moves. */
  getPlace({ kind, index }: Solid): Vector {
    if (kind === "platform") {
      return this.simulation.platforms[index]!.position;
    }
    if (kind === "falling") {
      return this.level.fallingPlatforms[index]!.position;
    }
    return { x: 0, y: 0, z: 0 };
  }

  findSolid(box: Box): Solid | null {
    const start = { x: box.x + TOUCH_MARGIN, y: box.y + TOUCH_MARGIN };
    const end = { x: box.x + box.size - TOUCH_MARGIN, y: box.y + box.size - TOUCH_MARGIN };
    const bottom = box.z + TOUCH_MARGIN;
    const top = box.z + box.size - TOUCH_MARGIN;
    if (this.hasBlock(start, end, bottom, top)) {
      return BLOCK;
    }
    return this.findPart(start, end, (extent) => overlaps(bottom, top, extent.bottom, extent.top));
  }

  findGround(box: Box, depth: number): Ground | null {
    const lowest = box.z - depth - ROUNDING_MARGIN;
    const overhang = box.size * OVERHANG_SHARE;
    const start = { x: box.x + overhang, y: box.y + overhang };
    const end = { x: box.x + box.size - overhang, y: box.y + box.size - overhang };
    const highest = box.z + STEP_UP;
    let ground = this.findBlockGround(start, end, highest, lowest);
    this.findPart(start, end, (extent, solid) => {
      const isReached = extent.top <= highest && extent.top >= lowest;
      if (isReached && extent.top > (ground?.top ?? -Infinity)) {
        ground = { solid, top: extent.top };
      }
      return false;
    });
    return ground;
  }

  private isInside(extent: Extent, start: Point, end: Point): boolean {
    return overlaps(start.x, end.x, extent.x, extent.x + 1) && overlaps(start.y, end.y, extent.y, extent.y + 1);
  }

  private hasBlock(start: Point, end: Point, bottom: number, top: number): boolean {
    for (let z = Math.floor(bottom); z < top; z++) {
      if (this.hasBlockInLayer(start, end, z)) {
        return true;
      }
    }
    return false;
  }

  private hasBlockInLayer(start: Point, end: Point, z: number): boolean {
    for (let x = Math.floor(start.x); x < end.x; x++) {
      for (let y = Math.floor(start.y); y < end.y; y++) {
        if (isBlockAt(this.level, { x, y, z })) {
          return true;
        }
      }
    }
    return false;
  }

  private findBlockGround(start: Point, end: Point, highest: number, lowest: number): Ground | null {
    for (let top = Math.floor(highest); top >= lowest; top--) {
      if (this.hasBlockInLayer(start, end, top - 1)) {
        return { solid: BLOCK, top };
      }
    }
    return null;
  }

  private findPart(start: Point, end: Point, isWanted: (extent: Extent, solid: Solid) => boolean): Solid | null {
    for (let x = Math.floor(start.x); x < end.x; x++) {
      for (let y = Math.floor(start.y); y < end.y; y++) {
        for (const solid of this.index.listAbove(x, y)) {
          if (this.isGone(solid)) {
            continue;
          }
          this.measure(solid);
          if (this.isInside(this.extent, start, end) && isWanted(this.extent, solid)) {
            return solid;
          }
        }
      }
    }
    return null;
  }

  /** A falling platform no longer holds anything up. */
  private isGone({ kind, index }: Solid): boolean {
    return kind === "falling" && this.simulation.falling[index]!.drop > 0;
  }

  private measure({ kind, index }: Solid): void {
    if (kind === "platform") {
      let thickness = FULL_THICKNESS;
      if (!this.level.movingPlatforms[index]!.fullBlock) {
        thickness = HALF_THICKNESS;
      }
      this.setExtent(this.simulation.platforms[index]!.position, thickness, 0);
    } else if (kind === "falling") {
      this.setExtent(this.level.fallingPlatforms[index]!.position, FULL_THICKNESS, 0);
    } else if (kind === "bumper") {
      this.setExtent(this.level.bumpers[index]!.position, 0, 1);
    } else {
      this.setExtent(this.level.resizers[index]!.position, RESIZER_THICKNESS, 0);
    }
  }

  private setExtent({ x, y, z }: Vector, below: number, above: number): void {
    const { extent } = this;
    extent.x = x;
    extent.y = y;
    extent.bottom = z - below;
    extent.top = z + above;
  }
}
