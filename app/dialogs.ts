/**
 * Purpose: ask the user for a new map, a map to open, or a confirmation.
 * State: none.
 * Public API: askForNewMap, askForMap, askToConfirm, openDialog.
 */
import type { NewMapFloor } from "../src/editor/mapEditing.ts";
import type { LevelSize } from "../src/level/levelTypes.ts";
import { fetchMaps, fetchOfficialMaps } from "./apiClient.ts";
import { getElement, getInput } from "./dom.ts";
import { limitSizeFields, readSize } from "./settingsForm.ts";

const CANCELED = "cancel";

export type NewMapAnswer = { title: string; size: LevelSize; floor: NewMapFloor };
export type MapSource = "own" | "official";
export type MapChoice = { source: MapSource; name: string };
export type Confirmation = { heading: string; text: string; button: string };

/** Resolves with CANCELED when closed with Escape. */
export function openDialog(dialog: HTMLDialogElement): Promise<string> {
  dialog.returnValue = CANCELED;
  // Not a submit button, because Enter in a text field presses the first one.
  dialog.querySelector<HTMLButtonElement>("button.cancel")!.onclick = () => dialog.close(CANCELED);
  dialog.showModal();
  return new Promise((resolve) => {
    dialog.addEventListener("close", () => resolve(dialog.returnValue), { once: true });
  });
}

function getChosen(form: HTMLFormElement, name: string): string {
  return (form.elements.namedItem(name) as RadioNodeList).value;
}

export async function askForNewMap(): Promise<NewMapAnswer | null> {
  const dialog = getElement("new-dialog", HTMLDialogElement);
  const form = dialog.querySelector("form")!;
  getInput(form, "title").value = "";
  limitSizeFields(form);
  const answer = await openDialog(dialog);
  if (answer !== "create") {
    return null;
  }
  return { title: getInput(form, "title").value.trim(), size: readSize(form), floor: getChosen(form, "floor") as NewMapFloor };
}

const SECTION_NAMES: Record<string, string> = { standard: "Standard", bonus: "Bonus", extended: "Extended" };
const EMPTY_LISTS: Record<MapSource, string> = {
  own: "No saved levels yet. Create one with New, then save it.",
  official: "The game's levels were not found.",
};
const SOURCE_NOTES: Record<MapSource, string> = {
  own: "",
  official: "Opens a copy that you save as a new level. The game's own level stays as it is.",
};

type ListedMap = { name: string; title: string; section?: string };

function listMaps(source: MapSource): Promise<ListedMap[]> {
  if (source === "official") {
    return fetchOfficialMaps();
  }
  return fetchMaps().then(({ maps }) => maps);
}

function createMapButtons(maps: readonly ListedMap[]): HTMLElement[] {
  let section: string | undefined;
  return maps.flatMap((map) => {
    const button = document.createElement("button");
    button.type = "submit";
    button.value = map.name;
    button.textContent = map.title || map.name;
    if (map.section === section) {
      return [button];
    }
    section = map.section;
    const heading = document.createElement("h3");
    heading.textContent = SECTION_NAMES[section ?? ""] ?? section ?? "";
    return [heading, button];
  });
}

export async function askForMap(): Promise<MapChoice | null> {
  const dialog = getElement("open-dialog", HTMLDialogElement);
  const form = dialog.querySelector("form")!;
  const list = getElement("map-list", HTMLDivElement);
  const search = getElement("map-search", HTMLInputElement);
  let maps: ListedMap[] = [];
  const getSource = () => getChosen(form, "source") as MapSource;
  const showMaps = () => {
    const words = search.value.trim().toLowerCase();
    const shown = maps.filter((map) => (map.title || map.name).toLowerCase().includes(words));
    list.replaceChildren(...createMapButtons(shown));
    if (shown.length === 0) {
      list.textContent = EMPTY_LISTS[getSource()];
    }
    if (shown.length === 0 && words !== "") {
      list.textContent = "No level has this title.";
    }
  };
  const load = async () => {
    const source = getSource();
    getElement("open-note", HTMLParagraphElement).textContent = SOURCE_NOTES[source];
    list.textContent = "Reading the levels";
    try {
      const listed = await listMaps(source);
      if (source === getSource()) {
        maps = listed;
        showMaps();
      }
    } catch (error) {
      maps = [];
      list.textContent = (error as Error).message;
    }
  };
  form.querySelectorAll<HTMLInputElement>('input[name="source"]').forEach((input) => (input.onchange = () => void load()));
  search.oninput = showMaps;
  // Enter would open the first map.
  search.onkeydown = (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
    }
  };
  search.value = "";
  form.querySelector<HTMLInputElement>('input[name="source"][value="own"]')!.checked = true;
  void load();
  const name = await openDialog(dialog);
  if (name === CANCELED) {
    return null;
  }
  return { source: getSource(), name };
}

export async function askToConfirm(confirmation: Confirmation): Promise<boolean> {
  getElement("confirm-heading", HTMLHeadingElement).textContent = confirmation.heading;
  getElement("confirm-text", HTMLParagraphElement).textContent = confirmation.text;
  getElement("confirm-button", HTMLButtonElement).textContent = confirmation.button;
  return (await openDialog(getElement("confirm-dialog", HTMLDialogElement))) === "confirm";
}
