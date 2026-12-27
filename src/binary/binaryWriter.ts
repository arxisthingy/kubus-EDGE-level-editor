/**
 * Purpose: write little-endian values, refusing any that do not fit.
 * State: each BinaryWriter owns its growing buffer.
 * Public API: BinaryWriter.
 */
const INITIAL_CAPACITY = 4096;

export class BinaryWriter {
  private bytes = new Uint8Array(INITIAL_CAPACITY);
  private view = new DataView(this.bytes.buffer);
  private position = 0;

  writeUint8(value: number): void {
    requireInteger(value, 0, 0xff);
    const start = this.reserve(1);
    this.view.setUint8(start, value);
  }

  writeInt16(value: number): void {
    requireInteger(value, -0x8000, 0x7fff);
    const start = this.reserve(2);
    this.view.setInt16(start, value, true);
  }

  writeUint16(value: number): void {
    requireInteger(value, 0, 0xffff);
    const start = this.reserve(2);
    this.view.setUint16(start, value, true);
  }

  writeInt32(value: number): void {
    requireInteger(value, -0x80000000, 0x7fffffff);
    const start = this.reserve(4);
    this.view.setInt32(start, value, true);
  }

  writeUint32(value: number): void {
    requireInteger(value, 0, 0xffffffff);
    const start = this.reserve(4);
    this.view.setUint32(start, value, true);
  }

  writeFloat32(value: number): void {
    const start = this.reserve(4);
    this.view.setFloat32(start, value, true);
  }

  writeFloat32Array(values: Float32Array): void {
    for (const value of values) {
      this.writeFloat32(value);
    }
  }

  writeBoolean(value: boolean): void {
    this.writeUint8(Number(value));
  }

  writeBytes(source: Uint8Array): void {
    const start = this.reserve(source.length);
    this.bytes.set(source, start);
  }

  writeCountedList<Item>(items: Item[], writeItem: (writer: BinaryWriter, item: Item) => void): void {
    this.writeUint16(items.length);
    for (const item of items) {
      writeItem(this, item);
    }
  }

  toBytes(): Uint8Array {
    return this.bytes.slice(0, this.position);
  }

  /** May replace the view, so call it before touching the view. */
  private reserve(count: number): number {
    const start = this.position;
    const needed = start + count;
    if (needed > this.bytes.length) {
      const grown = new Uint8Array(Math.max(needed, this.bytes.length * 2));
      grown.set(this.bytes);
      this.bytes = grown;
      this.view = new DataView(grown.buffer);
    }
    this.position = needed;
    return start;
  }
}

function requireInteger(value: number, minimum: number, maximum: number): void {
  if (!Number.isInteger(value) || value < minimum || value > maximum) {
    throw new RangeError(`${value} must be a whole number from ${minimum} to ${maximum}`);
  }
}
