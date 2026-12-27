/**
 * Purpose: run a map's moving parts at the game's speed, without the player's cube.
 * State: owns the state of every part. The level itself is only read.
 * Public API: MapSimulation.
 *
 * A press stands for the cube stepping on a part. Starting a part shows what it does without its button.
 */
import { BumperPayload, ButtonPayload, getActionTarget, getButtonActions, PlatformPayload } from "../editor/buttonActions.ts";
import { getMainButton, getPartners } from "../editor/buttonGroups.ts";
import type { LinkTarget } from "../editor/buttonActions.ts";
import { BUMPER_SIDE_OFF } from "../editor/elements.ts";
import type { ElementRef } from "../editor/elements.ts";
import { BUMPER_PUSH_TICKS } from "../editor/gameTiming.ts";
import { listMembers } from "../editor/platformGroup.ts";
import { findTrail } from "../editor/platformTrail.ts";
import { ButtonMode } from "../level/levelTypes.ts";
import type { BlockEvent, Bumper, BumperSide, Level } from "../level/levelTypes.ts";
import { PlatformMotion } from "./platformMotion.ts";
import { ShadowMotion } from "./shadowMotion.ts";
import { SolidIndex } from "./solidIndex.ts";
import { SolidWorld } from "./solidWorld.ts";

const POP_UP_TICKS = 10;
/** Blocks per tick, added every tick. */
const FALL_SPEED_GAIN = 0.1;
const FALL_DEPTH = 20;
/** The game leaves one tick between pushes even without a wait. */
const SHORTEST_PULSE_WAIT = 1;

export type BumperSideName = "north" | "east" | "south" | "west";
export const BUMPER_SIDE_NAMES: readonly BumperSideName[] = ["north", "east", "south", "west"];

type BumperState = { isEnabled: boolean; elapsed: number };
type FallingState = { isTouched: boolean; elapsed: number; speed: number; drop: number };

/** Negative before the first push. */
function getPushAge({ startDelay, pulseRate }: BumperSide, elapsed: number): number {
  const passed = elapsed - startDelay - 1;
  if (passed < 0) {
    return passed;
  }
  return passed % (Math.max(pulseRate, SHORTEST_PULSE_WAIT) + BUMPER_PUSH_TICKS);
}

function isPushing(side: BumperSide, elapsed: number): boolean {
  if (side.startDelay === BUMPER_SIDE_OFF) {
    return false;
  }
  const age = getPushAge(side, elapsed);
  return age >= 0 && age < BUMPER_PUSH_TICKS;
}

/** Pushes repeat, so only the place in the cycle matters. */
function describeBumper(bumper: Bumper, state: BumperState): string {
  if (!state.isEnabled) {
    return "off";
  }
  const sides = BUMPER_SIDE_NAMES.map((name) => {
    if (bumper[name].startDelay === BUMPER_SIDE_OFF) {
      return "";
    }
    return getPushAge(bumper[name], state.elapsed);
  });
  return sides.join(".");
}

export class MapSimulation {
  platforms: PlatformMotion[];
  readonly shadows: readonly ShadowMotion[];
  readonly world: SolidWorld;
  falling: readonly FallingState[];
  /** Ticks until each button comes up: 0 when up, Infinity when it stays down. */
  pressedTicks: number[];
  private readonly level: Level;
  private readonly solids: SolidIndex;
  private bumpers: readonly BumperState[];
  private passedTicks = 0;

