/**
 * Purpose: move the player's cube by the rules measured in the game: roll, climb, balance on an edge, ride, get pushed and fall.
 * State: where the cube is and what it is doing. The parts around it are moved by MapSimulation first.
 * Public API: PlayerMotion, Roll, MINI_CUBE_SIZE.
 *
 * Climbing is two quarter rolls. The first ends beside the block and the second on top of it. A cube
 * that cannot go on after the first one drops back down. Only a mini cube climbs on, up walls of any height.
 */
import { CUBE_FALL_SPEED_GAIN, CUBE_FALL_SPEED_LIMIT, TICKS_PER_ROLL } from "../editor/gameTiming.ts";
import { DIRECTION_STEPS } from "../editor/shadowMoves.ts";
import { KeyDirection } from "../level/levelTypes.ts";
import type { Level, Vector } from "../level/levelTypes.ts";
import type { BumperSideName, MapSimulation } from "./mapSimulation.ts";
import type { Solid } from "./solidIndex.ts";
import type { Box, SolidWorld } from "./solidWorld.ts";

export const MINI_CUBE_SIZE = 0.5;
const FULL_CUBE_SIZE = 1;
const LOST_BELOW = -12;
const STANDING_DEPTH = 0.05;
/** In rolls per tick, measured from recordings of a bumper's push. */
const PUSHED_ROLL_SPEED = 0.77;
const PUSHED_SPEED_LOSS = 0.0574;
/** A push ends once the roll is slower than this. */
const LOWEST_PUSHED_SPEED = 0.25;
const ROLL_SPEED = 1 / TICKS_PER_ROLL;
/** It covers half the distance in half the time. */
const MINI_ROLL_SPEED = ROLL_SPEED / MINI_CUBE_SIZE;
const ROLL_DONE = 0.999;
/** In rolls. The game gives no edge time for a tilt of about 0.3 that falls back, and does from 0.4 on. */
const LOWEST_BALANCE = 0.35;
/** The largest gap that still counts as touching. */
const REACH = 0.3;

const BUMPER_DIRECTIONS: Record<BumperSideName, number> = {
  north: KeyDirection.North,
  east: KeyDirection.East,
  south: KeyDirection.South,
  west: KeyDirection.West,
};
const BUMPER_SIDES = Object.entries(BUMPER_DIRECTIONS) as [BumperSideName, number][];

/** progress runs from 0 to 1. A climb turns around the upper edge, other rolls around the lower one. */
export type Roll = { direction: number; isClimbing: boolean; progress: number };

export class PlayerMotion {
  /** Position before the current roll. Updated in place. */
  readonly box: Box;
  roll: Roll | null = null;
  isLost = false;
  isCrushed = false;
  /** 0 while not balancing. */
  balanceTicks = 0;
  edgeTicks = 0;
  private readonly level: Level;
  private readonly simulation: MapSimulation;
  private readonly world: SolidWorld;
  private fallSpeed = 0;
  private isStanding = false;
  private isBalancing = false;
  private pushSpeed = 0;
  /** What the cube stands on or turns around. */
  private carrier: Solid | null = null;
  private readonly carrierPlace: Vector = { x: 0, y: 0, z: 0 };

  constructor(level: Level, simulation: MapSimulation, start: Vector) {
    this.level = level;
    this.simulation = simulation;
    this.world = simulation.world;
    this.box = { ...start, size: FULL_CUBE_SIZE };
  }

  /** Also true at the moment it rolls on. Only a resting cube sets things off. */
  get isResting(): boolean {
    return this.isStanding && !this.isLost && (this.roll === null || this.roll.progress === 0);
  }

  get isOnPart(): boolean {
    return this.carrier?.kind === "platform";
  }

  isBesidePart(direction: number): boolean {
    return this.world.findSolid(this.getNeighbor(direction, this.box.size))?.kind === "platform";
  }

  get isMini(): boolean {
    return this.box.size < FULL_CUBE_SIZE;
  }

  private get rollSpeed(): number {
    if (this.isMini) {
      return MINI_ROLL_SPEED;
    }
    return ROLL_SPEED;
  }

