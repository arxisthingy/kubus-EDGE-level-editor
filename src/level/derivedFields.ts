/**
 * Purpose: header values the game stores but that follow from the level size.
 * State: none.
 * Public API: deriveSizeFields.
 */
import type { LevelSize } from "./levelTypes.ts";

const MINIMAP_CELL_SIZE = 10;

export type SizeFields = {
  diagonal: number;
  diagonalWithHeight: number;
  minimapWidth: number;
  minimapLength: number;
  minimapCellSize: number;
  lastRow: number;
  reserved: number;
};

export function deriveSizeFields(size: LevelSize): SizeFields {
  const diagonal = size.width + size.length;
  const diagonalWithHeight = diagonal + 2 * size.height;
  return {
    diagonal,
    diagonalWithHeight,
    minimapWidth: Math.ceil(diagonal / MINIMAP_CELL_SIZE),
    minimapLength: Math.ceil(diagonalWithHeight / MINIMAP_CELL_SIZE),
    minimapCellSize: MINIMAP_CELL_SIZE,
    lastRow: size.length - 1,
    reserved: 0,
  };
}
