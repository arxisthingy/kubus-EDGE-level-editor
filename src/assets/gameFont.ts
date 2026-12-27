/**
 * Purpose: read EDGE's lettering (font.bin), where every letter is a list of rectangles.
 * State: none.
 * Public API: readGameFont, Glyph, Stroke, FONT_BASELINE.
 */
import { BinaryReader, FormatError } from "../binary/binaryReader.ts";

/** Measured in the font's own squares, from the top left. */
export type Stroke = { x: number; y: number; width: number; height: number };
export type Glyph = { width: number; strokes: Stroke[] };

export const FONT_BASELINE = 7;

const SPACE_WIDTH = 3;

/** The file does not say which letter is which. This order was read from the drawn letters. */
const CHARACTER_RUNS: readonly (readonly [firstGlyph: number, characters: string])[] = [
  [0, "ABCDEFGHIJKLMNOPQRSTUVWXYZ"],
  [26, "abcdefghijklmnopqrstuvwxyz"],
  [62, "%123456789,.?!:'()_-=+@/\"çßâäêë"],
  [95, "ôöûü><[]ñ"],
  [106, "$é"],
  [113, "Ç"],
];
/** The game draws its large zero with the letter O. */
const ZERO_GLYPH = 14;

function readGlyph(reader: BinaryReader): Glyph {
  const strokeCount = reader.readUint8();
  const width = reader.readUint8();
  const strokes = reader.readList(strokeCount, (source) => ({
    x: source.readUint8(),
    y: source.readUint8(),
    width: source.readUint8(),
    height: source.readUint8(),
  }));
  return { width, strokes };
}

export function readGameFont(bytes: Uint8Array): Map<string, Glyph> {
  const reader = new BinaryReader(bytes);
  // Letter size, already known from the glyphs.
  reader.readUint16();
  const glyphs = reader.readList(reader.readUint16(), readGlyph);
  if (reader.remaining !== 0) {
    throw new FormatError(`${reader.remaining} bytes left after the end of the font`);
  }

  const font = new Map<string, Glyph>([[" ", { width: SPACE_WIDTH, strokes: [] }]]);
  const addCharacter = (character: string, index: number) => {
    const glyph = glyphs[index];
    if (!glyph) {
      throw new FormatError(`The font has no letter ${index}`);
    }
    font.set(character, glyph);
  };
  for (const [firstGlyph, characters] of CHARACTER_RUNS) {
    [...characters].forEach((character, offset) => addCharacter(character, firstGlyph + offset));
  }
  addCharacter("0", ZERO_GLYPH);
  return font;
}
