/**
 * Purpose: a 2D grid of on/off cells packed the way EDGE stores them.
 * State: each BitGrid owns its bytes.
 * Public API: BitGrid.
 */
const BITS_PER_BYTE = 8;
const HIGHEST_BIT = 0b1000_0000;

export class BitGrid {
  readonly width: number;
  readonly length: number;
  readonly bytes: Uint8Array;

  constructor(width: number, length: number, bytes?: Uint8Array) {
    const expectedBytes = BitGrid.byteCount(width, length);
    if (bytes && bytes.length !== expectedBytes) {
      throw new RangeError(`A ${width}x${length} grid needs ${expectedBytes} bytes, got ${bytes.length}`);
    }
    this.width = width;
    this.length = length;
    this.bytes = bytes ?? new Uint8Array(expectedBytes);
  }

  static byteCount(width: number, length: number): number {
    return Math.ceil((width * length) / BITS_PER_BYTE);
  }

  get(x: number, y: number): boolean {
    const { byteIndex, mask } = this.locate(x, y);
    return (this.bytes[byteIndex]! & mask) !== 0;
  }

  set(x: number, y: number, filled: boolean): void {
    const { byteIndex, mask } = this.locate(x, y);
    if (filled) {
      this.bytes[byteIndex]! |= mask;
      return;
    }
    this.bytes[byteIndex]! &= ~mask;
  }

  private locate(x: number, y: number): { byteIndex: number; mask: number } {
    const isInside = Number.isInteger(x) && Number.isInteger(y) && x >= 0 && y >= 0 && x < this.width && y < this.length;
    if (!isInside) {
      throw new RangeError(`Cell ${x},${y} is outside the ${this.width}x${this.length} grid`);
    }
    const cellIndex = y * this.width + x;
    // EDGE puts the first cell in the highest bit of each byte.
    return { byteIndex: Math.floor(cellIndex / BITS_PER_BYTE), mask: HIGHEST_BIT >> (cellIndex % BITS_PER_BYTE) };
  }
}
