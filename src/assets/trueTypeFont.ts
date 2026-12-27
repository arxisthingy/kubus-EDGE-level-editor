/**
 * Purpose: turn EDGE's lettering into a TrueType font that browsers can use for real text.
 * State: none.
 * Public API: createTrueTypeFont, SQUARES_PER_EM.
 *
 * The tables follow the OpenType specification. All values are big-endian.
 */
import { FONT_BASELINE } from "./gameFont.ts";
import type { Glyph } from "./gameFont.ts";

/** At a font size of ten pixels, one square of a letter is one pixel. */
export const SQUARES_PER_EM = 10;

const UNITS_PER_SQUARE = 100;
const UNITS_PER_EM = SQUARES_PER_EM * UNITS_PER_SQUARE;
const LETTER_GAP = 2 * UNITS_PER_SQUARE;
const ASCENT = 8 * UNITS_PER_SQUARE;
const DESCENT = 2 * UNITS_PER_SQUARE;
const LOWERCASE_HEIGHT = 5 * UNITS_PER_SQUARE;
const POINTS_PER_STROKE = 4;
const ON_CURVE_POINT = 1;
const TRUETYPE_VERSION = 0x00010000;
const HEAD_MAGIC = 0x5f0f3cf5;
const CHECKSUM_TARGET = 0xb1b0afba;
const CHECKSUM_ADJUSTMENT_OFFSET = 8;
const TABLE_ALIGNMENT = 4;
const DIRECTORY_HEADER_BYTES = 12;
const DIRECTORY_ENTRY_BYTES = 16;
const LAST_CHARACTER_CODE = 0xffff;
const WINDOWS_PLATFORM = 3;
const UNICODE_ENCODING = 1;
const ENGLISH = 0x0409;
const REGULAR_WEIGHT = 400;
const REGULAR_STYLE = 0x40;
const FAMILY_NAME = "Game Lettering";

type Outline = { left: number; right: number; bottom: number; top: number; data: Uint8Array };
type FontGlyph = { code: number; advance: number; outline: Outline | null; contourCount: number };
type Table = { tag: string; data: Uint8Array };

class BigEndianBytes {
  private readonly values: number[] = [];

  uint8(...values: number[]): this {
    this.values.push(...values.map((value) => value & 0xff));
    return this;
  }

  uint16(...values: number[]): this {
    for (const value of values) {
      this.uint8(value >> 8, value);
    }
    return this;
  }

  uint32(...values: number[]): this {
    for (const value of values) {
      this.uint16(value >>> 16, value);
    }
    return this;
  }

  text(text: string): this {
    return this.uint8(...new TextEncoder().encode(text));
  }

  toBytes(): Uint8Array {
    return Uint8Array.from(this.values);
  }
}

function alignLength(length: number): number {
  return Math.ceil(length / TABLE_ALIGNMENT) * TABLE_ALIGNMENT;
}

