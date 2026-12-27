/**
 * Purpose: the shape of an EDGE 3D model (.eso) in memory.
 * State: none.
 * Public API: Model, Mesh and the types they use.
 */
import type { AssetHash } from "./assetHash.ts";

export type Vector3 = { x: number; y: number; z: number };

/** Every three vertices form a triangle. Arrays hold one entry per component. */
export type Mesh = {
  material: AssetHash;
  positions: Float32Array;
  normals: Float32Array | null;
  /** Four bytes per vertex. */
  colors: Uint8Array | null;
  textureCoordinates: Float32Array | null;
  secondTextureCoordinates: Float32Array | null;
};

export type ModelTransform = {
  uniformScale: number;
  translate: Vector3;
  rotate: Vector3;
  scale: Vector3;
};

export type Bounds = { minimum: Vector3; maximum: Vector3 };

/** Fields whose meaning is not known. Kept so existing files survive a save. */
export type UnknownModelFields = {
  first: number;
  second: number;
  beforeTransform: number[];
  afterTransformFloat: number;
  afterTransformInteger: number;
  /** Raw bytes after the meshes, or null when the file has none. */
  footer: Uint8Array | null;
};

export type Model = {
  name: string;
  namespace: string;
  child: AssetHash;
  sibling: AssetHash;
  transform: ModelTransform;
  /** Present exactly when there are meshes. */
  bounds: Bounds | null;
  meshes: Mesh[];
  unknown: UnknownModelFields;
};
