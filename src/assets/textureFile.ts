/**
 * Purpose: get the picture out of an EDGE texture (.etx) file.
 * State: none.
 * Public API: readTextureImage.
 */
import { BinaryReader, FormatError } from "../binary/binaryReader.ts";

/** Version, name and namespace come before the picture. */
const HEADER_BYTE_COUNT = 136;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47];

export function readTextureImage(bytes: Uint8Array): Uint8Array {
  const reader = new BinaryReader(bytes);
  reader.readBytes(HEADER_BYTE_COUNT);
  const image = reader.readBytes(reader.remaining);
  if (PNG_SIGNATURE.some((value, index) => image[index] !== value)) {
    throw new FormatError("This texture does not contain a PNG picture");
  }
  return image;
}
