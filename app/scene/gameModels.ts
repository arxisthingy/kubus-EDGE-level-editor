/**
 * Purpose: turn EDGE's models and pictures into things Three.js can draw.
 * State: none.
 * Public API: GAME_MODEL_SIDE, createTexture, createModelGeometry, createTreeGroup, createTreeGeometry, getSideShade.
 */
import { BackSide, BufferAttribute, BufferGeometry, Color, Group, Mesh, MeshBasicMaterial, SRGBColorSpace, Texture } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { Mesh as GameMesh, ModelTransform, Vector3 } from "../../src/model/modelTypes.ts";
import type { ModelTree } from "../gameArt.ts";

/** EDGE winds its triangles the other way from Three.js. */
export const GAME_MODEL_SIDE = BackSide;

/** As on the game's cube pictures, where the right side is darkest. */
const TOP_SHADE = 1;
const SOUTH_SHADE = 0.9;
const EAST_SHADE = 0.75;
const BYTES_PER_COLOR = 4;
const MAX_COLOR_BYTE = 255;

export function createTexture(image: ImageBitmap): Texture {
  const texture = new Texture(image);
  // EDGE textures start at the top.
  texture.flipY = false;
  texture.colorSpace = SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

export function getSideShade(normal: Vector3): number {
  const across = Math.abs(normal.x);
  const along = Math.abs(normal.z);
  if (Math.abs(normal.y) >= Math.max(across, along)) {
    return TOP_SHADE;
  }
  if (along >= across) {
    return SOUTH_SHADE;
  }
  return EAST_SHADE;
}

function getVertexColor(mesh: GameMesh, vertex: number, isShaded: boolean, color: Color): void {
  let shade = 1;
  if (isShaded && mesh.normals) {
    const [x, y, z] = mesh.normals.subarray(vertex * 3) as unknown as [number, number, number];
    shade = getSideShade({ x, y, z });
  }
  if (!mesh.colors) {
    color.setRGB(shade, shade, shade, SRGBColorSpace);
    return;
  }
  const start = vertex * BYTES_PER_COLOR;
  const scale = shade / MAX_COLOR_BYTE;
  color.setRGB(mesh.colors[start]! * scale, mesh.colors[start + 1]! * scale, mesh.colors[start + 2]! * scale, SRGBColorSpace);
}

export function createModelGeometry(mesh: GameMesh, isShaded: boolean): BufferGeometry {
  const vertexCount = mesh.positions.length / 3;
  const colors = new Float32Array(vertexCount * 3);
  const color = new Color();
  for (let vertex = 0; vertex < vertexCount; vertex++) {
    getVertexColor(mesh, vertex, isShaded, color);
    color.toArray(colors, vertex * 3);
  }
  const geometry = new BufferGeometry();
  // Copied, so changing the geometry leaves the loaded model alone.
  geometry.setAttribute("position", new BufferAttribute(mesh.positions.slice(), 3));
  geometry.setAttribute("color", new BufferAttribute(colors, 3));
  if (mesh.textureCoordinates) {
    geometry.setAttribute("uv", new BufferAttribute(mesh.textureCoordinates.slice(), 2));
  }
  return geometry;
}

function applyTransform(group: Group, transform: ModelTransform): void {
  const { translate, rotate, scale, uniformScale } = transform;
  group.position.set(translate.x, translate.y, translate.z);
  group.rotation.set(rotate.x, rotate.y, rotate.z);
  group.scale.set(scale.x, scale.y, scale.z).multiplyScalar(uniformScale);
}

/** For models that only have vertex colors. */
export function createTreeGroup(tree: ModelTree, material: MeshBasicMaterial): Group {
  const group = new Group();
  applyTransform(group, tree.model.transform);
  for (const mesh of tree.model.meshes) {
    group.add(new Mesh(createModelGeometry(mesh, false), material));
  }
  for (const child of tree.children) {
    group.add(createTreeGroup(child, material));
  }
  return group;
}

/** One geometry, so many copies can be drawn at once. */
export function createTreeGeometry(tree: ModelTree): BufferGeometry {
  const group = createTreeGroup(tree, new MeshBasicMaterial());
  group.updateMatrixWorld();
  const shapes: BufferGeometry[] = [];
  group.traverse((object) => {
    if (object instanceof Mesh) {
      shapes.push((object.geometry as BufferGeometry).applyMatrix4(object.matrixWorld));
    }
  });
  return mergeGeometries(shapes);
}
