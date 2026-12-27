/**
 * Purpose: move one platform along its stops, tick for tick as the game does.
 * State: where the platform is, how far the last tick moved it, and what it does next. position and lastMove are updated in place.
 * Public API: PlatformMotion.
 */
import { getStopAfter } from "../editor/platformPath.ts";
import { isSameCell } from "../editor/mapCells.ts";
import type { MovingPlatform, Vector } from "../level/levelTypes.ts";

const WHOLE_PATH = 0;

export class PlatformMotion {
  readonly position: Vector;
  readonly lastMove: Vector = { x: 0, y: 0, z: 0 };
  /** The earlier stop while between two. */
  reachedStop = 0;
  private readonly platform: MovingPlatform;
  private isActive: boolean;
  /** Only a button that undoes its press sends a platform back. */
  private isGoingBack = false;
  private stopsLeft = Infinity;
  private waitLeft: number;
  /** How much of the way to the next stop the coming tick covers. */
  private elapsed = 1;

  constructor(platform: MovingPlatform) {
    this.platform = platform;
    this.position = { ...platform.waypoints[0]!.position };
    this.waitLeft = platform.waypoints[0]!.pauseTime;
    this.isActive = platform.autoStart !== 0;
  }

  get isMoving(): boolean {
    return this.isActive && this.stopsLeft > 0;
  }

  /** 0 means the whole path. A looping path never ends. */
  start(stopCount: number): void {
    this.isActive = true;
    if (this.isGoingBack) {
      this.goForward();
    } else if (stopCount === WHOLE_PATH) {
      this.stopsLeft = Infinity;
    } else if (this.stopsLeft === Infinity) {
      this.stopsLeft = stopCount;
    } else {
      this.stopsLeft += stopCount;
    }
  }

  resume(): void {
    this.isActive ||= this.reachedStop < this.platform.waypoints.length - 1;
    if (this.isGoingBack) {
      this.goForward();
    }
  }

  sendBack(): void {
    this.isActive ||= this.reachedStop > 0;
    this.isGoingBack ||= this.isActive;
    this.stopsLeft = Infinity;
  }

  get isAtRest(): boolean {
    const { x, y, z } = this.lastMove;
    return !this.isMoving && x === 0 && y === 0 && z === 0;
  }

  get isUntouched(): boolean {
    return !this.isActive && this.reachedStop === 0;
  }

  clone(): PlatformMotion {
    const copy = new PlatformMotion(this.platform);
    Object.assign(copy.position, this.position);
    Object.assign(copy.lastMove, this.lastMove);
    copy.reachedStop = this.reachedStop;
    copy.isActive = this.isActive;
    copy.isGoingBack = this.isGoingBack;
    copy.stopsLeft = this.stopsLeft;
    copy.waitLeft = this.waitLeft;
    copy.elapsed = this.elapsed;
    return copy;
  }

  /** Equal for two platforms that will do the same from now on. */
  describeMoment(): string {
    return `${this.reachedStop}.${this.waitLeft}.${this.elapsed}.${this.stopsLeft}.${this.isActive}.${this.isGoingBack}`;
  }

  tick(): void {
    const { x, y, z } = this.position;
    if (this.isMoving) {
      this.advance();
    }
    this.lastMove.x = this.position.x - x;
    this.lastMove.y = this.position.y - y;
    this.lastMove.z = this.position.z - z;
  }

  private goForward(): void {
    this.isGoingBack = false;
    this.stopsLeft = Infinity;
  }

  private advance(): void {
    if (this.waitLeft > 0) {
      this.wait();
      return;
    }
    const nextStop = getStopAfter(this.platform, this.reachedStop);
    const { position, travelTime } = this.platform.waypoints[nextStop]!;
    // With no travel time the platform never leaves, unless the stop is in the same place.
    if (travelTime > 0) {
      this.place(nextStop, this.elapsed / travelTime);
    }
    if (this.isGoingBack) {
      this.elapsed = Math.max(this.elapsed - 1, 0);
      if (isSameCell(this.position, this.platform.waypoints[this.reachedStop]!.position)) {
        this.arriveBack();
      }
      return;
    }
    if (this.elapsed < travelTime) {
      this.elapsed++;
    }
    if (isSameCell(this.position, position)) {
      this.arrive(nextStop);
    }
  }

  private wait(): void {
    this.waitLeft--;
    if (this.waitLeft > 0) {
      return;
    }
    if (this.isGoingBack) {
      this.leaveBack();
      return;
    }
    this.elapsed = 1;
    const next = this.platform.waypoints[this.reachedStop + 1];
    // The game skips a stop in the same place, including its wait.
    if (next && isSameCell(this.position, next.position)) {
      this.reachedStop++;
    }
  }

  private leaveBack(): void {
    const { waypoints } = this.platform;
    if (!isSameCell(this.position, waypoints[this.reachedStop]!.position)) {
      this.elapsed = waypoints[this.reachedStop + 1]!.travelTime;
      return;
    }
    if (this.reachedStop === 0) {
      this.elapsed = 1;
      return;
    }
    this.elapsed = waypoints[this.reachedStop]!.travelTime;
    this.reachedStop--;
  }

  private place(nextStop: number, progress: number): void {
    const start = this.platform.waypoints[this.reachedStop]!.position;
    const end = this.platform.waypoints[nextStop]!.position;
    this.position.x = start.x + (end.x - start.x) * progress;
    this.position.y = start.y + (end.y - start.y) * progress;
    this.position.z = start.z + (end.z - start.z) * progress;
  }

  private arrive(stop: number): void {
    const { waypoints, loopStartIndex } = this.platform;
    this.stopsLeft--;
    this.reachedStop = stop;
    this.waitLeft = waypoints[stop]!.pauseTime;
    this.elapsed = 1;
    const isAtEnd = stop === waypoints.length - 1;
    if (isAtEnd && (loopStartIndex === 0 || this.stopsLeft === 0)) {
      this.isActive = false;
    }
  }

  private arriveBack(): void {
    const { pauseTime, travelTime } = this.platform.waypoints[this.reachedStop]!;
    this.waitLeft = pauseTime;
    if (this.reachedStop > 0) {
      this.elapsed = travelTime - 1;
      this.reachedStop--;
      return;
    }
    this.elapsed = 1;
    this.isActive = false;
    this.isGoingBack = false;
  }
}