function joinAligned(parts: Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(parts.reduce((total, part) => total + alignLength(part.length), 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += alignLength(part.length);
  }
  return joined;
}

function toDifferences(values: number[]): number[] {
  return values.map((value, index) => value - (values[index - 1] ?? 0));
}

function createOutline(glyph: Glyph): Outline | null {
  if (glyph.strokes.length === 0) {
    return null;
  }
  const horizontal: number[] = [];
  const vertical: number[] = [];
  for (const stroke of glyph.strokes) {
    const left = stroke.x * UNITS_PER_SQUARE;
    const right = (stroke.x + stroke.width) * UNITS_PER_SQUARE;
    const top = (FONT_BASELINE - stroke.y) * UNITS_PER_SQUARE;
    const bottom = top - stroke.height * UNITS_PER_SQUARE;
    // Outer contours run clockwise.
    horizontal.push(left, right, right, left);
    vertical.push(top, top, bottom, bottom);
  }
  const box = {
    left: Math.min(...horizontal),
    right: Math.max(...horizontal),
    bottom: Math.min(...vertical),
    top: Math.max(...vertical),
  };
  const data = new BigEndianBytes()
    .uint16(glyph.strokes.length, box.left, box.bottom, box.right, box.top)
    .uint16(...glyph.strokes.map((_, index) => (index + 1) * POINTS_PER_STROKE - 1))
    .uint16(0)
    .uint8(...horizontal.map(() => ON_CURVE_POINT))
    .uint16(...toDifferences(horizontal), ...toDifferences(vertical))
    .toBytes();
  return { ...box, data };
}

/** Sorted by character. The first glyph stands for a missing letter and must exist. */
function createFontGlyphs(font: ReadonlyMap<string, Glyph>): FontGlyph[] {
  const glyphs = [...font].map(([character, glyph]) => ({
    code: character.codePointAt(0)!,
    advance: glyph.width * UNITS_PER_SQUARE + LETTER_GAP,
    outline: createOutline(glyph),
    contourCount: glyph.strokes.length,
  }));
  glyphs.sort((first, second) => first.code - second.code);
  return [{ code: 0, advance: UNITS_PER_EM, outline: null, contourCount: 0 }, ...glyphs];
}

function createCharacterMap(glyphs: FontGlyph[]): Uint8Array {
  const codes = glyphs.slice(1).map((glyph) => glyph.code);
  const segmentCount = codes.length + 1;
  const searchPower = Math.floor(Math.log2(segmentCount));
  const searchRange = 2 ** (searchPower + 1);
  const headerBytes = 16;
  const bytesPerSegment = 8;
  return new BigEndianBytes()
    .uint16(0, 1, WINDOWS_PLATFORM, UNICODE_ENCODING)
    .uint32(12)
    .uint16(4, headerBytes + segmentCount * bytesPerSegment, 0, segmentCount * 2)
    .uint16(searchRange, searchPower, segmentCount * 2 - searchRange)
    .uint16(...codes, LAST_CHARACTER_CODE, 0, ...codes, LAST_CHARACTER_CODE)
    .uint16(...codes.map((code, index) => index + 1 - code), 1)
    .uint16(...codes.map(() => 0), 0)
    .toBytes();
}

function createNameTable(): Uint8Array {
  const names: [id: number, text: string][] = [[1, FAMILY_NAME], [2, "Regular"], [4, FAMILY_NAME], [6, FAMILY_NAME]];
  const records = new BigEndianBytes().uint16(0, names.length, 6 + names.length * 12);
  const texts = new BigEndianBytes();
  let offset = 0;
  for (const [id, text] of names) {
    const length = text.length * 2;
    records.uint16(WINDOWS_PLATFORM, UNICODE_ENCODING, ENGLISH, id, length, offset);
    texts.uint16(...[...text].map((character) => character.charCodeAt(0)));
    offset += length;
  }
  return Uint8Array.from([...records.toBytes(), ...texts.toBytes()]);
}

function createWindowsMetrics(glyphs: FontGlyph[]): Uint8Array {
  const averageAdvance = Math.round(glyphs.reduce((total, glyph) => total + glyph.advance, 0) / glyphs.length);
  const smallTextMetrics = [650, 600, 0, 75, 650, 600, 0, 350];
  const strikeout = [UNITS_PER_SQUARE, 3 * UNITS_PER_SQUARE];
  return new BigEndianBytes()
    .uint16(4, averageAdvance, REGULAR_WEIGHT, 5, 0, ...smallTextMetrics, ...strikeout, 0)
    .uint8(...new Array<number>(10).fill(0))
    .uint32(1, 0, 0, 0)
    .text("NONE")
    .uint16(REGULAR_STYLE, glyphs[1]!.code, glyphs.at(-1)!.code)
    .uint16(ASCENT, -DESCENT, 0, ASCENT, DESCENT)
    .uint32(1, 0)
    .uint16(LOWERCASE_HEIGHT, FONT_BASELINE * UNITS_PER_SQUARE, 0, " ".charCodeAt(0), 0)
    .toBytes();
}

function createTables(glyphs: FontGlyph[]): Table[] {
  const outlines = glyphs.flatMap((glyph) => glyph.outline ?? []);
  const left = Math.min(...outlines.map((outline) => outline.left));
  const right = Math.max(...outlines.map((outline) => outline.right));
  const bottom = Math.min(...outlines.map((outline) => outline.bottom));
  const top = Math.max(...outlines.map((outline) => outline.top));
  const maxContours = Math.max(...glyphs.map((glyph) => glyph.contourCount));
  const maxAdvance = Math.max(...glyphs.map((glyph) => glyph.advance));
  const minRightGap = Math.min(...glyphs.map((glyph) => glyph.advance - (glyph.outline?.right ?? 0)));

  const locations = new BigEndianBytes().uint32(0);
  const metrics = new BigEndianBytes();
  let offset = 0;
  for (const glyph of glyphs) {
    offset += alignLength(glyph.outline?.data.length ?? 0);
    locations.uint32(offset);
    metrics.uint16(glyph.advance, glyph.outline?.left ?? 0);
  }
  const header = new BigEndianBytes()
    .uint32(TRUETYPE_VERSION, TRUETYPE_VERSION, 0, HEAD_MAGIC)
    .uint16(3, UNITS_PER_EM)
    .uint32(0, 0, 0, 0)
    .uint16(left, bottom, right, top, 0, SQUARES_PER_EM, 2, 1, 0);
  const horizontalHeader = new BigEndianBytes()
    .uint32(TRUETYPE_VERSION)
    .uint16(ASCENT, -DESCENT, 0, maxAdvance, left, minRightGap, right, 1, 0, 0, 0, 0, 0, 0, 0, glyphs.length);
  const limits = new BigEndianBytes()
    .uint32(TRUETYPE_VERSION)
    .uint16(glyphs.length, maxContours * POINTS_PER_STROKE, maxContours, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0);
  const printing = new BigEndianBytes().uint32(0x00030000, 0).uint16(-UNITS_PER_SQUARE, UNITS_PER_SQUARE).uint32(0, 0, 0, 0, 0);

  // The directory must list the tables in alphabetical order.
  return [
    { tag: "OS/2", data: createWindowsMetrics(glyphs) },
    { tag: "cmap", data: createCharacterMap(glyphs) },
    { tag: "glyf", data: joinAligned(glyphs.flatMap((glyph) => glyph.outline?.data ?? [])) },
    { tag: "head", data: header.toBytes() },
    { tag: "hhea", data: horizontalHeader.toBytes() },
    { tag: "hmtx", data: metrics.toBytes() },
    { tag: "loca", data: locations.toBytes() },
    { tag: "maxp", data: limits.toBytes() },
    { tag: "name", data: createNameTable() },
    { tag: "post", data: printing.toBytes() },
  ];
}

function computeChecksum(bytes: Uint8Array): number {
  const aligned = joinAligned([bytes]);
  const view = new DataView(aligned.buffer);
  let sum = 0;
  for (let offset = 0; offset < aligned.length; offset += TABLE_ALIGNMENT) {
    sum = (sum + view.getUint32(offset)) >>> 0;
  }
  return sum;
}

export function createTrueTypeFont(font: ReadonlyMap<string, Glyph>): Uint8Array {
  const tables = createTables(createFontGlyphs(font));
  const searchPower = Math.floor(Math.log2(tables.length));
  const searchRange = 2 ** searchPower * DIRECTORY_ENTRY_BYTES;
  const directory = new BigEndianBytes()
    .uint32(TRUETYPE_VERSION)
    .uint16(tables.length, searchRange, searchPower, tables.length * DIRECTORY_ENTRY_BYTES - searchRange);
  let offset = DIRECTORY_HEADER_BYTES + tables.length * DIRECTORY_ENTRY_BYTES;
  let headerOffset = 0;
  for (const { tag, data } of tables) {
    directory.text(tag).uint32(computeChecksum(data), offset, data.length);
    if (tag === "head") {
      headerOffset = offset;
    }
    offset += alignLength(data.length);
  }
  const file = joinAligned([directory.toBytes(), ...tables.map((table) => table.data)]);
  new DataView(file.buffer).setUint32(headerOffset + CHECKSUM_ADJUSTMENT_OFFSET, CHECKSUM_TARGET - computeChecksum(file));
  return file;
}