  constructor(level: Level, source: MapSimulation | null = null) {
    this.level = level;
    this.solids = source?.solids ?? new SolidIndex(level);
    this.world = new SolidWorld(level, this, this.solids);
    if (source) {
      // Copies share resting parts until something starts them.
      this.platforms = source.platforms.map((platform) => {
        if (platform.isAtRest) {
          return platform;
        }
        return platform.clone();
      });
      this.falling = source.falling.map((state) => ({ ...state }));
      this.pressedTicks = [...source.pressedTicks];
      this.bumpers = source.bumpers.map((state) => ({ ...state }));
      this.shadows = source.shadows.map((shadow) => shadow.clone(this));
      this.passedTicks = source.passedTicks;
      return;
    }
    this.platforms = level.movingPlatforms.map((platform) => new PlatformMotion(platform));
    this.falling = level.fallingPlatforms.map(() => ({ isTouched: false, elapsed: 0, speed: 0, drop: 0 }));
    this.pressedTicks = level.buttons.map(() => 0);
    this.bumpers = level.bumpers.map((bumper) => ({ isEnabled: bumper.enabled, elapsed: 0 }));
    this.shadows = level.otherCubes.map((cube) => new ShadowMotion(level, this, cube));
  }

  get ticks(): number {
    return this.passedTicks;
  }

  clone(): MapSimulation {
    return new MapSimulation(this.level, this);
  }

  /** Equal for two moments that will go on the same way. */
  describeMoment(): string {
    let moment = "";
    this.platforms.forEach((platform, index) => {
      if (!platform.isUntouched) {
        moment += `${index}:${platform.describeMoment()} `;
      }
    });
    this.falling.forEach(({ isTouched, elapsed }, index) => {
      if (isTouched) {
        moment += `f${index}:${elapsed} `;
      }
    });
    this.pressedTicks.forEach((ticks, index) => {
      if (ticks > 0) {
        moment += `p${index}:${ticks} `;
      }
    });
    this.shadows.forEach((shadow) => (moment += `${shadow.describeMoment()} `));
    this.bumpers.forEach((state, index) => (moment += `${describeBumper(this.level.bumpers[index]!, state)} `));
    return moment;
  }

  tick(): void {
    this.passedTicks++;
    for (const platform of this.platforms) {
      if (!platform.isAtRest) {
        platform.tick();
      }
    }
    this.shadows.forEach((shadow) => shadow.tick());
    this.bumpers.forEach((_, index) => this.tickBumper(index));
    this.falling.forEach((_, index) => this.tickFalling(index));
    for (let index = 0; index < this.pressedTicks.length; index++) {
      if (this.pressedTicks[index]! > 0) {
        this.pressedTicks[index]!--;
      }
    }
  }

  isSidePushing(bumperIndex: number, name: BumperSideName): boolean {
    const state = this.bumpers[bumperIndex]!;
    return state.isEnabled && isPushing(this.level.bumpers[bumperIndex]![name], state.elapsed);
  }

  press({ kind, index }: ElementRef): void {
    if (kind === "button") {
      this.pressButton(index);
    } else if (kind === "falling") {
      this.falling[index]!.isTouched = true;
    } else if (kind === "shadow") {
      this.shadows[index]!.start();
    }
  }

  /** Only some buttons undo their action. */
  release(buttonIndex: number): void {
    this.listUndoneActions(buttonIndex).forEach(({ target, payload }) => {
      if (target.kind === "platform") {
        this.changePlatform(target.index, (platform) => platform.sendBack());
      } else if (target.kind === "bumper") {
        this.switchBumper(target.index, payload !== BumperPayload.Start);
      }
    });
  }

  /** The cube tipped back onto the button. */
  hold(buttonIndex: number): void {
    this.listUndoneActions(buttonIndex).forEach(({ target, payload }) => {
      if (target.kind === "platform") {
        this.changePlatform(target.index, (platform) => platform.resume());
      } else if (target.kind === "bumper") {
        this.switchBumper(target.index, payload === BumperPayload.Start);
      }
    });
  }

  startPart(ref: ElementRef): void {
    if (ref.kind === "platform") {
      this.listTogether(ref.index).forEach((index) => this.startPlatform(index, PlatformPayload.WholePath));
    } else if (ref.kind === "bumper") {
      this.switchBumper(ref.index, true);
    } else if (ref.kind === "button") {
      const main = getMainButton(this.level, ref.index);
      [main, ...getPartners(this.level, main)].forEach((index) => this.pressButton(index));
    } else {
      this.press(ref);
    }
  }

