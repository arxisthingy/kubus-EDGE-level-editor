/**
 * Purpose: roll one shadow cube the way its recorded key presses say, by the same rules as the player's cube.
 * State: the cube, which key is held, and how far the recording has been played.
 * Public API: ShadowMotion.
 *
 * It presses buttons too. Some official maps can only be finished because of that.
 */
import { KeyEventType } from "../level/levelTypes.ts";
import type { KeyEvent, Level, OtherCube } from "../level/levelTypes.ts";
import type { MapSimulation } from "./mapSimulation.ts";
import { PlayerMotion } from "./playerMotion.ts";
import { ButtonToucher } from "./touching.ts";

export class ShadowMotion {
  readonly cube: PlayerMotion;
  private readonly level: Level;
  private readonly simulation: MapSimulation;
  private readonly source: OtherCube;
  private readonly events: readonly KeyEvent[];
  private toucher = new ButtonToucher();
  private hasDisappeared = false;
  private isRunning = false;
  private time = 0;
  private nextEvent = 0;
  private heldDirection: number | null = null;

  constructor(level: Level, simulation: MapSimulation, source: OtherCube, original: ShadowMotion | null = null) {
    this.level = level;
    this.simulation = simulation;
    this.source = source;
    this.events = source.keyEvents;
    this.cube = original?.cube.clone(simulation) ?? new PlayerMotion(level, simulation, source.cubePosition);
  }

  clone(simulation: MapSimulation): ShadowMotion {
    const copy = new ShadowMotion(this.level, simulation, this.source, this);
    copy.toucher = this.toucher.clone();
    copy.hasDisappeared = this.hasDisappeared;
    copy.isRunning = this.isRunning;
    copy.time = this.time;
    copy.nextEvent = this.nextEvent;
    copy.heldDirection = this.heldDirection;
    return copy;
  }

  /** Equal for two moments that will go on the same way. */
  describeMoment(): string {
    if (!this.isRunning) {
      return "";
    }
    if (!this.isActive) {
      return "gone";
    }
    return String(this.time);
  }

  get isVisible(): boolean {
    return !this.hasDisappeared && !this.cube.isLost;
  }

  get isActive(): boolean {
    return this.isRunning && this.isVisible;
  }

  /** Only the first visit to the trigger counts. */
  start(): void {
    this.isRunning = true;
  }

  tick(): void {
    if (!this.isActive) {
      return;
    }
    this.readEvents();
    this.time++;
    this.cube.tick(this.heldDirection);
    if (this.cube.isResting) {
      this.toucher.touch(this.level, this.simulation, this.cube.box);
    } else {
      this.toucher.rollOff(this.simulation);
    }
  }

  private readEvents(): void {
    while (this.nextEvent < this.events.length && this.events[this.nextEvent]!.timeOffset <= this.time) {
      const event = this.events[this.nextEvent]!;
      this.nextEvent++;
      if (event.type === KeyEventType.Down) {
        this.heldDirection = event.direction;
      } else if (event.direction === this.heldDirection) {
        this.heldDirection = null;
      }
    }
    if (this.nextEvent >= this.events.length) {
      this.hasDisappeared = true;
    }
  }
}
