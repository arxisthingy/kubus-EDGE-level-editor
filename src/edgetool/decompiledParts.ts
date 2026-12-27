/**
 * Purpose: read the moving and reacting parts of a level that EdgeTool decompiled to XML.
 * State: a PartReader collects one level's parts. Links by name are settled in finish, because a part can come later.
 * Public API: PartReader.
 */
import { ADVANCED_CAMERA_ZOOM, BlockEventType, ButtonMode, ButtonVisibility, DARK_CUBE_SYNC, KeyDirection } from "../level/levelTypes.ts";
import type { BumperSide, Button, KeyEvent, Level, MovingPlatform, OtherCube, Vector, Waypoint } from "../level/levelTypes.ts";
import { readChoice, readFlag, readNumber, readRadius, readVector } from "./attributeReader.ts";
import { findChildren, getAttribute } from "./xmlReader.ts";
import type { XmlElement } from "./xmlReader.ts";

const ORIGIN: Vector = { x: 0, y: 0, z: 0 };
const NO_TARGET = -1;
const SIDE_OFF = -1;
const DEFAULT_LENS = 22;
const DEFAULT_FLOAT_TICKS = 20;
const STARTS_ITSELF = 2;
/** What EdgeTool uses for a move that should never end during play, and for one that is over at once. */
const NEVER_ENDING_TICKS = 32000;
const INSTANT_TICKS = 1;

