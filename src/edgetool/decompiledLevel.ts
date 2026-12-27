/**
 * Purpose: read a level that EdgeTool decompiled into an XML file and one image for each layer of blocks.
 * State: none.
 * Public API: readDecompiledLevel, DecompiledLevel.
 */
import { createEmptyLevel } from "../level/createLevel.ts";
import type { Level } from "../level/levelTypes.ts";
import { TIME_THRESHOLD_COUNT } from "../level/levelTypes.ts";
import { readNumber, readSize, readVector } from "./attributeReader.ts";
import { PartReader } from "./decompiledParts.ts";
import { modernizePart } from "./oldFormat.ts";
import type { RedImage } from "./pngReader.ts";
import { getAttribute } from "./xmlReader.ts";
import type { XmlElement } from "./xmlReader.ts";

const DEFAULT_TIMES = "1,2,3,4,5";
const DEFAULT_MUSIC = 6;
const DEFAULT_LENS = 22;
const NO_ZOOM = -1;
const MAX_SIDE = 1024;
const MAX_HEIGHT = 255;

/** In the images full red is a block, and weaker red a platform that stands in for one. */
const BLOCK_RED = 255;
const PLATFORM_RED = 128;
const STARTS_ITSELF_BIT = 0x40;
const FULL_BLOCK_BIT = 0x20;

export type DecompiledLevel = { level: Level; notes: string[] };
export type FindImage = (suffix: string) => RedImage | null;

function readTimes(element: XmlElement): number[] {
  const times = (getAttribute(element, "TimeThresholds") ?? DEFAULT_TIMES).split(",").map((text) => Number(text.trim()));
  if (times.length !== TIME_THRESHOLD_COUNT || !times.every(Number.isInteger)) {
    throw new Error("The rank times cannot be read");
  }
  return times;
}

function readStartCamera(level: Level, element: XmlElement): void {
  level.zoom = readNumber(element, "Zoom", NO_ZOOM);
  if (level.zoom >= 0) {
    return;
  }
  const valueIsAngle = getAttribute(element, "Angle") !== null;
  let value = readNumber(element, "FieldOfView", DEFAULT_LENS);
  if (valueIsAngle) {
    value = readNumber(element, "Angle");
  }
  level.camera = { value, valueIsAngle };
}

function findSizedImage(findImage: FindImage, suffix: string, width: number, height: number, notes: string[]): RedImage | null {
  const image = findImage(suffix);
  if (image && (image.width !== width || image.height !== height)) {
    notes.push(`The image ending in ${suffix} is ${image.width}x${image.height} instead of ${width}x${height}, so it was left out.`);
    return null;
  }
  return image;
}

function createImagePlatform(level: Level, red: number, x: number, y: number, z: number): void {
  const startsItself = (red & STARTS_ITSELF_BIT) !== 0;
  level.movingPlatforms.push({
    autoStart: Number(startsItself) * 2,
    loopStartIndex: Number(startsItself),
    clones: -1,
    fullBlock: (red & FULL_BLOCK_BIT) !== 0,
    waypoints: [{ position: { x, y, z: z + 1 }, travelTime: 0, pauseTime: 0 }],
  });
}

function readBlocks(level: Level, findImage: FindImage, notes: string[]): void {
  const { width, length, height } = level.size;
  const images = Array.from({ length: height }, (_, z) => findSizedImage(findImage, `.${z}.png`, width, length, notes));
  if (images.every((image) => image === null)) {
    throw new Error("Its block images are missing. Choose the .xml together with all of its .png files");
  }
  for (let x = 0; x < width; x++) {
    for (let y = 0; y < length; y++) {
      images.forEach((image, z) => {
        const red = image?.red[y * width + x] ?? 0;
        if (red === BLOCK_RED) {
          level.collisionLayers[z]!.set(x, y, true);
        } else if (red >= PLATFORM_RED) {
          createImagePlatform(level, red, x, y, z);
        }
      });
    }
  }
}

function readMinimap(level: Level, findImage: FindImage, notes: string[]): void {
  const { legacyMinimap } = level;
  const image = findSizedImage(findImage, ".png", legacyMinimap.width, legacyMinimap.length, notes);
  image?.red.forEach((red, index) => {
    const x = index % legacyMinimap.width;
    legacyMinimap.set(x, (index - x) / legacyMinimap.width, red === BLOCK_RED);
  });
}

export function readDecompiledLevel(element: XmlElement, findImage: FindImage): DecompiledLevel {
  const size = readSize(element);
  if (size.width > MAX_SIDE || size.length > MAX_SIDE || size.height > MAX_HEIGHT || size.width * size.length * size.height < 1) {
    throw new Error(`The size ${size.width}x${size.length}x${size.height} cannot be used`);
  }
  const level = createEmptyLevel({
    id: readNumber(element, "ID"),
    title: getAttribute(element, "Name") ?? "",
    size,
    spawnPoint: readVector(element, "SpawnPoint"),
    exitPoint: readVector(element, "ExitPoint"),
  });
  level.timeThresholds = readTimes(element);
  level.theme = readNumber(element, "Theme", 0);
  level.musicJava = readNumber(element, "MusicJava", 0);
  level.music = readNumber(element, "Music", DEFAULT_MUSIC);
  readStartCamera(level, element);
  const parts = new PartReader(level);
  element.children.forEach((child) => parts.read(modernizePart(child)));
  parts.finish();
  readBlocks(level, findImage, parts.notes);
  readMinimap(level, findImage, parts.notes);
  return { level, notes: parts.notes };
}
