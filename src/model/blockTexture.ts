/**
 * Purpose: where each side of a block is found in EDGE's block textures.
 * State: none.
 * Public API: BLOCK_COLUMNS, getTopColumn, getTextureRow, LEVEL_BASE_HEIGHT, TextureColumn.
 *
 * The texture has four columns, with one row per block of height, lowest at the bottom.
 */
const TEXTURE_ROW_HEIGHT = 0.24775;
const TEXTURE_ZERO_HEIGHT = 0.996;

/** The bottom layer is drawn as half blocks. */
export const LEVEL_BASE_HEIGHT = 0.5;

export type TextureColumn = { left: number; right: number };

export const BLOCK_COLUMNS = {
  south: { left: 0.01, right: 0.24 },
  east: { left: 0.26, right: 0.49 },
  evenTop: { left: 0.51, right: 0.74 },
  oddTop: { left: 0.76, right: 0.99 },
} as const satisfies Record<string, TextureColumn>;

/** Tops alternate between two shades, like a chessboard. */
export function getTopColumn(x: number, y: number): TextureColumn {
  if ((x + y) % 2 === 1) {
    return BLOCK_COLUMNS.oddTop;
  }
  return BLOCK_COLUMNS.evenTop;
}

export function getTextureRow(height: number): number {
  return TEXTURE_ZERO_HEIGHT - height * TEXTURE_ROW_HEIGHT;
}
