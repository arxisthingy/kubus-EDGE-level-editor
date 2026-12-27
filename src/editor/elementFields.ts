/**
 * Purpose: describe the settings of an element for the page.
 * State: none. Applying a field changes the level it is given.
 * Public API: describeElement.
 */
import { ButtonMode, ButtonVisibility, ResizerDirection } from "../level/levelTypes.ts";
import type { BlockEvent, Bumper, BumperSide, Level, Waypoint } from "../level/levelTypes.ts";
import {
  BumperPayload,
  ButtonPayload,
  findButtonLinks,
  getActionTarget,
  getButtonActions,
  PlatformPayload,
  removeButtonAction,
  setActionPayload,
} from "./buttonActions.ts";
import type { LinkKind, LinkTarget } from "./buttonActions.ts";
import { getPartners, leaveGroup, setGroupOrder } from "./buttonGroups.ts";
import { describeCamera } from "./cameraFields.ts";
import {
  BUMPER_SIDE_OFF,
  DEFAULT_PULSE_TICKS,
  getElementName,
  PLATFORM_STARTS_ITSELF,
} from "./elements.ts";
import type { ElementRef } from "./elements.ts";
import { createChoice, createGroup, createNumber, createPositionRow, createSharedTicks, createStepGroup, createStopGroup, createTargetGroup, createTicks, describePosition, describeReach, MAX_COORDINATE, MIN_COORDINATE, NO, YES } from "./fieldBuilders.ts";
import type { ElementDetails, Field, FieldButton, FieldGroup, Option, ViewAction } from "./fieldBuilders.ts";
import { formatSeconds } from "./gameTiming.ts";
import { getLead, listMembers } from "./platformGroup.ts";
import { getPace, setDelay, setPace } from "./platformGrowth.ts";
import { countStops, doesRepeat, getSharedWait, MAX_STOPS, moveStop, removeStop, repeatsFirstWait, returnsToStart, setAllWaits, setRepeats, setRepeatsFirstWait } from "./platformPath.ts";
import { getShapeSize, MAX_PIECES, setShapeSize } from "./platformShape.ts";
import { findTrail, getPartName, listParts, setLeavesTrail } from "./platformTrail.ts";
import type { PlatformTrail } from "./platformTrail.ts";
import { describeShadow } from "./shadowFields.ts";

type Details = Omit<ElementDetails, "name">;

function summarizeStop({ travelTime, pauseTime }: Waypoint, index: number): string {
  const wait = `waits ${formatSeconds(pauseTime)}`;
  if (index === 0) {
    return wait;
  }
  return `takes ${formatSeconds(travelTime)}, ${wait}`;
}

function describeStarters(level: Level, target: LinkTarget): FieldGroup[] {
  return findButtonLinks(level, target).map(({ buttonIndex, actionIndex }) => {
    const button: ElementRef = { kind: "button", index: buttonIndex };
    const remove = { label: "Remove link", apply: (draft: Level) => removeButtonAction(draft, buttonIndex, actionIndex) };
    const effect = describeEffect(level, getButtonActions(level, buttonIndex)[actionIndex]!, target, buttonIndex, actionIndex);
    return createTargetGroup(getElementName(button), button, [[effect]], remove);
  });
}

function describeMissingButton(isWaiting: boolean, starters: readonly FieldGroup[]): string | null {
  if (isWaiting && starters.length === 0) {
    return "It waits for a button. Choose one, or it never starts.";
  }
  return null;
}

function describeStops(level: Level, platformIndex: number): FieldGroup[] {
  const platform = level.movingPlatforms[platformIndex]!;
  const stopCount = countStops(platform);
  const canRemove = platform.waypoints.length > 1;
  return platform.waypoints.map((stop, index) => {
    const getStop = (draft: Level) => draft.movingPlatforms[platformIndex]!.waypoints[index]!;
    const travel = createTicks("Travel", stop.travelTime, (draft, value) => (getStop(draft).travelTime = value));
    const wait = createTicks("Wait", stop.pauseTime, (draft, value) => (getStop(draft).pauseTime = value));
    if (index === stopCount) {
      return createStepGroup("Back to stop 1", summarizeStop(stop, index), [[travel, wait]], null);
    }
    const position = createPositionRow(stop.position, (draft, cell) => moveStop(draft.movingPlatforms[platformIndex]!, index, cell));
    let times = [travel, wait];
    if (index === 0) {
      times = [wait];
    }
    let remove: FieldButton | null = null;
    if (canRemove) {
      remove = { label: `Remove stop ${index + 1}`, apply: (draft) => removeStop(draft.movingPlatforms[platformIndex]!, index) };
    }
    return createStopGroup(index, summarizeStop(stop, index), [position, times], remove);
  });
}