  clone(simulation: MapSimulation): PlayerMotion {
    const copy = new PlayerMotion(this.level, simulation, this.box);
    Object.assign(copy.box, this.box);
    Object.assign(copy.carrierPlace, this.carrierPlace);
    copy.roll = this.roll && { ...this.roll };
    copy.isLost = this.isLost;
    copy.isCrushed = this.isCrushed;
    copy.balanceTicks = this.balanceTicks;
    copy.edgeTicks = this.edgeTicks;
    copy.fallSpeed = this.fallSpeed;
    copy.isStanding = this.isStanding;
    copy.isBalancing = this.isBalancing;
    copy.pushSpeed = this.pushSpeed;
    copy.carrier = this.carrier;
    return copy;
  }

  resize(isMini: boolean): void {
    if (isMini === this.isMini) {
      return;
    }
    const change = FULL_CUBE_SIZE - MINI_CUBE_SIZE;
    if (isMini) {
      this.box.size = MINI_CUBE_SIZE;
      this.box.x += change / 2;
      this.box.y += change / 2;
      return;
    }
    this.box.size = FULL_CUBE_SIZE;
    this.box.x = Math.floor(this.box.x);
    this.box.y = Math.floor(this.box.y);
  }

  /** Drops a roll that has not started to turn. */
  settle(): void {
    this.endTilt();
    this.pushSpeed = 0;
  }

  /** Call this after the parts have moved. */
  tick(heldDirection: number | null): void {
    if (this.isLost) {
      return;
    }
    this.followCarrier();
    if (this.roll) {
      this.turn(this.roll, heldDirection);
    } else {
      this.getPushedByPlatforms();
      this.stand();
    }
    if (this.isLost || this.roll || !this.isStanding) {
      return;
    }
    this.getPushedByBumper();
    if (heldDirection !== null && !this.roll) {
      this.startRoll(heldDirection);
    }
  }

  private carryWith(solid: Solid | null): void {
    this.carrier = solid;
    if (solid) {
      Object.assign(this.carrierPlace, this.world.getPlace(solid));
    }
  }

  private followCarrier(): void {
    if (!this.carrier) {
      return;
    }
    const { x, y, z } = this.world.getPlace(this.carrier);
    this.box.x += x - this.carrierPlace.x;
    this.box.y += y - this.carrierPlace.y;
    this.box.z += z - this.carrierPlace.z;
    this.carryWith(this.carrier);
  }

  private stand(): void {
    if (this.isLost) {
      return;
    }
    if (!this.isStanding) {
      this.fallSpeed = Math.min(this.fallSpeed + CUBE_FALL_SPEED_GAIN, CUBE_FALL_SPEED_LIMIT);
    }
    const ground = this.world.findGround(this.box, Math.max(this.fallSpeed, STANDING_DEPTH));
    if (ground) {
      this.box.z = ground.top;
      this.fallSpeed = 0;
      this.isStanding = true;
      this.carryWith(ground.solid);
      this.alignWithGround();
      return;
    }
    this.isStanding = false;
    this.carrier = null;
    this.box.z -= this.fallSpeed;
    if (this.box.z < LOST_BELOW) {
      this.isLost = true;
    }
  }

  /** The game keeps the cube on whole cells of its ground. */
  private alignWithGround(): void {
    const { size } = this.box;
    const { x, y } = this.carrierPlace;
    this.box.x = x + Math.round((this.box.x - x) / size) * size;
    this.box.y = y + Math.round((this.box.y - y) / size) * size;
  }

  private getNeighbor(direction: number, distance: number): Box {
    const step = DIRECTION_STEPS[direction]!;
    const { x, y, z, size } = this.box;
    return { x: x + step.x * distance, y: y + step.y * distance, z, size };
  }

  private startRoll(direction: number): boolean {
    const { size } = this.box;
    const obstacle = this.world.findSolid(this.getNeighbor(direction, size));
    if (!obstacle) {
      this.roll = { direction, isClimbing: false, progress: 0 };
      return true;
    }
    if (this.world.findSolid({ ...this.box, z: this.box.z + size })) {
      return false;
    }
    this.roll = { direction, isClimbing: true, progress: 0 };
    // The cube holds on to the block it climbs.
    this.carryWith(obstacle);
    return true;
  }

  private turn(roll: Roll, heldDirection: number | null): void {
    if (this.pushSpeed > 0) {
      roll.progress += this.pushSpeed;
      this.pushSpeed = Math.max(this.pushSpeed - PUSHED_SPEED_LOSS, this.rollSpeed);
    } else {
      this.turnByKey(roll, heldDirection);
    }
    if (roll.progress <= 0) {
      this.endTilt();
      this.stand();
    } else if (roll.progress >= ROLL_DONE) {
      this.finishRoll(roll, heldDirection);
    }
  }

