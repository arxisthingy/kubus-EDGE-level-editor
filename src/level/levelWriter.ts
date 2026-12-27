/**
 * Purpose: turn a Level into the bytes of a level .bin file.
 * State: none.
 * Public API: writeLevel.
 */
import { BinaryWriter } from "../binary/binaryWriter.ts";
import type { BitGrid } from "./bitGrid.ts";
import { deriveSizeFields } from "./derivedFields.ts";
import { ADVANCED_CAMERA_ZOOM, DARK_CUBE_SYNC, TIME_THRESHOLD_COUNT } from "./levelTypes.ts";
import type {
  BlockEvent,
  Bumper,
  BumperSide,
  Button,
  CameraTrigger,
  Checkpoint,
  FallingPlatform,
  KeyEvent,
  Level,
  MovingPlatform,
  OtherCube,
  Prism,
  Resizer,
  Vector,
  Waypoint,
} from "./levelTypes.ts";

const DEPRECATED_LIST_COUNT = 0;

function requireLevel(condition: boolean, message: string): void {
  if (!condition) {
    throw new RangeError(message);
  }
}

function writeTitle(writer: BinaryWriter, title: string): void {
  const titleBytes = new TextEncoder().encode(title);
  writer.writeInt32(titleBytes.length);
  writer.writeBytes(titleBytes);
}

function writeTimeThresholds(writer: BinaryWriter, timeThresholds: number[]): void {
  requireLevel(timeThresholds.length === TIME_THRESHOLD_COUNT, `A level needs ${TIME_THRESHOLD_COUNT} time thresholds`);
  for (const threshold of timeThresholds) {
    writer.writeUint16(threshold);
  }
}

function writeBitGrid(writer: BinaryWriter, grid: BitGrid, width: number, length: number, name: string): void {
  requireLevel(grid.width === width && grid.length === length, `${name} must be ${width}x${length}`);
  writer.writeBytes(grid.bytes);
}

function writeSizeAndGrids(writer: BinaryWriter, level: Level): void {
  const { size, collisionLayers } = level;
  const derived = deriveSizeFields(size);
  writer.writeUint8(size.height);
  writer.writeUint16(size.width);
  writer.writeUint16(size.length);
  writer.writeUint16(derived.diagonal);
  writer.writeUint16(derived.diagonalWithHeight);
  writer.writeUint16(derived.minimapWidth);
  writer.writeUint16(derived.minimapLength);
  writer.writeUint8(derived.minimapCellSize);
  writer.writeUint16(derived.lastRow);
  writer.writeUint16(derived.reserved);
  writeBitGrid(writer, level.legacyMinimap, derived.minimapWidth, derived.minimapLength, "The minimap");
  requireLevel(collisionLayers.length === size.height, `A level ${size.height} high needs ${size.height} collision layers`);
  for (const layer of collisionLayers) {
    writeBitGrid(writer, layer, size.width, size.length, "Each collision layer");
  }
}

function writeVector(writer: BinaryWriter, vector: Vector): void {
  writer.writeInt16(vector.x);
  writer.writeInt16(vector.y);
  writer.writeInt16(vector.z);
}

function writeZoom(writer: BinaryWriter, level: Level): void {
  requireLevel(level.zoom < 0 === (level.camera !== null), "Level camera values go with a negative zoom, and only with one");
  writer.writeInt16(level.zoom);
  if (level.camera) {
    writer.writeInt16(level.camera.value);
    writer.writeBoolean(level.camera.valueIsAngle);
  }
}

function writeWaypoint(writer: BinaryWriter, waypoint: Waypoint): void {
  writeVector(writer, waypoint.position);
  writer.writeUint16(waypoint.travelTime);
  writer.writeUint16(waypoint.pauseTime);
}

function writeMovingPlatform(writer: BinaryWriter, platform: MovingPlatform): void {
  writer.writeUint8(platform.autoStart);
  writer.writeUint8(platform.loopStartIndex);
  writer.writeInt16(platform.clones);
  writer.writeBoolean(platform.fullBlock);
  writer.writeUint8(platform.waypoints.length);
  for (const waypoint of platform.waypoints) {
    writeWaypoint(writer, waypoint);
  }
}

function writeBumperSide(writer: BinaryWriter, side: BumperSide): void {
  writer.writeInt16(side.startDelay);
  writer.writeInt16(side.pulseRate);
}

function writeBumper(writer: BinaryWriter, bumper: Bumper): void {
  writer.writeBoolean(bumper.enabled);
  writeVector(writer, bumper.position);
  writeBumperSide(writer, bumper.north);
  writeBumperSide(writer, bumper.east);
  writeBumperSide(writer, bumper.south);
  writeBumperSide(writer, bumper.west);
}

function writeFallingPlatform(writer: BinaryWriter, platform: FallingPlatform): void {
  writeVector(writer, platform.position);
  writer.writeUint16(platform.floatTime);
}

