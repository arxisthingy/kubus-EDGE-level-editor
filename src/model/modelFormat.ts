/**
 * Purpose: constants shared by the model reader and writer.
 * State: none.
 * Public API: the constants below.
 */
export const FORMAT_VERSION = { low: 0x00000003, high: 0x00180000 } as const;
export const NAME_BYTE_COUNT = 64;
export const FOOTER_BYTE_COUNT = 16;
export const UNKNOWN_BEFORE_TRANSFORM_COUNT = 3;
export const VERTICES_PER_TRIANGLE = 3;
export const COLOR_BYTE_COUNT = 4;

/** Vertex indices are 16-bit, and a mesh must end on a whole triangle. */
export const MAX_MESH_VERTICES = 65535;

export const MeshFlag = { Normals: 1, Colors: 2, TextureCoordinates: 4, SecondTextureCoordinates: 8 } as const;
export const ALL_MESH_FLAGS = 15;
