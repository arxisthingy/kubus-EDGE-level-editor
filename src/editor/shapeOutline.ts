/**
 * Purpose: find the outer edges of a shape made of cells, leaving out the lines between cells that touch.
 * State: none.
 * Public API: listOuterEdges, Edge.
 */
import type { Vector } from "../level/levelTypes.ts";

export type Edge = { from: Vector; to: Vector };
type SeenEdge = Edge & { sides: number };

const ACROSS = { x: ["y", "z"], y: ["x", "z"], z: ["x", "y"] } as const;
/** One bit per cell around an edge. The surface is flat when two neighbors or all four are filled. */
const FLAT_SIDES: ReadonlySet<number> = new Set([0b0011, 0b1100, 0b0101, 0b1010, 0b1111]);

function addCell(edges: Map<string, SeenEdge>, cell: Vector, axis: keyof typeof ACROSS): void {
  const [first, second] = ACROSS[axis];
  for (let corner = 0; corner < 4; corner++) {
    const from = { ...cell };
    from[first] += corner >> 1;
    from[second] += corner & 1;
    const key = `${axis},${from.x},${from.y},${from.z}`;
    const edge = edges.get(key) ?? { from, to: { ...from, [axis]: from[axis] + 1 }, sides: 0 };
    edge.sides |= 1 << corner;
    edges.set(key, edge);
  }
}

export function listOuterEdges(cells: readonly Vector[]): Edge[] {
  const edges = new Map<string, SeenEdge>();
  for (const cell of cells) {
    addCell(edges, cell, "x");
    addCell(edges, cell, "y");
    addCell(edges, cell, "z");
  }
  return [...edges.values()].filter((edge) => !FLAT_SIDES.has(edge.sides));
}