function writeCheckpoint(writer: BinaryWriter, checkpoint: Checkpoint): void {
  writeVector(writer, checkpoint.position);
  writer.writeInt16(checkpoint.respawnZ);
  writer.writeUint8(checkpoint.radiusX);
  writer.writeUint8(checkpoint.radiusY);
}

function writeCameraTrigger(writer: BinaryWriter, trigger: CameraTrigger): void {
  const { advanced } = trigger;
  const usesAdvanced = trigger.zoom === ADVANCED_CAMERA_ZOOM;
  requireLevel(usesAdvanced === (advanced !== null), `Advanced camera values go with zoom ${ADVANCED_CAMERA_ZOOM}, and only with it`);
  writeVector(writer, trigger.position);
  writer.writeInt16(trigger.zoom);
  writer.writeUint8(trigger.radiusX);
  writer.writeUint8(trigger.radiusY);
  if (!advanced) {
    return;
  }
  writer.writeBoolean(advanced.reset);
  writer.writeUint16(advanced.startDelay);
  writer.writeUint16(advanced.duration);
  writer.writeInt16(advanced.value);
  writer.writeBoolean(advanced.singleUse);
  writer.writeBoolean(advanced.valueIsAngle);
}

function writePrism(writer: BinaryWriter, prism: Prism): void {
  writeVector(writer, prism.position);
  writer.writeUint8(prism.energy);
}

function writeBlockEvent(writer: BinaryWriter, event: BlockEvent): void {
  writer.writeUint8(event.type);
  writer.writeUint16(event.targetIndex);
  writer.writeUint16(event.payload);
}

function writeButton(writer: BinaryWriter, button: Button): void {
  const { placement } = button;
  writer.writeUint8(button.visibility);
  writer.writeUint8(button.disableCount);
  writer.writeUint8(button.mode);
  writer.writeInt16(button.parentIndex);
  writer.writeBoolean(button.sequenceInOrder);
  writer.writeUint8(button.siblingCount);
  writer.writeBoolean(placement.kind === "onPlatform");
  if (placement.kind === "onPlatform") {
    writer.writeInt16(placement.platformIndex);
  } else {
    writeVector(writer, placement.position);
  }
  writer.writeCountedList(button.eventIndices, (target, eventIndex) => target.writeUint16(eventIndex));
}

function writeKeyEvent(writer: BinaryWriter, event: KeyEvent): void {
  writer.writeUint16(event.timeOffset);
  writer.writeUint8(event.direction);
  writer.writeUint8(event.type);
}

function writeOtherCube(writer: BinaryWriter, cube: OtherCube): void {
  const { darkCube } = cube;
  const isDark = cube.movingPlatformSync === DARK_CUBE_SYNC;
  requireLevel(isDark === (darkCube !== null), `Dark cube values go with sync ${DARK_CUBE_SYNC}, and only with it`);
  writeVector(writer, cube.triggerPosition);
  writer.writeInt16(cube.movingPlatformSync);
  if (darkCube) {
    writer.writeUint8(darkCube.radiusX);
    writer.writeUint8(darkCube.radiusY);
    writer.writeInt16(darkCube.movingPlatformSync);
  }
  writer.writeUint16(cube.keyEvents.length);
  writeVector(writer, cube.cubePosition);
  for (const event of cube.keyEvents) {
    writeKeyEvent(writer, event);
  }
}

function writeResizer(writer: BinaryWriter, resizer: Resizer): void {
  writeVector(writer, resizer.position);
  writer.writeBoolean(resizer.visible);
  writer.writeUint8(resizer.direction);
}

export function writeLevel(level: Level): Uint8Array {
  const writer = new BinaryWriter();
  writer.writeInt32(level.id);
  writeTitle(writer, level.title);
  writeTimeThresholds(writer, level.timeThresholds);
  writer.writeUint16(level.prisms.length);
  writeSizeAndGrids(writer, level);
  writeVector(writer, level.spawnPoint);
  writeZoom(writer, level);
  writeVector(writer, level.exitPoint);

  writer.writeCountedList(level.movingPlatforms, writeMovingPlatform);
  writer.writeCountedList(level.bumpers, writeBumper);
  writer.writeCountedList(level.fallingPlatforms, writeFallingPlatform);
  writer.writeCountedList(level.checkpoints, writeCheckpoint);
  writer.writeCountedList(level.cameraTriggers, writeCameraTrigger);
  writer.writeCountedList(level.prisms, writePrism);
  writer.writeUint16(DEPRECATED_LIST_COUNT);
  writer.writeCountedList(level.blockEvents, writeBlockEvent);
  writer.writeCountedList(level.buttons, writeButton);
  writer.writeCountedList(level.otherCubes, writeOtherCube);
  writer.writeCountedList(level.resizers, writeResizer);
  writer.writeUint16(DEPRECATED_LIST_COUNT);
  writer.writeUint8(level.theme);
  writer.writeUint8(level.musicJava);
  writer.writeUint8(level.music);
  return writer.toBytes();
}