  /** Past halfway the cube tips over by itself, before that it falls back. */
  private turnByKey(roll: Roll, heldDirection: number | null): void {
    const isGoingOn = heldDirection === roll.direction || roll.progress >= 0.5 - this.rollSpeed / 2;
    if (isGoingOn) {
      roll.progress += this.rollSpeed;
    } else {
      this.isBalancing ||= roll.progress >= LOWEST_BALANCE;
      roll.progress -= this.rollSpeed;
    }
    if (this.isBalancing && roll.progress > 0) {
      this.edgeTicks++;
      this.balanceTicks++;
    }
  }

  private endTilt(): void {
    this.roll = null;
    this.balanceTicks = 0;
    this.isBalancing = false;
  }

  private finishRoll(roll: Roll, heldDirection: number | null): void {
    const { direction, isClimbing } = roll;
    const { size } = this.box;
    if (isClimbing) {
      this.box.z += size;
    } else {
      const step = DIRECTION_STEPS[direction]!;
      this.box.x += step.x * size;
      this.box.y += step.y * size;
    }
    const extraProgress = roll.progress - 1;
    this.endTilt();
    if (this.pushSpeed > LOWEST_PUSHED_SPEED) {
      this.rollOn(direction, extraProgress);
      return;
    }
    this.pushSpeed = 0;
    const isHoldingOn = isClimbing && heldDirection === direction;
    const isAtTop = isHoldingOn && !this.world.findSolid(this.getNeighbor(direction, size));
    if ((isAtTop || (isHoldingOn && this.isMini)) && this.startRoll(direction)) {
      return;
    }
    this.isStanding = this.world.findGround(this.box, STANDING_DEPTH) !== null;
    this.stand();
  }

  /** A push goes on through the air until a wall too high to climb. */
  private rollOn(direction: number, progress: number): void {
    const isHigh = this.world.findGround(this.box, STANDING_DEPTH) === null;
    const isBlocked = this.world.findSolid(this.getNeighbor(direction, this.box.size)) !== null;
    this.isStanding = false;
    if ((isHigh && isBlocked) || !this.startRoll(direction)) {
      this.pushSpeed = 0;
      return;
    }
    this.roll!.progress = Math.max(progress, 0);
  }

  private getPushedByBumper(): void {
    for (const [name, direction] of BUMPER_SIDES) {
      const index = this.level.bumpers.findIndex((bumper, bumperIndex) => {
        return this.isTouchedBy(bumper.position, direction) && this.simulation.isSidePushing(bumperIndex, name);
      });
      if (index >= 0 && this.startRoll(direction)) {
        this.pushSpeed = PUSHED_ROLL_SPEED;
        return;
      }
    }
  }

  private isTouchedBy(bumper: Vector, direction: number): boolean {
    const step = DIRECTION_STEPS[direction]!;
    const { x, y, z, size } = this.box;
    const middle = size / 2;
    const distance = middle + 0.5;
    const acrossGap = Math.abs(x + middle - step.x * distance - (bumper.x + 0.5));
    const alongGap = Math.abs(y + middle - step.y * distance - (bumper.y + 0.5));
    return acrossGap < REACH && alongGap < REACH && Math.abs(z - bumper.z) < REACH;
  }

  private getPushedByPlatforms(): void {
    const pusher = this.world.findSolid(this.box);
    if (pusher?.kind !== "platform") {
      return;
    }
    const { position, lastMove } = this.simulation.platforms[pusher.index]!;
    const { size } = this.box;
    if (lastMove.x !== 0) {
      this.box.x = getPushedPlace(position.x, lastMove.x, size);
    } else if (lastMove.y !== 0) {
      this.box.y = getPushedPlace(position.y, lastMove.y, size);
    } else if (lastMove.z > 0) {
      this.box.z = position.z;
    }
    const isSqueezed = this.world.findSolid(this.box) !== null;
    if (isSqueezed && (lastMove.x !== 0 || lastMove.y !== 0 || lastMove.z !== 0)) {
      this.isLost = true;
      this.isCrushed = true;
    }
  }
}

function getPushedPlace(platform: number, move: number, size: number): number {
  if (move > 0) {
    return platform + 1;
  }
  return platform - size;
}
