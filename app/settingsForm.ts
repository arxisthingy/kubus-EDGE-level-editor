/**
 * Purpose: show and change the map's title, size, look, music and rank times.
 * State: none. The map lives in EditorSession.
 * Public API: connectSettingsForm, readSize, limitSizeFields.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { getStartLens, getStartZoom, setStartCamera, ZOOM_OPTIONS } from "../src/editor/gameCamera.ts";
import { MAX_MAP_HEIGHT, MAX_MAP_SIDE, MIN_MAP_HEIGHT, MIN_MAP_SIDE, resizeMap } from "../src/editor/mapEditing.ts";
import type { Level, LevelSize } from "../src/level/levelTypes.ts";
import { getElement, getInput } from "./dom.ts";

/** In the order of the game's music files. */
const MUSIC_TITLES = [
  "Title", "Eternity", "Quiet", "Pad", "Jingle", "Tec", "Kakkoi", "Dark", "Squadron", "8bits", "Pixel", "Jupiter", "Shame",
  "Debrief", "Space", "Voyage geometrique", "Mzone", "R2", "Mystery cube", "Duty", "Perfect cell", "Fun", "LOL", "Lost way",
  "Wall street",
];

export function limitSizeFields(form: HTMLFormElement): void {
  const limits = { width: [MIN_MAP_SIDE, MAX_MAP_SIDE], length: [MIN_MAP_SIDE, MAX_MAP_SIDE], height: [MIN_MAP_HEIGHT, MAX_MAP_HEIGHT] };
  for (const [name, [minimum, maximum]] of Object.entries(limits)) {
    const input = getInput(form, name) as HTMLInputElement;
    input.min = String(minimum);
    input.max = String(maximum);
  }
}

export function readSize(form: HTMLFormElement): LevelSize {
  const readNumber = (name: string) => Number(getInput(form, name).value);
  return { width: readNumber("width"), length: readNumber("length"), height: readNumber("height") };
}

function getRankInputs(form: HTMLFormElement): HTMLInputElement[] {
  return [...form.querySelectorAll<HTMLInputElement>('input[name="rank"]')];
}

/** Keeps an unknown zoom visible. */
function showZoom(select: HTMLSelectElement, level: Level): void {
  const value = String(getStartZoom(level));
  const isKnown = [...select.options].some((option) => option.value === value);
  if (!isKnown) {
    select.append(new Option(value, value));
  }
  select.value = value;
}

function showSettings(form: HTMLFormElement, level: Level): void {
  getInput(form, "title").value = level.title;
  getInput(form, "width").value = String(level.size.width);
  getInput(form, "length").value = String(level.size.length);
  getInput(form, "height").value = String(level.size.height);
  getInput(form, "theme").value = String(level.theme);
  getInput(form, "music").value = String(level.music);
  showZoom(getInput(form, "zoom") as HTMLSelectElement, level);
  getInput(form, "lens").value = String(getStartLens(level));
  getRankInputs(form).forEach((input, index) => {
    input.value = String(level.timeThresholds[index]);
  });
}

function applySettings(form: HTMLFormElement, level: Level): void {
  const size = readSize(form);
  const hasNewSize = size.width !== level.size.width || size.length !== level.size.length || size.height !== level.size.height;
  if (hasNewSize) {
    resizeMap(level, size);
  }
  level.title = getInput(form, "title").value.trim();
  level.theme = Number(getInput(form, "theme").value);
  level.music = Number(getInput(form, "music").value);
  setStartCamera(level, Number(getInput(form, "zoom").value), Number(getInput(form, "lens").value));
  level.timeThresholds = getRankInputs(form).map((input) => Number(input.value));
}

export function connectSettingsForm(session: EditorSession): void {
  const form = getElement("settings", HTMLFormElement);
  const musicSelect = getInput(form, "music") as HTMLSelectElement;
  musicSelect.append(...MUSIC_TITLES.map((title, index) => new Option(title, String(index))));
  const zoomSelect = getInput(form, "zoom") as HTMLSelectElement;
  zoomSelect.append(...ZOOM_OPTIONS.map(([value, label]) => new Option(label, String(value))));
  limitSizeFields(form);
  session.onChange(() => showSettings(form, session.level));
  form.addEventListener("submit", (event) => event.preventDefault());
  form.addEventListener("change", () => {
    if (form.reportValidity()) {
      session.edit((level) => applySettings(form, level));
      showSettings(form, session.level);
    }
  });
}