function describeSize(level: Level, index: number): Field[] {
  const size = getShapeSize(level, index);
  const count = size.x * size.y * size.z;
  const createSide = (label: string, axis: "x" | "y" | "z") => {
    const longest = Math.floor(MAX_PIECES / (count / size[axis]));
    return createNumber(label, size[axis], 1, longest, (draft, value) => setShapeSize(draft, index, { ...size, [axis]: value }));
  };
  return [createSide("Width", "x"), createSide("Length", "y"), createSide("Height", "z")];
}

function describeEnding(level: Level, index: number): Field[][] {
  const platform = level.movingPlatforms[index]!;
  const leavesTrail = findTrail(level, index) !== null;
  const wait = createSharedTicks("Wait at every stop", getSharedWait(platform), (draft, value) => setAllWaits(draft.movingPlatforms[index]!, value));
  const trail = createChoice("On its way", Number(leavesTrail), [[NO, "Leaves nothing"], [YES, "Leaves blocks"]], (draft, value) => setLeavesTrail(draft, index, value === YES));
  if (leavesTrail) {
    const pace = createSharedTicks("Time for each block", getPace([platform]), (draft, value) => setPace([draft.movingPlatforms[index]!], value));
    return [[pace], [wait], [trail]];
  }
  const repeat = createChoice("At the last stop", Number(doesRepeat(platform)), [[YES, "Start over"], [NO, "Stay there"]], (draft, value) => setRepeats(draft.movingPlatforms[index]!, value === YES));
  if (!returnsToStart(platform)) {
    return [[wait], [repeat], [trail]];
  }
  const firstWait = createChoice("Wait at stop 1", Number(repeatsFirstWait(platform)), [[NO, "Only before the first round"], [YES, "In every round"]], (draft, value) => setRepeatsFirstWait(draft.movingPlatforms[index]!, value === YES));
  return [[wait], [repeat], [firstWait], [trail]];
}

/** Has no stops, because every block goes its own way. */
function describeBranches(level: Level, { leader, followers }: PlatformTrail): Field[][] {
  const listPlatforms = (draft: Level) => [leader, ...followers].map((index) => draft.movingPlatforms[index]!);
  const platforms = listPlatforms(level);
  const pace = createSharedTicks("Time for each block", getPace(platforms), (draft, value) => setPace(listPlatforms(draft), value));
  const delay = createTicks("Wait before the first", platforms[0]!.waypoints[0]!.pauseTime, (draft, value) => setDelay(listPlatforms(draft), value));
  return [[pace], [delay]];
}

const STOP_INFO = "Click a stop in the view, or open it below, to move it with its arrows.";

function describePlatformNote(level: Level, index: number, starters: readonly FieldGroup[]): string | null {
  const platform = level.movingPlatforms[index]!;
  if (platform.waypoints.length < 2) {
    return "It stays in place until you add a stop.";
  }
  return describeMissingButton(platform.autoStart === 0, starters);
}

function describePlatform(level: Level, index: number): Details {
  const platform = level.movingPlatforms[index]!;
  const get = (draft: Level) => draft.movingPlatforms[index]!;
  let start: number = PLATFORM_STARTS_ITSELF;
  if (platform.autoStart === 0) {
    start = 0;
  }
  const trail = findTrail(level, index);
  const looks: Field[][] = [
    [createChoice("Shape", Number(platform.fullBlock), [[YES, "Full block"], [NO, "Half block"]], (draft, value) => (get(draft).fullBlock = value === YES))],
    [createChoice("Starts", start, [[PLATFORM_STARTS_ITSELF, "By itself"], [0, "With a button"]], (draft, value) => (get(draft).autoStart = value))],
  ];
  const starters = describeStarters(level, { kind: "platform", index });
  if (trail?.isBranched) {
    const note = describeMissingButton(platform.autoStart === 0, starters) ?? `${trail.followers.length + 1} blocks come out of the first one and build the shape.`;
    return { note, groups: [createGroup([...looks, ...describeBranches(level, trail)]), ...starters], viewActions: ["chooseButton"] };
  }
  const rows: Field[][] = [describeSize(level, index), ...looks];
  if (platform.waypoints.length > 1) {
    rows.push(...describeEnding(level, index));
  }
  const viewActions: ViewAction[] = [];
  if (platform.waypoints.length < MAX_STOPS) {
    viewActions.push("addStop");
  }
  viewActions.push("addPiece");
  if (listMembers(level, index).length > 1) {
    viewActions.push("takePiece");
  }
  viewActions.push("chooseButton");
  return { note: describePlatformNote(level, index, starters), info: STOP_INFO, groups: [createGroup(rows), ...starters, ...describeStops(level, index)], viewActions };
}

