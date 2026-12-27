/**
 * Purpose: say how high and how large something is, beside where it is about to go.
 * State: none.
 * Public API: describeArea.
 */
import { isSameCell } from "../src/editor/mapCells.ts";
import type { CellArea } from "../src/editor/mapEditing.ts";

/** The height is that of the top. */
export function describeArea({ from, to }: CellArea): string {
  const height = `height ${Math.max(from.z, to.z) + 1}`;
  if (isSameCell(from, to)) {
    return height;
  }
  const sides = [to.x - from.x, to.y - from.y, to.z - from.z].map((side) => Math.abs(side) + 1);
  return `${sides.join(" x ")}, ${height}`;
}
