/**
 * Purpose: the shape of an EDGE level in memory.
 * State: none.
 * Public API: Level, its element types, and the named values they use.
 */
import type { BitGrid } from "./bitGrid.ts";

export const TIME_THRESHOLD_COUNT = 5;
export const ADVANCED_CAMERA_ZOOM = -1;
export const DARK_CUBE_SYNC = -2;

export const BlockEventType = { MovingPlatform: 0, Bumper: 1, Achievement: 2, Button: 3 } as const;
export const ButtonVisibility = { Invisible: 0, Solid: 1, Ghosted: 2 } as const;
export const ButtonMode = { RevertOnRelease: 0, StayUp: 1, StayDown: 2 } as const;
export const KeyDirection = { West: 0, East: 1, North: 2, South: 3 } as const;
export const KeyEventType = { Down: 0, Up: 1 } as const;
export const ResizerDirection = { Shrink: 0, Grow: 1 } as const;

export type Vector = { x: number; y: number; z: number };
export type LevelSize = { width: number; length: number; height: number };

export type CameraValue = {
  value: number;
  /** When false, value is a field of view. */
  valueIsAngle: boolean;
};

export type Waypoint = { position: Vector; travelTime: number; pauseTime: number };

export type MovingPlatform = {
  /** Zero is inactive. The game files use 2 for active. */
  autoStart: number;
  loopStartIndex: number;
  /** Deprecated by the game. Kept so existing files survive a save. */
  clones: number;
  fullBlock: boolean;
  waypoints: Waypoint[];
};

export type BumperSide = { startDelay: number; pulseRate: number };

export type Bumper = {
  enabled: boolean;
  position: Vector;
  /** North is -Y. */
  north: BumperSide;
  east: BumperSide;
  south: BumperSide;
  west: BumperSide;
};

export type FallingPlatform = { position: Vector; floatTime: number };

export type Checkpoint = { position: Vector; respawnZ: number; radiusX: number; radiusY: number };

export type AdvancedCamera = CameraValue & {
  reset: boolean;
  startDelay: number;
  duration: number;
  singleUse: boolean;
};

export type CameraTrigger = {
  position: Vector;
  zoom: number;
  radiusX: number;
  radiusY: number;
  /** Present exactly when zoom is ADVANCED_CAMERA_ZOOM. */
  advanced: AdvancedCamera | null;
};

export type Prism = {
  position: Vector;
  /** Deprecated by the game. Kept so existing files survive a save. */
  energy: number;
};

export type BlockEvent = { type: number; targetIndex: number; payload: number };

export type ButtonPlacement =
  | { kind: "fixed"; position: Vector }
  | { kind: "onPlatform"; platformIndex: number };

export type Button = {
  visibility: number;
  /** Presses before events can no longer re-enable it. Zero means unlimited. */
  disableCount: number;
  mode: number;
  /** Index of the parent in a button sequence, or -1. */
  parentIndex: number;
  sequenceInOrder: boolean;
  siblingCount: number;
  placement: ButtonPlacement;
  eventIndices: number[];
};

export type KeyEvent = { timeOffset: number; direction: number; type: number };

export type DarkCube = { radiusX: number; radiusY: number; movingPlatformSync: number };

export type OtherCube = {
  triggerPosition: Vector;
  /** Looped platform to sync to, -1 for none, or DARK_CUBE_SYNC. */
  movingPlatformSync: number;
  /** Present exactly when movingPlatformSync is DARK_CUBE_SYNC. */
  darkCube: DarkCube | null;
  cubePosition: Vector;
  keyEvents: KeyEvent[];
};

export type Resizer = { position: Vector; visible: boolean; direction: number };

export type Level = {
  id: number;
  title: string;
  /** Best rank first: S+, S, A, B, C. */
  timeThresholds: number[];
  size: LevelSize;
  legacyMinimap: BitGrid;
  /** One grid per height layer, bottom first. */
  collisionLayers: BitGrid[];
  spawnPoint: Vector;
  zoom: number;
  /** Present exactly when zoom is negative. */
  camera: CameraValue | null;
  exitPoint: Vector;
  movingPlatforms: MovingPlatform[];
  bumpers: Bumper[];
  fallingPlatforms: FallingPlatform[];
  checkpoints: Checkpoint[];
  cameraTriggers: CameraTrigger[];
  prisms: Prism[];
  blockEvents: BlockEvent[];
  buttons: Button[];
  otherCubes: OtherCube[];
  resizers: Resizer[];
  theme: number;
  musicJava: number;
  music: number;
};
