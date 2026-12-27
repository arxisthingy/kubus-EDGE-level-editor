/**
 * Purpose: read how red each pixel of a PNG is. EdgeTool draws a map's blocks as images, and only red counts.
 * State: none.
 * Public API: RedImage, readRedImage.
 */
import { unzlibSync } from "three/addons/libs/fflate.module.js";
import { decodeText } from "../system/text.ts";

export type RedImage = { width: number; height: number; red: Uint8Array };

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const CHUNK_OVERHEAD = 12;
/** Far above the largest map, so a broken file cannot use up the memory. */
const MAX_SIDE = 4096;
const PALETTE_COLOR = 3;
const PALETTE_ENTRY_BYTES = 3;
const BITS_PER_BYTE = 8;
const CHANNEL_COUNTS: Record<number, number> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };

type Header = { width: number; height: number; bitDepth: number; colorType: number; isInterlaced: boolean };
type Chunks = { header: Header; palette: Uint8Array; pixels: Uint8Array };

function readNumber(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength).getUint32(offset);
}

function joinParts(parts: readonly Uint8Array[]): Uint8Array {
  const joined = new Uint8Array(parts.reduce((total, part) => total + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    joined.set(part, offset);
    offset += part.length;
  }
  return joined;
}

function readHeader(data: Uint8Array): Header {
  return {
    width: readNumber(data, 0),
    height: readNumber(data, 4),
    bitDepth: data[8]!,
    colorType: data[9]!,
    isInterlaced: data[12] !== 0,
  };
}

function readChunks(bytes: Uint8Array): Chunks {
  let header: Header | null = null;
  let palette: Uint8Array = new Uint8Array();
  const pixels: Uint8Array[] = [];
  let offset = SIGNATURE.length;
  while (offset + CHUNK_OVERHEAD <= bytes.length) {
    const length = readNumber(bytes, offset);
    const type = decodeText(bytes.subarray(offset + 4, offset + 8));
    const data = bytes.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      header = readHeader(data);
    } else if (type === "PLTE") {
      palette = data;
    } else if (type === "IDAT") {
      pixels.push(data);
    }
    offset += length + CHUNK_OVERHEAD;
  }
  if (!header) {
    throw new Error("The image has no header");
  }
  return { header, palette, pixels: joinParts(pixels) };
}

function predict(left: number, above: number, corner: number): number {
  const estimate = left + above - corner;
  const toLeft = Math.abs(estimate - left);
  const toAbove = Math.abs(estimate - above);
  const toCorner = Math.abs(estimate - corner);
  if (toLeft <= toAbove && toLeft <= toCorner) {
    return left;
  }
  if (toAbove <= toCorner) {
    return above;
  }
  return corner;
}

const FILTERS: readonly ((left: number, above: number, corner: number) => number)[] = [
  () => 0,
  (left) => left,
  (_left, above) => above,
  (left, above) => (left + above) >> 1,
  predict,
];

/** PNG stores rows as differences from the pixels around them. */
function restoreRows(data: Uint8Array, rowBytes: number, height: number, step: number): Uint8Array {
  const rows = new Uint8Array(rowBytes * height);
  for (let y = 0; y < height; y++) {
    const source = y * (rowBytes + 1);
    const filter = FILTERS[data[source]!];
    if (!filter) {
      throw new Error("The image uses an unknown filter");
    }
    const row = y * rowBytes;
    for (let x = 0; x < rowBytes; x++) {
      let left = 0;
      let above = 0;
      let corner = 0;
      if (x >= step) {
        left = rows[row + x - step]!;
      }
      if (y > 0) {
        above = rows[row + x - rowBytes]!;
      }
      if (x >= step && y > 0) {
        corner = rows[row + x - rowBytes - step]!;
      }
      rows[row + x] = data[source + 1 + x]! + filter(left, above, corner);
    }
  }
  return rows;
}

function readSample(rows: Uint8Array, rowStart: number, x: number, header: Header, channels: number): number {
  const { bitDepth, colorType } = header;
  if (bitDepth >= BITS_PER_BYTE) {
    return rows[rowStart + x * channels * (bitDepth / BITS_PER_BYTE)]!;
  }
  const bit = x * bitDepth;
  const largest = (1 << bitDepth) - 1;
  const value = (rows[rowStart + (bit >> 3)]! >> (BITS_PER_BYTE - bitDepth - (bit & 7))) & largest;
  if (colorType === PALETTE_COLOR) {
    return value;
  }
  return Math.round((value * 255) / largest);
}

export function readRedImage(bytes: Uint8Array): RedImage {
  if (SIGNATURE.some((byte, index) => bytes[index] !== byte)) {
    throw new Error("The file is not a PNG image");
  }
  const { header, palette, pixels } = readChunks(bytes);
  const { width, height, bitDepth, colorType } = header;
  const channels = CHANNEL_COUNTS[colorType];
  if (!channels || header.isInterlaced || width > MAX_SIDE || height > MAX_SIDE) {
    throw new Error("The image is of a kind that cannot be read. Save it as an ordinary PNG.");
  }
  const rowBytes = Math.ceil((width * channels * bitDepth) / BITS_PER_BYTE);
  const byteCount = (rowBytes + 1) * height;
  const data = unzlibSync(pixels, { out: new Uint8Array(byteCount + 1) });
  if (data.length < byteCount) {
    throw new Error("The image is not complete");
  }
  const rows = restoreRows(data, rowBytes, height, Math.max(1, (channels * bitDepth) / BITS_PER_BYTE));
  const red = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = readSample(rows, y * rowBytes, x, header, channels);
      if (colorType === PALETTE_COLOR) {
        value = palette[value * PALETTE_ENTRY_BYTES] ?? 0;
      }
      red[y * width + x] = value;
    }
  }
  return { width, height, red };
}
