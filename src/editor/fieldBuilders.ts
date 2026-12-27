/**
 * Purpose: the kinds of field a part's settings are made of.
 * State: none. Applying a field changes the level it is given.
 * Public API: Field, FieldGroup, FieldButton, ElementDetails, ViewAction, and a function to create each kind of field.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import { getElementPosition, moveElement } from "./elements.ts";
import type { ElementRef } from "./elements.ts";

export const MIN_COORDINATE = -999;
export const MAX_COORDINATE = 999;
const MAX_TICKS = 9999;
const MAX_RADIUS = 255;
export const NO = 0;
export const YES = 1;

export type Apply = (level: Level, value: number) => void;
export type Option = readonly [value: number, label: string];

export type NumberField = {
  type: "number";
  label: string;
  value: number;
  minimum: number;
  maximum: number;
  /** Stored in ticks, shown in seconds. */
  isTime: boolean;
  hasSlider: boolean;
  /** The parts have different values, so none is shown. */
  isMixed: boolean;
  apply: Apply;
};
export type ChoiceField = { type: "choice"; label: string; value: number; options: readonly Option[]; apply: Apply };
export type Field = NumberField | ChoiceField;
/** Returns the element to show next, when removing renumbers it. */
export type FieldButton = { label: string; apply: (level: Level) => ElementRef | void };

export type FieldGroup = {
  heading: string | null;
  /** Shown while folded. Groups without one do not fold. */
  summary: string | null;
  target: ElementRef | null;
  stop: number | null;
  rows: Field[][];
  remove: FieldButton | null;
};

export type ViewAction = "addStop" | "addPiece" | "takePiece" | "link" | "chooseButton" | "joinButton" | "addRoll" | "placeTrigger";

export type ElementDetails = { name: string; note: string | null; info?: string; groups: FieldGroup[]; viewActions: ViewAction[] };

export function createNumber(label: string, value: number, minimum: number, maximum: number, apply: Apply): NumberField {
  // Imported maps can exceed the usual limits.
  return { type: "number", label, value, minimum: Math.min(minimum, value), maximum: Math.max(maximum, value), isTime: false, hasSlider: false, isMixed: false, apply };
}

export function createTicks(label: string, value: number, apply: Apply): NumberField {
  return { ...createNumber(label, value, 0, MAX_TICKS, apply), isTime: true };
}

export function createSharedTicks(label: string, value: number | null, apply: Apply): NumberField {
  return { ...createTicks(label, value ?? 0, apply), isMixed: value === null };
}

/** Unknown values stay visible, so nothing in a map is hidden. */
export function createChoice(label: string, value: number, options: readonly Option[], apply: Apply): ChoiceField {
  const isKnown = options.some(([known]) => known === value);
  if (isKnown) {
    return { type: "choice", label, value, options, apply };
  }
  return { type: "choice", label, value, options: [...options, [value, `Other (${value})`]], apply };
}

export function createPositionRow(position: Vector, move: (level: Level, position: Vector) => void): Field[] {
  const createAxis = (label: string, axis: keyof Vector) =>
    createNumber(label, position[axis], MIN_COORDINATE, MAX_COORDINATE, (level, value) => move(level, { ...position, [axis]: value }));
  return [createAxis("X", "x"), createAxis("Y", "y"), createAxis("Height", "z")];
}

export function createGroup(rows: Field[][], heading: string | null = null, remove: FieldButton | null = null): FieldGroup {
  return { heading, summary: null, target: null, stop: null, rows, remove };
}

export function createStepGroup(heading: string, summary: string, rows: Field[][], remove: FieldButton | null): FieldGroup {
  return { ...createGroup(rows, heading, remove), summary };
}

export function createStopGroup(stop: number, summary: string, rows: Field[][], remove: FieldButton | null): FieldGroup {
  return { ...createStepGroup(`Stop ${stop + 1}`, summary, rows, remove), stop };
}

export function createTargetGroup(heading: string, target: ElementRef, rows: Field[][], remove: FieldButton): FieldGroup {
  return { ...createGroup(rows, heading, remove), target };
}

export function describePosition(level: Level, ref: ElementRef): Field[] {
  return createPositionRow(getElementPosition(level, ref), (draft, position) => moveElement(draft, ref, position));
}

export type Zone = { radiusX: number; radiusY: number };

export function describeReach(zone: Zone, get: (level: Level) => Zone): Field[] {
  return [
    createNumber("Reach X", zone.radiusX, 0, MAX_RADIUS, (level, value) => (get(level).radiusX = value)),
    createNumber("Reach Y", zone.radiusY, 0, MAX_RADIUS, (level, value) => (get(level).radiusY = value)),
  ];
}
