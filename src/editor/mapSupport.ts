/**
 * Purpose: decide whether something at a cell has anything under it.
 * State: each MapSupport keeps the places platforms can be, so many cells can be asked about quickly.
 * Public API: MapSupport.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import { isBlockAt } from "./mapCells.ts";

function getKey({ x, y, z }: Vector): string {
  return `${x},${y},${z}`;
}

export class MapSupport {
  private readonly level: Level;
  private readonly supportedCells: ReadonlySet<string>;

  constructor(level: Level) {
    this.level = level;
    // Resizers hold the cube up by themselves, and official maps often have no block below them.
    const positions = [...level.fallingPlatforms, ...level.resizers].map((element) => element.position);
    const stops = level.movingPlatforms.flatMap((platform) => platform.waypoints.map((waypoint) => waypoint.position));
    this.supportedCells = new Set([...positions, ...stops].map(getKey));
  }

  isBlock(cell: Vector): boolean {
    return isBlockAt(this.level, cell);
  }

  hasBlockBelow(cell: Vector): boolean {
    return isBlockAt(this.level, { ...cell, z: cell.z - 1 });
  }

  isSupported(cell: Vector): boolean {
    return this.hasBlockBelow(cell) || this.supportedCells.has(getKey(cell));
  }
}
