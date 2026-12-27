/**
 * Purpose: let the user keep a copy in the ready-made list under a name of their own, and take it out again.
 * State: owns the list of kept pieces. The files are kept by the local service.
 * Public API: OwnPieces.
 */
import { createMapName } from "../src/editor/mapNaming.ts";
import { MAX_PIECE_NAME_LENGTH } from "../src/editor/ownPiece.ts";
import { fetchPieces, removePiece, savePiece } from "./apiClient.ts";
import type { KeptPiece } from "./apiClient.ts";
import { askToConfirm } from "./dialogs.ts";
import { getElement } from "./dom.ts";
import type { PasteTool } from "./pasteTool.ts";

const OWN_NOTE = "A piece you kept.";

type Messages = { tell: (text: string) => void; fail: (text: string) => void };

export class OwnPieces {
  private readonly paster: PasteTool;
  private readonly messages: Messages;
  private readonly list = getElement("own-pieces", HTMLDivElement);
  private readonly keepForm = getElement("piece-keep", HTMLFormElement);
  private readonly nameInput = getElement("piece-name", HTMLInputElement);
  private readonly removeButton = getElement("piece-remove", HTMLButtonElement);
  private pieces: KeptPiece[] = [];

  constructor(paster: PasteTool, messages: Messages) {
    this.paster = paster;
    this.messages = messages;
    this.nameInput.maxLength = MAX_PIECE_NAME_LENGTH;
    this.keepForm.addEventListener("submit", (event) => {
      event.preventDefault();
      void this.run(() => this.keep());
    });
    this.removeButton.addEventListener("click", () => void this.run(() => this.remove()));
    void this.run(() => this.load());
  }

  update(): void {
    const { shown } = this.paster;
    this.keepForm.hidden = shown?.source !== "copy";
    this.removeButton.hidden = !this.findShown();
  }

  private findShown(): KeptPiece | undefined {
    const { shown } = this.paster;
    return this.pieces.find(({ id }) => id === shown?.source);
  }

  private async run(action: () => Promise<void>): Promise<void> {
    try {
      await action();
    } catch (error) {
      console.error(error);
      this.messages.fail((error as Error).message);
    }
  }

  private async load(): Promise<void> {
    const { pieces, problems } = await fetchPieces();
    this.pieces = pieces;
    this.showList();
    if (problems.length > 0) {
      this.messages.fail(`Some pieces you kept could not be read. ${problems.join(" ")}`);
    }
  }

  private async keep(): Promise<void> {
    const { held } = this.paster;
    const name = this.nameInput.value.trim();
    if (!held || name === "") {
      return;
    }
    await savePiece(createMapName(name, this.pieces.map(({ id }) => id)), { name, clip: held });
    this.nameInput.value = "";
    this.nameInput.blur();
    await this.load();
    this.messages.tell(`${name} is now in Ready-made.`);
  }

  private async remove(): Promise<void> {
    const piece = this.findShown();
    if (!piece) {
      return;
    }
    const isSure = await askToConfirm({
      heading: `Remove ${piece.name}?`,
      text: "It is deleted from Ready-made. Copies that are already in your levels stay.",
      button: "Remove",
    });
    if (!isSure) {
      return;
    }
    await removePiece(piece.id);
    this.paster.stop();
    await this.load();
    this.messages.tell(`${piece.name} was removed from Ready-made.`);
  }

  private showList(): void {
    const buttons = this.pieces.map(({ id, name, clip }) => {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = name;
      button.title = OWN_NOTE;
      button.addEventListener("click", () => this.paster.start({ source: id, name, note: OWN_NOTE, clip }));
      return button;
    });
    this.list.replaceChildren(...buttons);
  }
}
