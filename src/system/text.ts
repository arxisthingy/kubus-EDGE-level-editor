/**
 * Purpose: turn file contents into text and back.
 * State: none.
 * Public API: decodeText, encodeText, decodeLatin1, encodeLatin1.
 */
export function decodeText(bytes: Uint8Array): string {
  return new TextDecoder().decode(bytes);
}

export function encodeText(text: string): Uint8Array {
  return new TextEncoder().encode(text);
}

/** TextDecoder reads latin1 as Windows-1252, which would change some characters. */
export function decodeLatin1(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => String.fromCharCode(byte)).join("");
}

export function encodeLatin1(text: string): Uint8Array {
  return Uint8Array.from(text, (character) => character.charCodeAt(0));
}
