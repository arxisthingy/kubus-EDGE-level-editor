/**
 * Purpose: hold the map being edited, with undo, redo and unsaved changes.
 * State: owns the open map and its history. Other modules change the map through edit.
 * Public API: EditorSession.
 */
import { readLevel } from "../level/levelReader.ts";
import type { Level } from "../level/levelTypes.ts";
import { writeLevel } from "../level/levelWriter.ts";
import { keepCameraPairs } from "./cameraZones.ts";
import { keepGroups } from "./platformShape.ts";
import { keepTrails } from "./platformTrail.ts";

const MAX_UNDO_STEPS = 200;

type Listener = () => void;

function hasSameBytes(first: Uint8Array, second: Uint8Array): boolean {
  return first.length === second.length && first.every((byte, index) => byte === second[index]);
}

export class EditorSession {
  private currentName: string;
  private currentLevel: Level;
  // Level files are small and cover every field, so history stores those.
  private currentBytes: Uint8Array;
  private savedBytes: Uint8Array | null;
  private undoSteps: Uint8Array[] = [];
  private redoSteps: Uint8Array[] = [];
  private lastStroke: object | null = null;
  private readonly listeners = new Set<Listener>();

  constructor(name: string, level: Level, isSaved: boolean) {
    this.currentName = name;
    this.currentLevel = level;
    this.currentBytes = writeLevel(level);
    this.savedBytes = null;
    if (isSaved) {
      this.savedBytes = this.currentBytes;
    }
  }

  get name(): string {
    return this.currentName;
  }

  get level(): Readonly<Level> {
    return this.currentLevel;
  }

  get bytes(): Uint8Array {
    return this.currentBytes;
  }

  get hasUnsavedChanges(): boolean {
    return !this.savedBytes || !hasSameBytes(this.savedBytes, this.currentBytes);
  }

  get hasFile(): boolean {
    return this.savedBytes !== null;
  }

  get canUndo(): boolean {
    return this.undoSteps.length > 0;
  }

  get canRedo(): boolean {
    return this.redoSteps.length > 0;
  }

  onChange(listener: Listener): void {
    this.listeners.add(listener);
  }

  refresh(): void {
    this.notify();
  }

  open(name: string, level: Level, isSaved: boolean): void {
    this.currentName = name;
    this.currentLevel = level;
    this.currentBytes = writeLevel(level);
    this.savedBytes = null;
    if (isSaved) {
      this.savedBytes = this.currentBytes;
    }
    this.undoSteps = [];
    this.redoSteps = [];
    this.lastStroke = null;
    this.notify();
  }

  /** Undone when it fails or does not fit the format. Edits with the same stroke undo together. */
  edit(change: (level: Level) => void, stroke: object | null = null): void {
    const draft = readLevel(this.currentBytes);
    keepCameraPairs(draft, () => keepTrails(draft, () => keepGroups(draft, change)));
    const draftBytes = writeLevel(draft);
    if (hasSameBytes(draftBytes, this.currentBytes)) {
      return;
    }
    if (!stroke || stroke !== this.lastStroke) {
      this.addUndoStep();
    }
    this.lastStroke = stroke;
    this.redoSteps = [];
    this.currentLevel = draft;
    this.currentBytes = draftBytes;
    this.notify();
  }

  private addUndoStep(): void {
    this.undoSteps.push(this.currentBytes);
    if (this.undoSteps.length > MAX_UNDO_STEPS) {
      this.undoSteps.shift();
    }
  }

  undo(): void {
    this.moveThroughHistory(this.undoSteps, this.redoSteps);
  }

  redo(): void {
    this.moveThroughHistory(this.redoSteps, this.undoSteps);
  }

  /** Takes the saved bytes, because the map can change during a save. */
  markSaved(savedBytes: Uint8Array): void {
    this.savedBytes = savedBytes;
    this.notify();
  }

  private moveThroughHistory(source: Uint8Array[], target: Uint8Array[]): void {
    const bytes = source.pop();
    if (!bytes) {
      return;
    }
    this.lastStroke = null;
    target.push(this.currentBytes);
    this.currentBytes = bytes;
    this.currentLevel = readLevel(bytes);
    this.notify();
  }

  private notify(): void {
    for (const listener of this.listeners) {
      listener();
    }
  }
}
