/**
 * Purpose: a small level that uses every element type and optional field.
 * State: none. Each call returns a fresh level.
 * Public API: createSampleLevel.
 */
import { BitGrid } from "../src/level/bitGrid.ts";
import {
  ADVANCED_CAMERA_ZOOM,
  BlockEventType,
  ButtonMode,
  ButtonVisibility,
  DARK_CUBE_SYNC,
  KeyDirection,
  KeyEventType,
  ResizerDirection,
} from "../src/level/levelTypes.ts";
import type { Button, CameraTrigger, Level, OtherCube } from "../src/level/levelTypes.ts";

const CUSTOM_LEVEL_ID = 90001;

function createCollisionLayers(): BitGrid[] {
  const floor = new BitGrid(5, 3);
  floor.set(0, 0, true);
  floor.set(4, 2, true);
  return [floor, new BitGrid(5, 3)];
}

function createButtons(): Button[] {
  const shared = {
    visibility: ButtonVisibility.Solid,
    disableCount: 1,
    mode: ButtonMode.StayDown,
    parentIndex: -1,
    sequenceInOrder: true,
    siblingCount: 1,
  };
  return [
    { ...shared, placement: { kind: "fixed", position: { x: 1, y: 1, z: 1 } }, eventIndices: [0, 1] },
    { ...shared, parentIndex: 0, placement: { kind: "onPlatform", platformIndex: 0 }, eventIndices: [] },
  ];
}

function createCameraTriggers(): CameraTrigger[] {
  const position = { x: 2, y: 1, z: 1 };
  const advanced = { reset: false, startDelay: 1, duration: 40000, value: -30, singleUse: true, valueIsAngle: true };
  return [
    { position, zoom: 3, radiusX: 1, radiusY: 2, advanced: null },
    { position, zoom: ADVANCED_CAMERA_ZOOM, radiusX: 1, radiusY: 2, advanced },
  ];
}

function createOtherCubes(): OtherCube[] {
  const triggerPosition = { x: 0, y: 1, z: 1 };
  const cubePosition = { x: 3, y: 1, z: 1 };
  const keyEvents = [
    { timeOffset: 5, direction: KeyDirection.South, type: KeyEventType.Down },
    { timeOffset: 9, direction: KeyDirection.South, type: KeyEventType.Up },
  ];
  const darkCube = { radiusX: 2, radiusY: 3, movingPlatformSync: -1 };
  return [
    { triggerPosition, movingPlatformSync: -1, darkCube: null, cubePosition, keyEvents },
    { triggerPosition, movingPlatformSync: DARK_CUBE_SYNC, darkCube, cubePosition, keyEvents: [] },
  ];
}

export function createSampleLevel(): Level {
  const origin = { x: 0, y: 0, z: 1 };
  const side = { startDelay: -1, pulseRate: 20 };
  return {
    id: CUSTOM_LEVEL_ID,
    title: "peta percobaan é",
    timeThresholds: [10, 20, 30, 40, 65535],
    size: { width: 5, length: 3, height: 2 },
    legacyMinimap: new BitGrid(1, 2),
    collisionLayers: createCollisionLayers(),
    spawnPoint: { x: 0, y: 0, z: -4 },
    zoom: -1,
    camera: { value: 45, valueIsAngle: true },
    exitPoint: { x: 4, y: 2, z: 1 },
    movingPlatforms: [
      { autoStart: 2, loopStartIndex: 0, clones: -1, fullBlock: true, waypoints: [{ position: origin, travelTime: 7, pauseTime: 8 }] },
    ],
    bumpers: [{ enabled: true, position: origin, north: side, east: side, south: side, west: side }],
    fallingPlatforms: [{ position: origin, floatTime: 12 }],
    checkpoints: [{ position: origin, respawnZ: 5, radiusX: 1, radiusY: 1 }],
    cameraTriggers: createCameraTriggers(),
    prisms: [{ position: origin, energy: 1 }],
    blockEvents: [
      { type: BlockEventType.MovingPlatform, targetIndex: 0, payload: 0 },
      { type: BlockEventType.Bumper, targetIndex: 0, payload: 1 },
    ],
    buttons: createButtons(),
    otherCubes: createOtherCubes(),
    resizers: [{ position: origin, visible: true, direction: ResizerDirection.Grow }],
    theme: 1,
    musicJava: 2,
    music: 3,
  };
}
