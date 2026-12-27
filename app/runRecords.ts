/**
 * Purpose: keep the best run and the places where the cube was lost, for the map that is open.
 * State: owns that record. It is written down as soon as the map has a file.
 * Public API: RunRecords.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import type { Vector } from "../src/level/levelTypes.ts";
import { addLoss, EMPTY_RECORD, getFinalSeconds, repeatRun, unpackKeys } from "../src/simulation/runRecord.ts";
import type { BestRun, Loss, MapRecord, RepeatedRun } from "../src/simulation/runRecord.ts";
import { fetchRecord, saveRecord } from "./apiClient.ts";

/** Dragging changes the map many times a second. */
const RECHECK_MILLISECONDS = 300;

export class RunRecords {
  private readonly session: EditorSession;
  private readonly showFailure: (message: string) => void;
  private readonly listeners = new Set<() => void>();
  private record: MapRecord = EMPTY_RECORD;
  /** The best run repeated on the current map. */
  private repeated: RepeatedRun | null = null;
  private name = "";
  private checkedBytes: Uint8Array | null = null;
  private hasUnwritten = false;
  private timer = 0;

  constructor(session: EditorSession, showFailure: (message: string) => void) {
    this.session = session;
    this.showFailure = showFailure;
    session.onChange(() => this.followMap());
  }

  get best(): BestRun | null {
    return this.record.best;
  }

  get losses(): readonly Loss[] {
    return this.record.losses;
  }

  /** Null when it no longer reaches the exit. */
  get usableRun(): RepeatedRun | null {
    this.recheck();
    if (this.repeated?.isFinished) {
      return this.repeated;
    }
    return null;
  }

  onChange(listener: () => void): void {
    this.listeners.add(listener);
  }

  /** Returns the seconds gained, or null for the first run. */
  offerRun(keys: string): number | null {
    const offered = repeatRun(this.session.level, unpackKeys(keys));
    const known = this.usableRun;
    const gain = known && getFinalSeconds(known) - getFinalSeconds(offered);
    if (gain === null || gain > 0) {
      this.repeated = offered;
      this.change({ ...this.record, best: { keys, isShared: false } });
    }
    return gain;
  }

  addLoss(cell: Vector): void {
    this.change({ ...this.record, losses: addLoss(this.record.losses, cell) });
  }

  forgetBest(): void {
    this.repeated = null;
    this.change({ ...this.record, best: null });
  }

  forgetLosses(): void {
    this.change({ ...this.record, losses: [] });
  }

  private change(record: MapRecord): void {
    this.record = record;
    this.hasUnwritten = true;
    void this.write();
    this.notify();
  }

  private followMap(): void {
    if (this.session.name !== this.name) {
      this.name = this.session.name;
      this.take(EMPTY_RECORD);
      void this.load(this.name);
      return;
    }
    void this.write();
    if (this.session.bytes !== this.checkedBytes) {
      clearTimeout(this.timer);
      this.timer = window.setTimeout(() => this.notify(), RECHECK_MILLISECONDS);
    }
  }

  private async load(name: string): Promise<void> {
    if (!this.session.hasFile) {
      return;
    }
    try {
      const record = await fetchRecord(name);
      // The map or the run may have changed meanwhile.
      if (name === this.name && !this.hasUnwritten) {
        this.take(record);
      }
    } catch (error) {
      console.error(error);
      this.showFailure(`The runs of this level could not be read: ${(error as Error).message}`);
    }
  }

  private take(record: MapRecord): void {
    this.record = record;
    this.hasUnwritten = false;
    this.checkedBytes = null;
    this.notify();
  }

  private recheck(): void {
    const { bytes, level } = this.session;
    if (this.checkedBytes === bytes) {
      return;
    }
    this.checkedBytes = bytes;
    this.repeated = this.record.best && repeatRun(level, unpackKeys(this.record.best.keys));
  }

  private async write(): Promise<void> {
    if (!this.hasUnwritten || !this.session.hasFile) {
      return;
    }
    this.hasUnwritten = false;
    try {
      await saveRecord(this.name, this.record);
    } catch (error) {
      console.error(error);
      this.showFailure(`Your run could not be kept: ${(error as Error).message}`);
    }
  }

  private notify(): void {
    this.listeners.forEach((listener) => listener());
  }
}
