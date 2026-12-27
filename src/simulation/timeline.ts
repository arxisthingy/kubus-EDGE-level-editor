/**
 * Purpose: tell when each part of a map is moving.
 * State: none.
 * Public API: TimelineRow, Span, listTimeline.
 */
import { findButtonLinks } from "../editor/buttonActions.ts";
import type { ElementRef } from "../editor/elements.ts";
import { getPartName, listParts } from "../editor/platformTrail.ts";
import type { Level } from "../level/levelTypes.ts";
import { BUMPER_SIDE_NAMES } from "./mapSimulation.ts";
import type { MapSimulation } from "./mapSimulation.ts";

/** In ticks, without the end. */
export type Span = { from: number; to: number };
export type TimelineRow = {
  part: ElementRef;
  name: string;
  spans: Span[];
  hasButton: boolean;
};

/** Losing the cube replaces the simulation. */
type Running = { tick: () => void; getSimulation: () => MapSimulation };

function isBusy(simulation: MapSimulation, { kind, index }: ElementRef): boolean {
  if (kind === "platform") {
    const { x, y, z } = simulation.platforms[index]!.lastMove;
    return x !== 0 || y !== 0 || z !== 0;
  }
  if (kind === "bumper") {
    return BUMPER_SIDE_NAMES.some((name) => simulation.isSidePushing(index, name));
  }
  return simulation.shadows[index]!.isActive;
}

function addTick(spans: Span[], tick: number): void {
  const last = spans.at(-1);
  if (last?.to === tick) {
    last.to++;
  } else {
    spans.push({ from: tick, to: tick + 1 });
  }
}

function hasButton(level: Level, { kind, index }: ElementRef): boolean {
  return (kind === "platform" || kind === "bumper") && findButtonLinks(level, { kind, index }).length > 0;
}

function canMove(level: Level, { kind, index }: ElementRef): boolean {
  return kind !== "platform" || level.movingPlatforms[index]!.waypoints.length > 1;
}

export function listTimeline(level: Level, { tick, getSimulation }: Running, length: number): TimelineRow[] {
  const parts = [...listParts(level, "platform"), ...listParts(level, "bumper"), ...listParts(level, "shadow")];
  const rows = parts
    .filter((part) => canMove(level, part))
    .map((part) => ({ part, name: getPartName(level, part), spans: [] as Span[], hasButton: hasButton(level, part) }));
  for (let passed = 0; passed < length; passed++) {
    tick();
    const simulation = getSimulation();
    for (const { part, spans } of rows) {
      if (isBusy(simulation, part)) {
        addTick(spans, passed);
      }
    }
  }
  return rows;
}