const ACTION_OPTIONS: Record<LinkKind, readonly Option[]> = {
  platform: [[PlatformPayload.WholePath, "Goes to its end"], [PlatformPayload.NextStop, "Goes one stop"]],
  bumper: [[BumperPayload.Start, "Starts it"], [BumperPayload.Stop, "Stops it"]],
  button: [[ButtonPayload.PopUp, "Pops it up"], [ButtonPayload.PressDown, "Turns it off"]],
};

function describeEffect(level: Level, action: BlockEvent, target: LinkTarget, buttonIndex: number, actionIndex: number): Field {
  let options = ACTION_OPTIONS[target.kind];
  if (target.kind === "platform" && action.payload > PlatformPayload.NextStop) {
    options = [...options, [action.payload, `Goes ${action.payload} stops`]];
  }
  if (target.kind === "bumper" && level.buttons[buttonIndex]!.mode === ButtonMode.StayUp) {
    options = [[action.payload, "Turns it on and off in turn"]];
  }
  return createChoice("When pressed", action.payload, options, (draft, value) => setActionPayload(draft, buttonIndex, actionIndex, value));
}

function describeAction(level: Level, action: BlockEvent, buttonIndex: number, actionIndex: number): FieldGroup {
  const remove = { label: "Remove link", apply: (draft: Level) => removeButtonAction(draft, buttonIndex, actionIndex) };
  const target = getActionTarget(action);
  if (!target) {
    return createGroup([], `Achievement ${action.targetIndex}`, remove);
  }
  const effect = describeEffect(level, action, target, buttonIndex, actionIndex);
  return createTargetGroup(getPartName(level, target), target, [[effect]], remove);
}

/** A platform starts its own trail, so that is not listed. */
function describeActions(level: Level, buttonIndex: number): FieldGroup[] {
  const parts = new Set(listParts(level, "platform").map((part) => part.index));
  return getButtonActions(level, buttonIndex).flatMap((action, actionIndex) => {
    const target = getActionTarget(action);
    if (target?.kind === "platform" && !parts.has(target.index)) {
      return [];
    }
    return [describeAction(level, action, buttonIndex, actionIndex)];
  });
}

function describeButtonNote(level: Level, index: number): string | null {
  const button = level.buttons[index]!;
  if (button.parentIndex >= 0) {
    return `${getElementName({ kind: "button", index: button.parentIndex })} decides what this group does.`;
  }
  if (button.eventIndices.length === 0) {
    return "It does nothing yet. Choose the platform, bumper or button it controls.";
  }
  if (button.siblingCount > 0) {
    return "It works once every button in its group is pressed.";
  }
  return null;
}

function describePartner(partner: number): FieldGroup {
  const name = getElementName({ kind: "button", index: partner });
  return createGroup([], `Together with ${name.toLowerCase()}`, { label: `Take ${name} out`, apply: (draft) => void leaveGroup(draft, partner) });
}

function describeButtonGroup(level: Level, index: number): FieldGroup[] {
  const { parentIndex, sequenceInOrder } = level.buttons[index]!;
  if (parentIndex >= 0) {
    const leave = { label: "Leave the group", apply: (draft: Level): ElementRef => ({ kind: "button", index: leaveGroup(draft, index) }) };
    return [createGroup([], null, leave)];
  }
  const partners = getPartners(level, index);
  if (partners.length === 0) {
    return [];
  }
  const order = createChoice("Press them", Number(sequenceInOrder), [[NO, "In any order"], [YES, "In this order"]], (draft, value) => setGroupOrder(draft, index, value === YES));
  return [createGroup([[order]]), ...partners.map(describePartner)];
}

function describeButton(level: Level, index: number): Details {
  const button = level.buttons[index]!;
  const get = (draft: Level) => draft.buttons[index]!;
  const looks: Option[] = [[ButtonVisibility.Solid, "Visible"], [ButtonVisibility.Ghosted, "See-through"], [ButtonVisibility.Invisible, "Invisible"]];
  const modes: Option[] = [
    [ButtonMode.StayDown, "Stays down"],
    [ButtonMode.StayUp, "Pops back up"],
    [ButtonMode.RevertOnRelease, "Undoes it on leaving"],
  ];
  const rows: Field[][] = [
    [createChoice("Look", button.visibility, looks, (draft, value) => (get(draft).visibility = value))],
    [createChoice("After the press", button.mode, modes, (draft, value) => (get(draft).mode = value))],
  ];
  const { placement } = button;
  let heading: string | null = null;
  if (placement.kind === "onPlatform") {
    heading = `Rides on ${getPartName(level, { kind: "platform", index: getLead(level, placement.platformIndex) }).toLowerCase()}`;
  } else {
    rows.unshift(describePosition(level, { kind: "button", index }));
  }
  const viewActions: ViewAction[] = ["link", "joinButton"];
  // The main button holds the links of the whole group.
  if (button.parentIndex >= 0) {
    viewActions.shift();
  }
  return { note: describeButtonNote(level, index), groups: [createGroup(rows, heading), ...describeButtonGroup(level, index), ...describeActions(level, index)], viewActions };
}