const VISIBILITIES = ["False", "True", "Null"];
const BUTTON_MODES = ["Toggle", "StayUp", "StayDown"];
const HELPER_MODES = ["AutoHide", "MoveAway", "Hole"];
const HelperMode = { AutoHide: 0, MoveAway: 1, Hole: 2 } as const;
const HELPER_DIRECTIONS: Record<number, Vector> = {
  [HelperMode.AutoHide]: ORIGIN,
  [HelperMode.MoveAway]: { x: 0, y: -1, z: 0 },
  [HelperMode.Hole]: { x: 0, y: 0, z: 1 },
};
const DIRECTIONS = { West: KeyDirection.West, East: KeyDirection.East, North: KeyDirection.North, South: KeyDirection.South };
const EVENT_ATTRIBUTES = ["AffectMovingPlatforms", "AffectBumpers", "TriggerAchievements", "AffectButtons"];
/** Visible-model elements. Kubus builds the model itself. */
const LOOKS_ONLY = new Set(["generatemodel", "models"]);
const EVENT_PATTERN = /^([^(]*)(?:\((.*?)\))?/;

type Names = Map<string, number>;
type Link = { kind: "platform" | "bumper" | "button"; name: string; set: (index: number) => void; owner: string };

function addVectors(first: Vector, second: Vector): Vector {
  return { x: first.x + second.x, y: first.y + second.y, z: first.z + second.z };
}

function subtractVectors(first: Vector, second: Vector): Vector {
  return { x: first.x - second.x, y: first.y - second.y, z: first.z - second.z };
}

function readWaypoint(element: XmlElement): Waypoint {
  return {
    position: readVector(element, "Position"),
    travelTime: readNumber(element, "TravelTime", 0),
    pauseTime: readNumber(element, "PauseTime", 0),
  };
}

function readBumperSide(element: XmlElement | undefined): BumperSide {
  if (!element) {
    return { startDelay: SIDE_OFF, pulseRate: SIDE_OFF };
  }
  return { startDelay: readNumber(element, "StartDelay", 0), pulseRate: readNumber(element, "PulseRate", 0) };
}

/** Key presses are elements such as WestDown. */
function readKeyEvent(element: XmlElement): KeyEvent | null {
  const match = /^(West|East|North|South)(Down|Up)$/.exec(element.name);
  if (!match) {
    return null;
  }
  return {
    timeOffset: readNumber(element, "TimeOffset", 0),
    direction: DIRECTIONS[match[1] as keyof typeof DIRECTIONS],
    type: Number(match[2] === "Up"),
  };
}

function listCellsAround({ radiusX, radiusY }: { radiusX: number; radiusY: number }): Vector[] {
  const cells: Vector[] = [];
  for (let x = -radiusX; x <= radiusX; x++) {
    for (let y = -radiusY; y <= radiusY; y++) {
      if (x !== 0 || y !== 0) {
        cells.push({ x, y, z: 0 });
      }
    }
  }
  return cells;
}

export class PartReader {
  readonly notes: string[] = [];
  private readonly level: Level;
  private readonly names: Record<Link["kind"], Names> = { platform: new Map(), bumper: new Map(), button: new Map() };
  private readonly links: Link[] = [];
  private readonly readers: Record<string, (element: XmlElement) => void> = {
    movingplatform: (element) => this.addPlatform(element, this.readPlatform(element)),
    bumper: (element) => this.readBumper(element),
    fallingplatform: (element) => this.readFalling(element),
    checkpoint: (element) => this.readCheckpoint(element),
    cameratrigger: (element) => this.readCamera(element),
    prism: (element) => this.level.prisms.push({ position: readVector(element, "Position"), energy: readNumber(element, "Energy", 1) }),
    button: (element) => this.addButton(element, element),
    buttonsequence: (element) => this.readButtonSequence(element),
    othercube: (element) => this.readOtherCube(element),
    darkcube: (element) => this.readDarkCube(element),
    resizergrow: (element) => this.readResizer(element, 1),
    resizershrink: (element) => this.readResizer(element, 0),
  };

  constructor(level: Level) {
    this.level = level;
  }

  read(element: XmlElement): void {
    const read = this.readers[element.name.toLowerCase()];
    if (read) {
      read(element);
    } else if (!LOOKS_ONLY.has(element.name.toLowerCase())) {
      this.notes.push(`${element.name} was left out, because the game does not use it.`);
    }
  }

  finish(): void {
    for (const { kind, name, set, owner } of this.links) {
      const index = this.names[kind].get(name);
      if (index === undefined) {
        this.notes.push(`${owner} names a ${kind} called "${name}" that is not in the level.`);
      }
      set(index ?? NO_TARGET);
    }
    // An action without a target would make the game look for a part that does not exist.
    const isKept = this.level.blockEvents.map((event) => event.type === BlockEventType.Achievement || event.targetIndex !== NO_TARGET);
    this.level.buttons.forEach((button) => (button.eventIndices = button.eventIndices.filter((index) => isKept[index])));
  }

  private remember(kind: Link["kind"], element: XmlElement, index: number): void {
    const name = getAttribute(element, "ID")?.trim();
    if (name) {
      this.names[kind].set(name, index);
    }
  }

  private link(kind: Link["kind"], name: string | null, owner: string, set: (index: number) => void): void {
    if (name === null) {
      set(NO_TARGET);
      return;
    }
    this.links.push({ kind, name: name.trim(), owner, set });
  }

  private addPlatform(element: XmlElement, platform: MovingPlatform): void {
    this.remember("platform", element, this.level.movingPlatforms.push(platform) - 1);
  }

  private findModel(element: XmlElement): MovingPlatform | null {
    const name = getAttribute(element, "RelatedTo");
    if (!name) {
      return null;
    }
    const model = this.level.movingPlatforms[this.names.platform.get(name) ?? NO_TARGET];
    if (!model) {
      throw new Error(`A MovingPlatform is related to "${name}", which is not above it`);
    }
    return model;
  }

  private readPlatform(element: XmlElement): MovingPlatform {
    const model = this.findModel(element);
    const offset = readVector(element, "Offset", ORIGIN);
    const copied = (model?.waypoints ?? []).map((stop) => ({ ...stop, position: addVectors(stop.position, offset) }));
    let autoStart = 0;
    if (readFlag(element, "AutoStart", model?.autoStart !== 0)) {
      autoStart = STARTS_ITSELF;
    }
    return {
      autoStart,
      loopStartIndex: readNumber(element, "LoopStartIndex", model?.loopStartIndex ?? 1),
      clones: readNumber(element, "Clones", model?.clones ?? -1),
      fullBlock: readFlag(element, "FullBlock", model?.fullBlock ?? true),
      waypoints: [...copied, ...findChildren(element, "Waypoint").map(readWaypoint)],
    };
  }

  private readBumper(element: XmlElement): void {
    const readSide = (name: string) => readBumperSide(findChildren(element, name)[0]);
    const count = this.level.bumpers.push({
      enabled: readFlag(element, "Enabled", true),
      position: readVector(element, "Position"),
      north: readSide("North"),
      east: readSide("East"),
      south: readSide("South"),
      west: readSide("West"),
    });
    this.remember("bumper", element, count - 1);
  }

  private readFalling(element: XmlElement): void {
    this.level.fallingPlatforms.push({ position: readVector(element, "Position"), floatTime: readNumber(element, "FloatTime", DEFAULT_FLOAT_TICKS) });
  }

  private readCheckpoint(element: XmlElement): void {
    this.level.checkpoints.push({ position: readVector(element, "Position"), respawnZ: readNumber(element, "RespawnZ", 0), ...readRadius(element) });
  }

  private readCamera(element: XmlElement): void {
    const zone = { position: readVector(element, "Position"), ...readRadius(element) };
    const zoom = readNumber(element, "Zoom", ADVANCED_CAMERA_ZOOM);
    if (zoom >= 0) {
      this.level.cameraTriggers.push({ ...zone, zoom, advanced: null });
      return;
    }
    const valueIsAngle = getAttribute(element, "Angle") !== null;
    const reset = !valueIsAngle && getAttribute(element, "FieldOfView") === null;
    let value = readNumber(element, "FieldOfView", DEFAULT_LENS);
    if (valueIsAngle) {
      value = readNumber(element, "Angle");
    } else if (reset) {
      value = 0;
    }
    const advanced = {
      reset,
      startDelay: readNumber(element, "StartDelay", 0),
      duration: readNumber(element, "Duration", 0),
      value,
      singleUse: readFlag(element, "SingleUse", false),
      valueIsAngle,
    };
    this.level.cameraTriggers.push({ ...zone, zoom: ADVANCED_CAMERA_ZOOM, advanced });
  }

  private readResizer(element: XmlElement, direction: number): void {
    const position = readVector(element, "Position");
    const visible = readFlag(element, "Visible", true);
    const around = listCellsAround(readRadius(element)).map((offset) => addVectors(position, offset));
    for (const cell of [...around, position]) {
      this.level.resizers.push({ position: cell, visible, direction });
    }
  }

  private createButton(): Button {
    return {
      visibility: ButtonVisibility.Solid,
      disableCount: 0,
      mode: ButtonMode.StayDown,
      parentIndex: NO_TARGET,
      sequenceInOrder: false,
      siblingCount: 0,
      placement: { kind: "fixed", position: { ...ORIGIN } },
      eventIndices: [],
    };
  }

  /** A sequence keeps its actions on itself instead of on its first button. */
  private addButton(element: XmlElement, actions: XmlElement | null, defaultPosition = ORIGIN): Button {
    const button = this.createButton();
    button.visibility = readChoice(element, "Visible", VISIBILITIES, ButtonVisibility.Solid);
    button.disableCount = readNumber(element, "DisableCount", 0);
    button.mode = readChoice(element, "Mode", BUTTON_MODES, ButtonMode.StayDown);
    const platformName = getAttribute(element, "MovingPlatformID");
    if (platformName === null) {
      button.placement = { kind: "fixed", position: readVector(element, "Position", defaultPosition) };
    } else {
      const placement = { kind: "onPlatform" as const, platformIndex: NO_TARGET };
      button.placement = placement;
      this.link("platform", platformName, "A button", (index) => {
        if (index === NO_TARGET) {
          throw new Error(`A button rides on "${platformName}", which is not in the level`);
        }
        placement.platformIndex = index;
      });
    }
    if (actions) {
      button.eventIndices = this.readActions(actions);
    }
    this.remember("button", element, this.level.buttons.push(button) - 1);
    return button;
  }

  private readActions(element: XmlElement): number[] {
    return EVENT_ATTRIBUTES.flatMap((attribute, type) => {
      const items = (getAttribute(element, attribute) ?? "").split(",").filter((item) => item.trim() !== "");
      return items.map((item) => this.addAction(type, item));
    });
  }

  private addAction(type: number, text: string): number {
    const [, name = "", payloadText = "0"] = EVENT_PATTERN.exec(text.trim())!;
    const payload = Number(payloadText);
    if (!Number.isInteger(payload)) {
      throw new Error(`A button action cannot be read: "${text}"`);
    }
    const event = { type, targetIndex: NO_TARGET, payload };
    const kinds = { [BlockEventType.MovingPlatform]: "platform", [BlockEventType.Bumper]: "bumper", [BlockEventType.Button]: "button" } as const;
    const kind = (kinds as Partial<Record<number, Link["kind"]>>)[type];
    if (kind) {
      this.link(kind, name, "A button", (index) => (event.targetIndex = index));
    } else {
      event.targetIndex = Number(name);
    }
    return this.level.blockEvents.push(event) - 1;
  }

  private readButtonSequence(element: XmlElement): void {
    const [first, ...others] = element.children;
    if (!first) {
      return;
    }
    const mainIndex = this.level.buttons.length;
    const sequenceInOrder = readFlag(element, "SequenceInOrder", false);
    Object.assign(this.addButton(first, element), { mode: ButtonMode.StayDown, sequenceInOrder, siblingCount: others.length });
    for (const other of others) {
      Object.assign(this.addButton(other, null), { mode: ButtonMode.StayDown, sequenceInOrder, parentIndex: mainIndex });
    }
  }

  private readRecordedCube(element: XmlElement): Omit<OtherCube, "movingPlatformSync" | "darkCube"> {
    return {
      triggerPosition: readVector(element, "PositionTrigger"),
      cubePosition: readVector(element, "PositionCube"),
      keyEvents: element.children.flatMap((child) => readKeyEvent(child) ?? []),
    };
  }

  private readDarkCube(element: XmlElement): void {
    const darkCube = { ...readRadius(element), movingPlatformSync: NO_TARGET };
    this.level.otherCubes.push({ ...this.readRecordedCube(element), movingPlatformSync: DARK_CUBE_SYNC, darkCube });
    this.link("platform", getAttribute(element, "MovingBlockSync"), "A shadow cube", (index) => (darkCube.movingPlatformSync = index));
  }

  private readOtherCube(element: XmlElement): void {
    const recorded = this.readRecordedCube(element);
    const mode = readChoice(element, "Mode", HELPER_MODES, HelperMode.AutoHide);
    const direction = readVector(element, "MoveDirection", HELPER_DIRECTIONS[mode]);
    if (mode === HelperMode.Hole) {
      recorded.triggerPosition = subtractVectors(recorded.triggerPosition, direction);
    }
    const around = listCellsAround(readRadius(element)).map((offset) => addVectors(recorded.triggerPosition, offset));
    for (const triggerPosition of [...around, recorded.triggerPosition]) {
      const cube: OtherCube = { ...recorded, triggerPosition, movingPlatformSync: NO_TARGET, darkCube: null };
      this.level.otherCubes.push(cube);
      this.link("platform", getAttribute(element, "MovingBlockSync"), "A cube", (index) => (cube.movingPlatformSync = index));
      this.addHelper(element, mode, triggerPosition, direction);
    }
  }

  /** EdgeTool can hide the block that shows where such a cube starts, with a button and a platform of its own. */
  private addHelper(element: XmlElement, mode: number, position: Vector, direction: Vector): void {
    if (mode === HelperMode.AutoHide) {
      return;
    }
    const [buttonElement] = findChildren(element, "Button");
    const [platformElement] = findChildren(element, "MovingPlatform");
    const empty: XmlElement = { name: "MovingPlatform", attributes: new Map(), children: [] };
    const source = buttonElement ?? { ...empty, name: "Button" };
    const button = this.addButton(source, source, position);
    button.visibility = readChoice(source, "Visible", VISIBILITIES, ButtonVisibility.Invisible);
    const action = { type: BlockEventType.MovingPlatform, targetIndex: this.level.movingPlatforms.length, payload: 0 };
    button.eventIndices.push(this.level.blockEvents.push(action) - 1);
    const platform = this.readPlatform(platformElement ?? empty);
    platform.autoStart = Number(readFlag(platformElement ?? empty, "AutoStart", false)) * STARTS_ITSELF;
    platform.loopStartIndex = readNumber(platformElement ?? empty, "LoopStartIndex", 0);
    if (platform.waypoints.length === 0) {
      let travelTime = NEVER_ENDING_TICKS;
      if (mode === HelperMode.Hole) {
        travelTime = INSTANT_TICKS;
      }
      platform.waypoints.push({ position: { ...position }, travelTime: 0, pauseTime: 0 }, { position: addVectors(position, direction), travelTime, pauseTime: 0 });
    }
    this.addPlatform(platformElement ?? empty, platform);
  }
}
