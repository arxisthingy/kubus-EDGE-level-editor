/**
 * Purpose: turn a Model into the bytes of an .eso file.
 * State: none.
 * Public API: writeModel.
 */
import { BinaryWriter } from "../binary/binaryWriter.ts";
import type { AssetHash } from "./assetHash.ts";
import {
  COLOR_BYTE_COUNT,
  FOOTER_BYTE_COUNT,
  FORMAT_VERSION,
  MAX_MESH_VERTICES,
  MeshFlag,
  NAME_BYTE_COUNT,
  UNKNOWN_BEFORE_TRANSFORM_COUNT,
  VERTICES_PER_TRIANGLE,
} from "./modelFormat.ts";
import type { Mesh, Model, ModelTransform, Vector3 } from "./modelTypes.ts";

function requireModel(condition: boolean, message: string): void {
  if (!condition) {
    throw new RangeError(message);
  }
}

function writeFixedText(writer: BinaryWriter, text: string): void {
  const textBytes = new TextEncoder().encode(text);
  requireModel(textBytes.length < NAME_BYTE_COUNT, `"${text}" is longer than ${NAME_BYTE_COUNT - 1} bytes`);
  const padded = new Uint8Array(NAME_BYTE_COUNT);
  padded.set(textBytes);
  writer.writeBytes(padded);
}

function writeHash(writer: BinaryWriter, hash: AssetHash): void {
  writer.writeUint32(hash.name);
  writer.writeUint32(hash.namespace);
}

function writeVector3(writer: BinaryWriter, vector: Vector3): void {
  writer.writeFloat32(vector.x);
  writer.writeFloat32(vector.y);
  writer.writeFloat32(vector.z);
}

function writeTransform(writer: BinaryWriter, transform: ModelTransform): void {
  writer.writeFloat32(transform.uniformScale);
  writeVector3(writer, transform.translate);
  writeVector3(writer, transform.rotate);
  writeVector3(writer, transform.scale);
}

function flagIfPresent(flag: number, attribute: Float32Array | Uint8Array | null): number {
  if (!attribute) {
    return 0;
  }
  return flag;
}

function getMeshFlags(mesh: Mesh): number {
  return (
    flagIfPresent(MeshFlag.Normals, mesh.normals) |
    flagIfPresent(MeshFlag.Colors, mesh.colors) |
    flagIfPresent(MeshFlag.TextureCoordinates, mesh.textureCoordinates) |
    flagIfPresent(MeshFlag.SecondTextureCoordinates, mesh.secondTextureCoordinates)
  );
}

function writeFloatsIfPresent(writer: BinaryWriter, values: Float32Array | null, expectedLength: number): void {
  if (!values) {
    return;
  }
  requireModel(values.length === expectedLength, `A mesh attribute has ${values.length} values, expected ${expectedLength}`);
  writer.writeFloat32Array(values);
}

function writeColorsIfPresent(writer: BinaryWriter, colors: Uint8Array | null, vertexCount: number): void {
  if (!colors) {
    return;
  }
  requireModel(colors.length === vertexCount * COLOR_BYTE_COUNT, "A mesh needs one color per vertex");
  writer.writeBytes(colors);
}

function writeMesh(writer: BinaryWriter, mesh: Mesh): void {
  const vertexCount = mesh.positions.length / 3;
  requireModel(Number.isInteger(vertexCount / VERTICES_PER_TRIANGLE), "A mesh must consist of whole triangles");
  requireModel(vertexCount <= MAX_MESH_VERTICES, `A mesh can hold at most ${MAX_MESH_VERTICES} vertices`);
  writeHash(writer, mesh.material);
  writer.writeUint32(getMeshFlags(mesh));
  writer.writeInt32(vertexCount);
  writer.writeInt32(vertexCount / VERTICES_PER_TRIANGLE);
  writer.writeInt32(0);
  writer.writeFloat32Array(mesh.positions);
  writeFloatsIfPresent(writer, mesh.normals, vertexCount * 3);
  writeColorsIfPresent(writer, mesh.colors, vertexCount);
  writeFloatsIfPresent(writer, mesh.textureCoordinates, vertexCount * 2);
  writeFloatsIfPresent(writer, mesh.secondTextureCoordinates, vertexCount * 2);
  for (let index = 0; index < vertexCount; index++) {
    writer.writeUint16(index);
  }
}

function writeFooter(writer: BinaryWriter, footer: Uint8Array | null): void {
  if (!footer) {
    writer.writeUint32(0);
    return;
  }
  requireModel(footer.length === FOOTER_BYTE_COUNT, `A footer must be ${FOOTER_BYTE_COUNT} bytes`);
  writer.writeUint32(1);
  writer.writeBytes(footer);
}

export function writeModel(model: Model): Uint8Array {
  const { bounds, meshes, unknown } = model;
  requireModel(meshes.length > 0 === (bounds !== null), "Bounds go with meshes, and only with them");
  requireModel(unknown.beforeTransform.length === UNKNOWN_BEFORE_TRANSFORM_COUNT, "Wrong number of unknown header fields");

  const writer = new BinaryWriter();
  writer.writeUint32(FORMAT_VERSION.low);
  writer.writeUint32(FORMAT_VERSION.high);
  writeFixedText(writer, model.name);
  writeFixedText(writer, model.namespace);
  writer.writeInt32(unknown.first);
  writer.writeInt32(unknown.second);
  writeHash(writer, model.child);
  writeHash(writer, model.sibling);
  for (const value of unknown.beforeTransform) {
    writer.writeInt32(value);
  }
  writeTransform(writer, model.transform);
  writer.writeFloat32(unknown.afterTransformFloat);
  writer.writeInt32(unknown.afterTransformInteger);
  writer.writeInt32(meshes.length);
  if (!bounds) {
    return writer.toBytes();
  }
  writeVector3(writer, bounds.minimum);
  writeVector3(writer, bounds.maximum);
  for (const mesh of meshes) {
    writeMesh(writer, mesh);
  }
  writeFooter(writer, unknown.footer);
  return writer.toBytes();
}
