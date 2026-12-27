/**
 * Purpose: turn the bytes of a level .bin file into a Level.
 * State: none.
 * Public API: readLevel.
 */
import { BinaryReader, FormatError } from "../binary/binaryReader.ts";
import { BitGrid } from "./bitGrid.ts";
import { deriveSizeFields } from "./derivedFields.ts";
import { ADVANCED_CAMERA_ZOOM, DARK_CUBE_SYNC, TIME_THRESHOLD_COUNT } from "./levelTypes.ts";
import type {
  AdvancedCamera,
  BlockEvent,
  Bumper,
  BumperSide,
  Button,
  ButtonPlacement,
  CameraTrigger,
  CameraValue,
  Checkpoint,
  DarkCube,
  FallingPlatform,
  KeyEvent,
  Level,
  LevelSize,
  MovingPlatform,
  OtherCube,
  Prism,
  Resizer,
  Vector,
  Waypoint,
} from "./levelTypes.ts";

function expectValue(field: string, actual: number, expected: number): void {
  if (actual !== expected) {
    throw new FormatError(`${field} is ${actual}, expected ${expected}`);
  }
}

function readTitle(reader: BinaryReader): string {
  const titleBytes = reader.readBytes(reader.readInt32());
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(titleBytes);
  } catch (cause) {
    throw new FormatError("The level title is not valid UTF-8", { cause });
  }
}

function readSize(reader: BinaryReader): LevelSize {
  const height = reader.readUint8();
  const width = reader.readUint16();
  const length = reader.readUint16();
  return { width, length, height };
}

function readLegacyMinimap(reader: BinaryReader, size: LevelSize): BitGrid {
  const expected = deriveSizeFields(size);
  expectValue("Diagonal", reader.readUint16(), expected.diagonal);
  expectValue("Diagonal with height", reader.readUint16(), expected.diagonalWithHeight);
  expectValue("Minimap width", reader.readUint16(), expected.minimapWidth);
  expectValue("Minimap length", reader.readUint16(), expected.minimapLength);
  expectValue("Minimap cell size", reader.readUint8(), expected.minimapCellSize);
  expectValue("Last row", reader.readUint16(), expected.lastRow);
  expectValue("Reserved field", reader.readUint16(), expected.reserved);
  return readBitGrid(reader, expected.minimapWidth, expected.minimapLength);
}

function readBitGrid(reader: BinaryReader, width: number, length: number): BitGrid {
  return new BitGrid(width, length, reader.readBytes(BitGrid.byteCount(width, length)));
}

function readVector(reader: BinaryReader): Vector {
  return { x: reader.readInt16(), y: reader.readInt16(), z: reader.readInt16() };
}

function readCameraValue(reader: BinaryReader): CameraValue {
  return { value: reader.readInt16(), valueIsAngle: reader.readBoolean() };
}

function readWaypoint(reader: BinaryReader): Waypoint {
  return { position: readVector(reader), travelTime: reader.readUint16(), pauseTime: reader.readUint16() };
}

function readMovingPlatform(reader: BinaryReader): MovingPlatform {
  return {
    autoStart: reader.readUint8(),
    loopStartIndex: reader.readUint8(),
    clones: reader.readInt16(),
    fullBlock: reader.readBoolean(),
    waypoints: reader.readList(reader.readUint8(), readWaypoint),
  };
}

function readBumperSide(reader: BinaryReader): BumperSide {
  return { startDelay: reader.readInt16(), pulseRate: reader.readInt16() };
}

function readBumper(reader: BinaryReader): Bumper {
  return {
    enabled: reader.readBoolean(),
    position: readVector(reader),
    north: readBumperSide(reader),
    east: readBumperSide(reader),
    south: readBumperSide(reader),
    west: readBumperSide(reader),
  };
}

function readFallingPlatform(reader: BinaryReader): FallingPlatform {
  return { position: readVector(reader), floatTime: reader.readUint16() };
}

function readCheckpoint(reader: BinaryReader): Checkpoint {
  return {
    position: readVector(reader),
    respawnZ: reader.readInt16(),
    radiusX: reader.readUint8(),
    radiusY: reader.readUint8(),
  };
}

function readAdvancedCamera(reader: BinaryReader): AdvancedCamera {
  const reset = reader.readBoolean();
  const startDelay = reader.readUint16();
  const duration = reader.readUint16();
  const value = reader.readInt16();
  const singleUse = reader.readBoolean();
  const valueIsAngle = reader.readBoolean();
  return { reset, startDelay, duration, value, singleUse, valueIsAngle };
}

function readCameraTrigger(reader: BinaryReader): CameraTrigger {
  const position = readVector(reader);
  const zoom = reader.readInt16();
  const radiusX = reader.readUint8();
  const radiusY = reader.readUint8();
  let advanced: AdvancedCamera | null = null;
  if (zoom === ADVANCED_CAMERA_ZOOM) {
    advanced = readAdvancedCamera(reader);
  }
  return { position, zoom, radiusX, radiusY, advanced };
}

