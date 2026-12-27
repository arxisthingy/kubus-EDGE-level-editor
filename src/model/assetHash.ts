/**
 * Purpose: compute the hashed names EDGE uses to find its asset files.
 * State: two CRC lookup tables, filled once.
 * Public API: AssetHash, hashAsset, hashToHex, hashFromHex, NO_ASSET,
 * MODELS_NAMESPACE, TEXTURES_NAMESPACE.
 */
const NAME_POLYNOMIAL = 0xedb88320;
const NAMESPACE_POLYNOMIAL = ~NAME_POLYNOMIAL >>> 0;
const HEX_DIGITS = 8;

export const MODELS_NAMESPACE = "models";
export const TEXTURES_NAMESPACE = "textures";

export type AssetHash = { name: number; namespace: number };

export const NO_ASSET: Readonly<AssetHash> = { name: 0, namespace: 0 };

const nameTable = createCrcTable(NAME_POLYNOMIAL);
const namespaceTable = createCrcTable(NAMESPACE_POLYNOMIAL);

function createCrcTable(polynomial: number): Uint32Array {
  return Uint32Array.from({ length: 256 }, (_, index) => {
    let value = index;
    for (let bit = 0; bit < 8; bit++) {
      const lowestBit = value & 1;
      value >>>= 1;
      if (lowestBit === 1) {
        value ^= polynomial;
      }
    }
    return value;
  });
}

function hashText(text: string, table: Uint32Array): number {
  let crc = 0;
  // EDGE hashes text from its last character to its first.
  for (const byte of new TextEncoder().encode(text).reverse()) {
    crc = table[(crc ^ byte) & 0xff]! ^ (crc >>> 8);
  }
  return crc >>> 0;
}

function toHex(value: number): string {
  return value.toString(16).toUpperCase().padStart(HEX_DIGITS, "0");
}

/** The name must not include a file extension. */
export function hashAsset(name: string, namespace: string): AssetHash {
  return { name: hashText(name, nameTable), namespace: hashText(namespace, namespaceTable) };
}

export function hashToHex(hash: AssetHash): string {
  return toHex(hash.name) + toHex(hash.namespace);
}

export function hashFromHex(hex: string): AssetHash {
  if (!/^[0-9A-F]{16}$/i.test(hex)) {
    throw new RangeError(`${hex} is not a 16 digit asset hash`);
  }
  return { name: parseInt(hex.slice(0, HEX_DIGITS), 16), namespace: parseInt(hex.slice(HEX_DIGITS), 16) };
}
