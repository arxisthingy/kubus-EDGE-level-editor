/**
 * Purpose: turn the bytes of an .eso file into a Model.
 * State: none.
 * Public API: readModel.
 */
import { BinaryReader, FormatError } from "../binary/binaryReader.ts";
import type { AssetHash } from "./assetHash.ts";
import {
  ALL_MESH_FLAGS,
  COLOR_BYTE_COUNT,
  FOOTER_BYTE_COUNT,
  FORMAT_VERSION,
  MeshFlag,
  NAME_BYTE_COUNT,
  UNKNOWN_BEFORE_TRANSFORM_COUNT,
  VERTICES_PER_TRIANGLE,
} from "./modelFormat.ts";
import type { Bounds, Mesh, Model, ModelTransform, Vector3 } from "./modelTypes.ts";

function requireFormat(condition: boolean, message: string): void {
  if (!condition) {
    throw new FormatError(message);
  }
}

function readFixedText(reader: BinaryReader): string {
  const text = new TextDecoder("utf-8", { fatal: true }).decode(reader.readBytes(NAME_BYTE_COUNT));
  return text.replace(/\0+$/, "");
}

function readHash(reader: BinaryReader): AssetHash {
  return { name: reader.readUint32(), namespace: reader.readUint32() };
}

function readVector3(reader: BinaryReader): Vector3 {
  return { x: reader.readFloat32(), y: reader.readFloat32(), z: reader.readFloat32() };
}

function readTransform(reader: BinaryReader): ModelTransform {
  return {
    uniformScale: reader.readFloat32(),
    translate: readVector3(reader),
    rotate: readVector3(reader),
    scale: readVector3(reader),
  };
}

function readFloatsIf(reader: BinaryReader, isPresent: boolean, count: number): Float32Array | null {
  if (!isPresent) {
    return null;
  }
  return reader.readFloat32Array(count);
}

function readColorsIf(reader: BinaryReader, isPresent: boolean, vertexCount: number): Uint8Array | null {
  if (!isPresent) {
    return null;
  }
  return reader.readBytes(vertexCount * COLOR_BYTE_COUNT);
}

function readMesh(reader: BinaryReader): Mesh {
  const material = readHash(reader);
  const flags = reader.readUint32();
  const vertexCount = reader.readInt32();
  const triangleCount = reader.readInt32();
  requireFormat((flags & ~ALL_MESH_FLAGS) === 0, `Unknown mesh flags ${flags}`);
  requireFormat(triangleCount * VERTICES_PER_TRIANGLE === vertexCount, "Meshes that share vertices are not supported");
  requireFormat(reader.readInt32() === 0, "The reserved mesh field is not zero");

  const positions = reader.readFloat32Array(vertexCount * 3);
  const normals = readFloatsIf(reader, (flags & MeshFlag.Normals) !== 0, vertexCount * 3);
  const colors = readColorsIf(reader, (flags & MeshFlag.Colors) !== 0, vertexCount);
  const textureCoordinates = readFloatsIf(reader, (flags & MeshFlag.TextureCoordinates) !== 0, vertexCount * 2);
  const secondTextureCoordinates = readFloatsIf(reader, (flags & MeshFlag.SecondTextureCoordinates) !== 0, vertexCount * 2);
  for (let index = 0; index < vertexCount; index++) {
    requireFormat(reader.readUint16() === index, "Meshes with reordered vertices are not supported");
  }
  return { material, positions, normals, colors, textureCoordinates, secondTextureCoordinates };
}

function readFooter(reader: BinaryReader): Uint8Array | null {
  const hasFooter = reader.readUint32();
  requireFormat(hasFooter <= 1, `The footer marker is ${hasFooter}, expected 0 or 1`);
  if (hasFooter === 0) {
    return null;
  }
  return reader.readBytes(FOOTER_BYTE_COUNT);
}

export function readModel(bytes: Uint8Array): Model {
  const reader = new BinaryReader(bytes);
  const isKnownVersion = reader.readUint32() === FORMAT_VERSION.low && reader.readUint32() === FORMAT_VERSION.high;
  requireFormat(isKnownVersion, "This model was made for another engine version");
  const name = readFixedText(reader);
  const namespace = readFixedText(reader);
  const first = reader.readInt32();
  const second = reader.readInt32();
  const child = readHash(reader);
  const sibling = readHash(reader);
  const beforeTransform = reader.readList(UNKNOWN_BEFORE_TRANSFORM_COUNT, (source) => source.readInt32());
  const transform = readTransform(reader);
  const afterTransformFloat = reader.readFloat32();
  const afterTransformInteger = reader.readInt32();

  const meshCount = reader.readInt32();
  let bounds: Bounds | null = null;
  let meshes: Mesh[] = [];
  let footer: Uint8Array | null = null;
  if (meshCount > 0) {
    bounds = { minimum: readVector3(reader), maximum: readVector3(reader) };
    meshes = reader.readList(meshCount, readMesh);
    footer = readFooter(reader);
  }
  requireFormat(reader.remaining === 0, `${reader.remaining} bytes left after the end of the model`);

  const unknown = { first, second, beforeTransform, afterTransformFloat, afterTransformInteger, footer };
  return { name, namespace, child, sibling, transform, bounds, meshes, unknown };
}