  isOnItsWay({ kind, index }: ElementRef): boolean {
    if (kind === "platform") {
      return this.platforms[index]!.isMoving;
    }
    if (kind !== "button") {
      return false;
    }
    const targets = getButtonActions(this.level, getMainButton(this.level, index)).map(getActionTarget);
    return targets.some((target) => target?.kind === "platform" && this.isOnItsWay(target));
  }

  private listTogether(platformIndex: number): number[] {
    return listMembers(this.level, platformIndex).flatMap((member) => [member, ...(findTrail(this.level, member)?.followers ?? [])]);
  }

  private pressButton(index: number): void {
    if (this.pressedTicks[index]! > 0) {
      return;
    }
    const main = getMainButton(this.level, index);
    const group = [main, ...getPartners(this.level, main)];
    const isGroup = group.length > 1;
    if (isGroup && this.level.buttons[main]!.sequenceInOrder && !this.isNextInOrder(group, index)) {
      group.forEach((member) => (this.pressedTicks[member] = 0));
      return;
    }
    this.pressedTicks[index] = Infinity;
    const { mode } = this.level.buttons[index]!;
    if (mode !== ButtonMode.StayDown && !isGroup) {
      this.pressedTicks[index] = POP_UP_TICKS;
    }
    if (group.every((member) => this.pressedTicks[member]! > 0)) {
      getButtonActions(this.level, main).forEach((action) => this.act(action, mode === ButtonMode.StayUp));
    }
  }

  private isNextInOrder(group: readonly number[], index: number): boolean {
    return group.find((member) => this.pressedTicks[member] === 0) === index;
  }

  private act(action: BlockEvent, isSwitch: boolean): void {
    const target = getActionTarget(action);
    if (!target) {
      return;
    }
    if (target.kind === "platform") {
      this.startPlatform(target.index, action.payload);
      return;
    }
    if (target.kind === "bumper") {
      this.pressForBumper(target.index, action.payload, isSwitch);
      return;
    }
    if (action.payload === ButtonPayload.PressDown) {
      this.pressedTicks[target.index] = Infinity;
      return;
    }
    this.pressedTicks[target.index] = 0;
  }

  private listUndoneActions(buttonIndex: number): { target: LinkTarget; payload: number }[] {
    if (this.level.buttons[buttonIndex]!.mode !== ButtonMode.RevertOnRelease) {
      return [];
    }
    return getButtonActions(this.level, getMainButton(this.level, buttonIndex)).flatMap((action) => {
      const target = getActionTarget(action);
      if (!target) {
        return [];
      }
      return [{ target, payload: action.payload }];
    });
  }

  private startPlatform(index: number, stopCount: number): void {
    this.changePlatform(index, (platform) => platform.start(stopCount));
  }

  /** Copies may share the platform while it rests. */
  private changePlatform(index: number, change: (platform: PlatformMotion) => void): void {
    const platform = this.platforms[index]!.clone();
    change(platform);
    this.platforms[index] = platform;
  }

  /** A button that pops up toggles the bumper, whatever its action says. */
  private pressForBumper(index: number, payload: number, isSwitch: boolean): void {
    if (isSwitch) {
      this.switchBumper(index, !this.bumpers[index]!.isEnabled);
      return;
    }
    this.switchBumper(index, payload === BumperPayload.Start);
  }

  /** Restarts the pushes, even when already on. */
  private switchBumper(index: number, isEnabled: boolean): void {
    const state = this.bumpers[index]!;
    state.isEnabled = isEnabled;
    state.elapsed = 0;
  }

  private tickBumper(index: number): void {
    const state = this.bumpers[index]!;
    if (state.isEnabled) {
      state.elapsed++;
    }
  }

  private tickFalling(index: number): void {
    const state = this.falling[index]!;
    const { floatTime, position } = this.level.fallingPlatforms[index]!;
    if (!state.isTouched || state.drop >= position.z + FALL_DEPTH) {
      return;
    }
    state.elapsed++;
    if (state.elapsed > floatTime) {
      state.speed += FALL_SPEED_GAIN;
      state.drop += state.speed;
    }
  }
}
