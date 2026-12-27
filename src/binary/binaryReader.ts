/**
 * Purpose: read little-endian values from bytes. Bad data throws.
 * State: each BinaryReader owns its read position.
 * Public API: BinaryReader, FormatError.
 */
export class FormatError extends Error {
  override name = "FormatError";
}

export class BinaryReader {
  private readonly bytes: Uint8Array;
  private readonly view: DataView;
  private position = 0;

  constructor(bytes: Uint8Array) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get remaining(): number {
    return this.bytes.length - this.position;
  }

  readUint8(): number {
    return this.view.getUint8(this.advance(1));
  }

  readInt16(): number {
    return this.view.getInt16(this.advance(2), true);
  }

  readUint16(): number {
    return this.view.getUint16(this.advance(2), true);
  }

  readUint32(): number {
    return this.view.getUint32(this.advance(4), true);
  }

  readInt32(): number {
    return this.view.getInt32(this.advance(4), true);
  }

  readFloat32(): number {
    return this.view.getFloat32(this.advance(4), true);
  }

  readFloat32Array(count: number): Float32Array {
    this.requireRemaining(count * Float32Array.BYTES_PER_ELEMENT);
    return Float32Array.from({ length: count }, () => this.readFloat32());
  }

  readBoolean(): boolean {
    const start = this.position;
    const value = this.readUint8();
    if (value > 1) {
      throw new FormatError(`Expected 0 or 1 at byte ${start}, found ${value}`);
    }
    return value === 1;
  }

  readBytes(count: number): Uint8Array {
    const start = this.advance(count);
    // Node's Buffer.slice shares memory, so copy explicitly.
    return new Uint8Array(this.bytes.subarray(start, start + count));
  }

  readList<Item>(count: number, readItem: (reader: BinaryReader) => Item): Item[] {
    const items: Item[] = [];
    for (let index = 0; index < count; index++) {
      items.push(readItem(this));
    }
    return items;
  }

  private advance(count: number): number {
    this.requireRemaining(count);
    const start = this.position;
    this.position += count;
    return start;
  }

  private requireRemaining(count: number): void {
    if (count < 0 || count > this.remaining) {
      throw new FormatError(`Cannot read ${count} bytes at byte ${this.position}: ${this.remaining} left`);
    }
  }
}
