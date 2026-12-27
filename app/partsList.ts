/**
 * Purpose: list the map's parts and let the user choose one.
 * State: which lists the user opened, and the checkpoint being dragged. The page is only rebuilt when the parts change.
 * Public API: PartsList.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { ELEMENT_KINDS, getElementName } from "../src/editor/elements.ts";
import type { ElementKind, ElementRef } from "../src/editor/elements.ts";
import { summarizeElement } from "../src/editor/elementSummary.ts";
import { listParts } from "../src/editor/platformTrail.ts";
import type { Level } from "../src/level/levelTypes.ts";
import { getElement } from "./dom.ts";
import { createInfoButton } from "./infoPopup.ts";
import { RowDragging } from "./rowDragging.ts";

const KIND_NAMES: Record<ElementKind, string> = {
  platform: "Platforms",
  falling: "Falling platforms",
  button: "Buttons",
  bumper: "Bumpers",
  checkpoint: "Checkpoints",
  resizer: "Resizers",
  camera: "Camera zones",
  shadow: "Shadow cubes",
};

const ORDER_HINT = "The game only counts a checkpoint that comes after the last one reached.";

type Row = { ref: ElementRef; name: string; summary: string };

export class PartsList {
  private readonly list = getElement("parts", HTMLDivElement);
  private readonly choose: (element: ElementRef) => void;
  private readonly dragging: RowDragging;
  private readonly openKinds = new Set<ElementKind>();
  private shown = "";

  constructor(session: EditorSession, choose: (element: ElementRef) => void, moveCheckpoint: (from: number, to: number) => void) {
    this.choose = choose;
    this.dragging = new RowDragging(moveCheckpoint);
    session.onChange(() => this.update(session.level));
  }

  private update(level: Level): void {
    const kinds = ELEMENT_KINDS.map((kind) => ({ kind, rows: this.describeRows(level, kind) })).filter(({ rows }) => rows.length > 0);
    const shown = JSON.stringify(kinds);
    if (shown === this.shown) {
      return;
    }
    this.shown = shown;
    this.list.replaceChildren(...kinds.map(({ kind, rows }) => this.buildKind(kind, rows)));
    if (kinds.length === 0) {
      this.list.textContent = "Platforms, buttons and other parts you add are listed here.";
    }
  }

  private describeRows(level: Level, kind: ElementKind): Row[] {
    return listParts(level, kind).map((ref, place) => ({ ref, name: getElementName({ kind, index: place }), summary: summarizeElement(level, ref) }));
  }

  private buildKind(kind: ElementKind, rows: readonly Row[]): HTMLDetailsElement {
    const details = document.createElement("details");
    details.open = this.openKinds.has(kind);
    details.addEventListener("toggle", () => {
      if (details.open) {
        this.openKinds.add(kind);
      } else {
        this.openKinds.delete(kind);
      }
    });
    const summary = document.createElement("summary");
    const count = document.createElement("span");
    count.textContent = String(rows.length);
    summary.append(KIND_NAMES[kind], count);
    details.append(summary);
    const buttons = rows.map((row) => this.buildRow(row));
    if (kind === "checkpoint" && rows.length > 1) {
      const hint = document.createElement("p");
      hint.className = "heading-row";
      hint.append("Drag to change the order", createInfoButton("the order", ORDER_HINT));
      details.append(hint);
      this.dragging.connect(buttons);
    }
    details.append(...buttons);
    return details;
  }

  private buildRow({ ref, name, summary }: Row): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    const note = document.createElement("small");
    note.textContent = summary;
    button.append(name, note);
    button.addEventListener("click", () => this.choose(ref));
    return button;
  }
}
