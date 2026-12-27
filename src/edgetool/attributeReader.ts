/**
 * Purpose: read the values EdgeTool puts in attributes. A missing attribute gives the default EdgeTool uses.
 * State: none.
 * Public API: readNumber, readFlag, readVector, readRadius, readSize, readChoice.
 */
import type { LevelSize, Vector } from "../level/levelTypes.ts";
import { getAttribute } from "./xmlReader.ts";
import type { XmlElement } from "./xmlReader.ts";

const TRUE_PATTERN = /^\s*(true|1)\s*$/i;
const FALSE_PATTERN = /^\s*(false|0)\s*$/i;

function createError(element: XmlElement, name: string, text: string | null): Error {
  if (text === null) {
    return new Error(`${element.name} has no ${name}`);
  }
  return new Error(`${element.name} has a ${name} that cannot be read: "${text}"`);
}

function parseWhole(text: string): number {
  if (!/^\s*[+-]?\d+\s*$/.test(text)) {
    return Number.NaN;
  }
  return Number(text);
}

export function readNumber(element: XmlElement, name: string, fallback?: number): number {
  const text = getAttribute(element, name);
  if (text === null && fallback !== undefined) {
    return fallback;
  }
  const value = parseWhole(text ?? "");
  if (Number.isNaN(value)) {
    throw createError(element, name, text);
  }
  return value;
}

export function readFlag(element: XmlElement, name: string, fallback: boolean): boolean {
  const text = getAttribute(element, name);
  if (text === null) {
    return fallback;
  }
  if (TRUE_PATTERN.test(text)) {
    return true;
  }
  if (!FALSE_PATTERN.test(text)) {
    throw createError(element, name, text);
  }
  return false;
}

function readParts(element: XmlElement, name: string, count: number, separator: string): number[] | null {
  const text = getAttribute(element, name);
  if (text === null) {
    return null;
  }
  const parts = text.replace(/^\s*\(|\)\s*$/g, "").split(separator).map(parseWhole);
  if (parts.length !== count || parts.some(Number.isNaN)) {
    throw createError(element, name, text);
  }
  return parts;
}

export function readVector(element: XmlElement, name: string, fallback?: Vector): Vector {
  const parts = readParts(element, name, 3, ",");
  if (parts) {
    const [x, y, z] = parts as [number, number, number];
    return { x, y, z };
  }
  if (!fallback) {
    throw createError(element, name, null);
  }
  return { ...fallback };
}

export function readRadius(element: XmlElement): { radiusX: number; radiusY: number } {
  const [radiusX, radiusY] = (readParts(element, "Radius", 2, ",") ?? [0, 0]) as [number, number];
  return { radiusX, radiusY };
}

export function readSize(element: XmlElement): LevelSize {
  const parts = readParts(element, "Size", 3, "x");
  if (!parts) {
    throw createError(element, "Size", null);
  }
  const [width, length, height] = parts as [number, number, number];
  return { width, length, height };
}

/** The attribute holds a name, or its place in the list of names. */
export function readChoice(element: XmlElement, name: string, names: readonly string[], fallback: number): number {
  const text = getAttribute(element, name)?.trim();
  if (text === undefined) {
    return fallback;
  }
  const index = names.findIndex((known) => known.toLowerCase() === text.toLowerCase());
  if (index >= 0) {
    return index;
  }
  const place = parseWhole(text);
  if (!(place >= 0 && place < names.length)) {
    throw createError(element, name, text);
  }
  return place;
}
