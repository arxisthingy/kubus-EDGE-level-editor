/**
 * Purpose: shaded boxes for the editor's arrows and paths.
 * State: none.
 * Public API: createShadedBox, createDepthReset.
 */
import { BoxGeometry, BufferAttribute, Mesh, MeshBasicMaterial, Vector3 } from "three";

/** Brightness by the axis a side faces, as on the game's blocks. */
const SIDE_SHADES = new Vector3(0.62, 1, 0.8);

/** Needs a material with vertex colors. */
export function createShadedBox(width: number, height: number, depth: number): BoxGeometry {
  const geometry = new BoxGeometry(width, height, depth);
  const normals = geometry.getAttribute("normal");
  const shades = new Float32Array(normals.count * 3);
  for (let index = 0; index < normals.count; index++) {
    const shade = Math.abs(normals.getX(index)) * SIDE_SHADES.x + Math.abs(normals.getY(index)) * SIDE_SHADES.y + Math.abs(normals.getZ(index)) * SIDE_SHADES.z;
    shades.fill(shade, index * 3, index * 3 + 3);
  }
  geometry.setAttribute("color", new BufferAttribute(shades, 3));
  return geometry;
}

/** Puts what follows in front of the map, while it can still cover itself. */
export function createDepthReset(drawOrder: number): Mesh {
  const material = new MeshBasicMaterial({ transparent: true, colorWrite: false, depthWrite: false });
  const mesh = new Mesh(new BoxGeometry(1, 1, 1), material);
  mesh.renderOrder = drawOrder;
  mesh.frustumCulled = false;
  mesh.onBeforeRender = (renderer) => {
    // Transparent materials turn depth writing off, and clearing needs it.
    renderer.state.buffers.depth.setMask(true);
    renderer.clearDepth();
  };
  return mesh;
}