function readPrism(reader: BinaryReader): Prism {
  return { position: readVector(reader), energy: reader.readUint8() };
}

function readBlockEvent(reader: BinaryReader): BlockEvent {
  return { type: reader.readUint8(), targetIndex: reader.readUint16(), payload: reader.readUint16() };
}

function readButtonPlacement(reader: BinaryReader): ButtonPlacement {
  const isOnPlatform = reader.readBoolean();
  if (isOnPlatform) {
    return { kind: "onPlatform", platformIndex: reader.readInt16() };
  }
  return { kind: "fixed", position: readVector(reader) };
}

function readButton(reader: BinaryReader): Button {
  return {
    visibility: reader.readUint8(),
    disableCount: reader.readUint8(),
    mode: reader.readUint8(),
    parentIndex: reader.readInt16(),
    sequenceInOrder: reader.readBoolean(),
    siblingCount: reader.readUint8(),
    placement: readButtonPlacement(reader),
    eventIndices: reader.readList(reader.readUint16(), (source) => source.readUint16()),
  };
}

function readKeyEvent(reader: BinaryReader): KeyEvent {
  return { timeOffset: reader.readUint16(), direction: reader.readUint8(), type: reader.readUint8() };
}

function readDarkCube(reader: BinaryReader): DarkCube {
  return { radiusX: reader.readUint8(), radiusY: reader.readUint8(), movingPlatformSync: reader.readInt16() };
}

function readOtherCube(reader: BinaryReader): OtherCube {
  const triggerPosition = readVector(reader);
  const movingPlatformSync = reader.readInt16();
  let darkCube: DarkCube | null = null;
  if (movingPlatformSync === DARK_CUBE_SYNC) {
    darkCube = readDarkCube(reader);
  }
  const keyEventCount = reader.readUint16();
  const cubePosition = readVector(reader);
  const keyEvents = reader.readList(keyEventCount, readKeyEvent);
  return { triggerPosition, movingPlatformSync, darkCube, cubePosition, keyEvents };
}

function readResizer(reader: BinaryReader): Resizer {
  return { position: readVector(reader), visible: reader.readBoolean(), direction: reader.readUint8() };
}

type LevelStart = Pick<
  Level,
  "id" | "title" | "timeThresholds" | "size" | "legacyMinimap" | "collisionLayers" | "spawnPoint" | "zoom" | "camera" | "exitPoint"
>;

function readLevelStart(reader: BinaryReader): { start: LevelStart; declaredPrismCount: number } {
  const id = reader.readInt32();
  const title = readTitle(reader);
  const timeThresholds = reader.readList(TIME_THRESHOLD_COUNT, (source) => source.readUint16());
  const declaredPrismCount = reader.readUint16();
  const size = readSize(reader);
  const legacyMinimap = readLegacyMinimap(reader, size);
  const collisionLayers = reader.readList(size.height, (source) => readBitGrid(source, size.width, size.length));
  const spawnPoint = readVector(reader);
  const zoom = reader.readInt16();
  let camera: CameraValue | null = null;
  if (zoom < 0) {
    camera = readCameraValue(reader);
  }
  const exitPoint = readVector(reader);
  const start = { id, title, timeThresholds, size, legacyMinimap, collisionLayers, spawnPoint, zoom, camera, exitPoint };
  return { start, declaredPrismCount };
}

export function readLevel(bytes: Uint8Array): Level {
  const reader = new BinaryReader(bytes);
  const { start, declaredPrismCount } = readLevelStart(reader);

  const movingPlatforms = reader.readList(reader.readUint16(), readMovingPlatform);
  const bumpers = reader.readList(reader.readUint16(), readBumper);
  const fallingPlatforms = reader.readList(reader.readUint16(), readFallingPlatform);
  const checkpoints = reader.readList(reader.readUint16(), readCheckpoint);
  const cameraTriggers = reader.readList(reader.readUint16(), readCameraTrigger);
  const prisms = reader.readList(reader.readUint16(), readPrism);
  expectValue("Prism count in the header", declaredPrismCount, prisms.length);
  expectValue("Fan count", reader.readUint16(), 0);
  const blockEvents = reader.readList(reader.readUint16(), readBlockEvent);
  const buttons = reader.readList(reader.readUint16(), readButton);
  const otherCubes = reader.readList(reader.readUint16(), readOtherCube);
  const resizers = reader.readList(reader.readUint16(), readResizer);
  expectValue("Mini block count", reader.readUint16(), 0);
  const theme = reader.readUint8();
  const musicJava = reader.readUint8();
  const music = reader.readUint8();
  expectValue("Bytes after the end of the level", reader.remaining, 0);

  return {
    ...start,
    movingPlatforms,
    bumpers,
    fallingPlatforms,
    checkpoints,
    cameraTriggers,
    prisms,
    blockEvents,
    buttons,
    otherCubes,
    resizers,
    theme,
    musicJava,
    music,
  };
}
