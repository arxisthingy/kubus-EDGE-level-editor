/**
 * Purpose: play a map so that any moment of it can be shown again.
 * State: owns the run and its input per tick. Maps have nothing random, so that is enough to repeat it.
 * Public API: RecordedRun.
 *
 * Doing something new after going back replaces what was done from there on.
 */
import type { ElementRef } from "../editor/elements.ts";
import type { Level } from "../level/levelTypes.ts";
import { PlayRun } from "./playRun.ts";
import type { Keys } from "./routeSearch.ts";

type Press = { tick: number; part: ElementRef; isStart: boolean };

export class RecordedRun {
  private readonly level: Level;
  private current: PlayRun;
  private keys: (number | null)[];
  private presses: Press[] = [];

  constructor(level: Level, keys: Keys = []) {
    this.level = level;
    this.current = new PlayRun(level);
    this.keys = [...keys];
  }

  get run(): PlayRun {
    return this.current;
  }

  get ticks(): number {
    return this.current.ticks;
  }

  /** Clicked parts are not included. */
  get doneKeys(): Keys {
    return this.keys.slice(0, this.ticks);
  }

  get hasPresses(): boolean {
    return this.presses.length > 0;
  }

  get recordedTicks(): number {
    return this.keys.length;
  }

  /** Without a key it repeats the recording, or lets the cube stand. */
  tick(key: number | null): void {
    const { ticks } = this.current;
    if (key !== null) {
      this.forgetFrom(ticks);
    }
    if (ticks >= this.keys.length && !this.current.isFinished) {
      this.keys.push(key);
    }
    this.repeatTick();
  }

  press(part: ElementRef, isStart: boolean): void {
    this.forgetFrom(this.ticks);
    this.presses.push({ tick: this.ticks, part, isStart });
    this.act(part, isStart);
  }

  seek(tick: number): void {
    if (tick < this.ticks) {
      this.current = new PlayRun(this.level);
      this.repeatPresses();
    }
    while (this.ticks < tick && !this.current.isFinished) {
      this.repeatTick();
    }
  }

  repeat(): RecordedRun {
    const copy = new RecordedRun(this.level, this.keys);
    copy.presses = [...this.presses];
    copy.repeatPresses();
    return copy;
  }

  private repeatTick(): void {
    this.current.tick(this.keys[this.ticks] ?? null);
    this.repeatPresses();
  }

  private repeatPresses(): void {
    for (const { tick, part, isStart } of this.presses) {
      if (tick === this.ticks) {
        this.act(part, isStart);
      }
    }
  }

  private forgetFrom(tick: number): void {
    this.keys.length = Math.min(this.keys.length, tick);
    this.presses = this.presses.filter((press) => press.tick <= tick);
  }

  private act(part: ElementRef, isStart: boolean): void {
    if (isStart) {
      this.current.simulation.startPart(part);
    } else {
      this.current.simulation.press(part);
    }
  }
}