const BUMPER_SIDES = [["north", "Pushes north"], ["east", "Pushes east"], ["south", "Pushes south"], ["west", "Pushes west"]] as const;

function isSideOn(side: BumperSide): boolean {
  return side.startDelay !== BUMPER_SIDE_OFF;
}

function switchSide(bumper: Bumper, name: (typeof BUMPER_SIDES)[number][0], isOn: boolean): void {
  if (isOn === isSideOn(bumper[name])) {
    return;
  }
  if (isOn) {
    bumper[name] = { startDelay: 0, pulseRate: DEFAULT_PULSE_TICKS };
    return;
  }
  bumper[name] = { startDelay: BUMPER_SIDE_OFF, pulseRate: BUMPER_SIDE_OFF };
}

function describeBumper(level: Level, index: number): Details {
  const bumper = level.bumpers[index]!;
  const get = (draft: Level) => draft.bumpers[index]!;
  const starts = createChoice("Starts", Number(bumper.enabled), [[YES, "By itself"], [NO, "With a button"]], (draft, value) => (get(draft).enabled = value === YES));
  const starters = describeStarters(level, { kind: "bumper", index });
  const groups = [createGroup([describePosition(level, { kind: "bumper", index }), [starts]]), ...starters];
  for (const [name, label] of BUMPER_SIDES) {
    const side = bumper[name];
    const rows: Field[][] = [[createChoice(label, Number(isSideOn(side)), [[YES, "Yes"], [NO, "No"]], (draft, value) => switchSide(get(draft), name, value === YES))]];
    if (isSideOn(side)) {
      rows.push([
        createTicks("First push", side.startDelay, (draft, value) => (get(draft)[name].startDelay = value)),
        createTicks("Then every", side.pulseRate, (draft, value) => (get(draft)[name].pulseRate = value)),
      ]);
    }
    groups.push(createGroup(rows));
  }
  const note = describeMissingButton(!bumper.enabled, starters) ?? "A side pushes again and again. 0 in Then every means without a break.";
  return { note, groups, viewActions: ["chooseButton"] };
}

function describeCheckpoint(level: Level, index: number): Details {
  const checkpoint = level.checkpoints[index]!;
  const get = (draft: Level) => draft.checkpoints[index]!;
  const respawn = createNumber("Return height", checkpoint.respawnZ, MIN_COORDINATE, MAX_COORDINATE, (draft, value) => (get(draft).respawnZ = value));
  const rows = [describePosition(level, { kind: "checkpoint", index }), describeReach(checkpoint, get), [respawn]];
  return { note: null, info: "The cube returns to its center after a fall.\nA checkpoint only counts if it comes later in the order than the last one reached.", groups: [createGroup(rows)], viewActions: [] };
}

function describeResizer(level: Level, index: number): Details {
  const resizer = level.resizers[index]!;
  const get = (draft: Level) => draft.resizers[index]!;
  const effect = createChoice("Makes the cube", resizer.direction, [[ResizerDirection.Shrink, "Small"], [ResizerDirection.Grow, "Normal again"]], (draft, value) => (get(draft).direction = value));
  const look = createChoice("Look", Number(resizer.visible), [[YES, "Visible"], [NO, "Invisible"]], (draft, value) => (get(draft).visible = value === YES));
  return { note: null, groups: [createGroup([describePosition(level, { kind: "resizer", index }), [effect], [look]])], viewActions: [] };
}

function describeFalling(level: Level, index: number): Details {
  const { floatTime } = level.fallingPlatforms[index]!;
  const delay = createTicks("Falls after", floatTime, (draft, value) => (draft.fallingPlatforms[index]!.floatTime = value));
  return { note: null, groups: [createGroup([describePosition(level, { kind: "falling", index }), [delay]])], viewActions: [] };
}

const DESCRIBERS: Record<ElementRef["kind"], (level: Level, index: number) => Details> = {
  platform: describePlatform,
  falling: describeFalling,
  button: describeButton,
  bumper: describeBumper,
  checkpoint: describeCheckpoint,
  resizer: describeResizer,
  camera: describeCamera,
  shadow: describeShadow,
};

export function describeElement(level: Level, ref: ElementRef): ElementDetails {
  return { name: getPartName(level, ref), ...DESCRIBERS[ref.kind](level, ref.index) };
}
