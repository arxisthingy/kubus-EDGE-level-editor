/**
 * Purpose: plan how marked blocks build themselves, in each order.
 * State: none. makeBuild changes the level it is given.
 * Public API: createBuildPlan, countMostThere, listBuildSteps, makeBuild, BuildOrder, BuildPlan, BuildSteps.
 */
import type { Level, Vector } from "../level/levelTypes.ts";
import { listBranches, listStepsTo, planGrowth } from "./blockGrowth.ts";
import type { GrowthOrder, GrowthPlan } from "./blockGrowth.ts";
import { countMostGrown, countMostLaid, findGrowthStart, getSliceCells, makeGrowth, makeTrail } from "./blockPlatform.ts";
import { findBlockRoute } from "./blockRoute.ts";
import type { BlockRoute } from "./blockRoute.ts";
import type { ElementRef } from "./elements.ts";

/** "row" moves blocks side by side together. The row is straight, or bent and one block wide. */
export type BuildOrder = GrowthOrder | "row";

export type BuildPlan = { kind: "row"; route: BlockRoute } | { kind: "growth"; growth: GrowthPlan };

export type BuildSteps = { start: Vector[]; arriving: Vector[]; ways: Vector[][] };

export function createBuildPlan(blocks: readonly Vector[], start: Vector, order: BuildOrder): BuildPlan | null {
  if (blocks.length < 2) {
    return null;
  }
  if (order === "row") {
    const route = findBlockRoute(blocks, start);
    return route && { kind: "row", route };
  }
  const growth = planGrowth(blocks, start, order);
  return growth && { kind: "growth", growth };
}

export function countMostThere(plan: BuildPlan): number {
  if (plan.kind === "row") {
    return countMostLaid(plan.route) + 1;
  }
  return countMostGrown(plan.growth);
}

function listRowSteps(route: BlockRoute, thereCount: number): BuildSteps {
  const [start, ...arriving] = route.steps.slice(thereCount - 1).map((step) => getSliceCells(route, step));
  const ways = start!.map((_, place) => [start!, ...arriving].map((cells) => cells[place]!));
  return { start: start!, arriving: arriving.flat(), ways };
}

export function listBuildSteps(plan: BuildPlan, thereCount: number): BuildSteps {
  if (plan.kind === "row") {
    return listRowSteps(plan.route, thereCount);
  }
  const { growth } = plan;
  const start = findGrowthStart(growth, thereCount);
  const arriving = growth.cells.slice(thereCount);
  const parents = new Set(growth.parents);
  // The other ways are part of longer ones.
  const ends = growth.cells.map((_, place) => place).filter((place) => place >= thereCount && !parents.has(place));
  const ways = ends.map((place) => listStepsTo(growth, start, place));
  return { start: [growth.cells[start]!], arriving, ways: listBranches(ways) };
}

export function makeBuild(level: Level, plan: BuildPlan, thereCount: number, ticksPerBlock: number): ElementRef {
  if (plan.kind === "row") {
    return makeTrail(level, plan.route, thereCount - 1, ticksPerBlock);
  }
  return makeGrowth(level, plan.growth, thereCount, ticksPerBlock);
}
