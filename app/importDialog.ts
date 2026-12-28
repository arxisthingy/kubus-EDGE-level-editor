/**
 * Purpose: let the user choose EdgeTool files or shared maps, see which maps are in them, and pick the ones to import.
 * State: the maps found in the chosen files, while the dialog is open.
 * Public API: askForImport, ImportAnswer, ImportTarget.
 */
import { repeatRun, unpackKeys } from "../src/simulation/runRecord.ts";
import { readImport } from "./apiClient.ts";
import type { FoundMap, InstallTarget } from "./apiClient.ts";
import { openDialog } from "./dialogs.ts";
import { getElement, getInput } from "./dom.ts";
import { describeRun } from "./runPanel.ts";

export type ImportTarget = InstallTarget | "none";
export type ImportAnswer = { maps: FoundMap[]; target: ImportTarget };

function countMaps(maps: readonly FoundMap[]): string {
  const ownedCount = maps.filter((map) => map.ownCopy?.isSame).length;
  if (maps.length === 1) {
    return ownedCount === 1 ? "1 level found, and you already have it." : "1 level found.";
  }
  if (ownedCount === 0) {
    return `${maps.length} levels found.`;
  }
  return `${maps.length} levels found. You already have ${ownedCount} of them.`;
}

function describeOwnCopy({ title, ownCopy }: FoundMap): string {
  if (!ownCopy) {
    return "";
  }
  if (!ownCopy.isSame) {
    return "You have a different level with this title. Yours is kept.";
  }
  const places: string[] = [];
  if (ownCopy.isOwn) {
    places.push("your levels");
  }
  if (ownCopy.isInGame) {
    places.push("EDGE");
  }
  const otherTitle = ownCopy.title === title ? "" : ` as ${ownCopy.title}`;
  return `Already in ${places.join(" and ")}${otherTitle}. Tick it to add it again.`;
}

/** Played again, because a stored time could be faked. */
function describeBest({ level, bestKeys }: FoundMap): string {
  if (bestKeys === null) {
    return "";
  }
  const run = repeatRun(level, unpackKeys(bestKeys));
  if (!run.isFinished) {
    return "The run that came with it does not reach the exit.";
  }
  return `Best run: ${describeRun(run)}.`;
}

function createPicture(bytes: Uint8Array): HTMLImageElement {
  const image = document.createElement("img");
  image.alt = "";
  image.width = 160;
  image.height = 100;
  image.src = URL.createObjectURL(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
  image.addEventListener("load", () => URL.revokeObjectURL(image.src), { once: true });
  return image;
}

function createChoice(map: FoundMap): HTMLLabelElement {
  const label = document.createElement("label");
  const input = document.createElement("input");
  input.type = "checkbox";
  input.checked = !map.ownCopy?.isSame;
  const title = document.createElement("span");
  title.textContent = map.title;
  label.append(input, title);
  for (const text of [describeOwnCopy(map), describeBest(map)].filter(Boolean)) {
    const note = document.createElement("small");
    note.textContent = text;
    title.append(note);
  }
  if (map.picture) {
    label.append(createPicture(map.picture));
  }
  return label;
}

function createNote(text: string): HTMLLIElement {
  const item = document.createElement("li");
  item.textContent = text;
  return item;
}

export async function askForImport(): Promise<ImportAnswer | null> {
  const dialog = getElement("import-dialog", HTMLDialogElement);
  const files = getElement("import-files", HTMLInputElement);
  const progress = getElement("import-progress", HTMLParagraphElement);
  const list = getElement("import-found", HTMLFieldSetElement);
  const notes = getElement("import-notes", HTMLUListElement);
  const button = getElement("import-button", HTMLButtonElement);
  let found: FoundMap[] = [];
  let readCount = 0;

  const listChosen = () => found.filter((_map, index) => list.querySelectorAll("input")[index]!.checked);
  const show = (maps: FoundMap[], lines: string[], text: string) => {
    found = maps;
    list.replaceChildren(...maps.map(createChoice));
    notes.replaceChildren(...lines.map(createNote));
    progress.textContent = text;
    button.disabled = listChosen().length === 0;
  };
  files.onchange = async () => {
    const chosen = [...files.files!];
    const read = ++readCount;
    show([], [], "");
    if (chosen.length === 0) {
      return;
    }
    progress.textContent = "Reading the files";
    try {
      const { maps, problems } = await readImport(chosen);
      // Other files may have been chosen meanwhile.
      if (read === readCount) {
        show(maps, [...problems, ...maps.flatMap((map) => map.notes.map((note) => `${map.title}: ${note}`))], countMaps(maps));
      }
    } catch (error) {
      if (read === readCount) {
        show([], [(error as Error).message], "The files could not be read.");
      }
    }
  };
  list.onchange = () => (button.disabled = listChosen().length === 0);
  files.value = "";
  show([], [], "");
  const answer = await openDialog(dialog);
  readCount++;
  if (answer !== "import") {
    return null;
  }
  const target = getInput(dialog.querySelector("form")!, "target").value as ImportTarget;
  return { maps: listChosen(), target };
}
