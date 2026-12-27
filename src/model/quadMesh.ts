/**
 * Purpose: collect rectangles and turn them into meshes small enough for EDGE.
 * State: each QuadMeshBuilder owns the rectangles added to it.
 * Public API: QuadMeshBuilder, Quad.
 */
import type { AssetHash } from "./assetHash.ts";
import { MAX_MESH_VERTICES } from "./modelFormat.ts";
import type { Mesh, Vector3 } from "./modelTypes.ts";

/** Two triangles over the corners start, right, down, opposite. */
const CORNER_ORDER = [0, 1, 2, 2, 1, 3] as const;
const VERTICES_PER_QUAD = CORNER_ORDER.length;
const MAX_QUADS_PER_MESH = Math.floor(MAX_MESH_VERTICES / VERTICES_PER_QUAD);

export type TexturePoint = { u: number; v: number };
export type QuadCorner = { position: Vector3; texture: TexturePoint };
export type Quad = { normal: Vector3; corners: [QuadCorner, QuadCorner, QuadCorner, QuadCorner] };

export class QuadMeshBuilder {
  private readonly quads: Quad[] = [];

  add(quad: Quad): void {
    this.quads.push(quad);
  }

  build(material: AssetHash): Mesh[] {
    const meshes: Mesh[] = [];
    for (let start = 0; start < this.quads.length; start += MAX_QUADS_PER_MESH) {
      meshes.push(createMesh(this.quads.slice(start, start + MAX_QUADS_PER_MESH), material));
    }
    return meshes;
  }
}

function createMesh(quads: Quad[], material: AssetHash): Mesh {
  const vertexCount = quads.length * VERTICES_PER_QUAD;
  const positions = new Float32Array(vertexCount * 3);
  const normals = new Float32Array(vertexCount * 3);
  const textureCoordinates = new Float32Array(vertexCount * 2);
  let vertex = 0;
  for (const { corners, normal } of quads) {
    for (const cornerIndex of CORNER_ORDER) {
      const { position, texture } = corners[cornerIndex];
      positions.set([position.x, position.y, position.z], vertex * 3);
      normals.set([normal.x, normal.y, normal.z], vertex * 3);
      textureCoordinates.set([texture.u, texture.v], vertex * 2);
      vertex++;
    }
  }
  return { material, positions, normals, colors: null, textureCoordinates, secondTextureCoordinates: null };
}
