/**
 * Purpose: create, open, import, save, share, install and remove maps from the page.
 * State: whether the open map already has a file.
 * Public API: MapFiles, ShareSource.
 */
import type { EditorSession } from "../src/editor/editorSession.ts";
import { createNewMap } from "../src/editor/mapEditing.ts";
import { createMapName } from "../src/editor/mapNaming.ts";
import { writeLevel } from "../src/level/levelWriter.ts";
import { SHARED_MAP_EXTENSION, writeSharedMap } from "../src/share/sharedMap.ts";
import { fetchMap, fetchMaps, fetchOfficialMap, installSavedMap, saveMap, saveRecord, uninstallMap } from "./apiClient.ts";
import type { FoundMap, InstallTarget } from "./apiClient.ts";
import { askForMap, askForNewMap, askToConfirm } from "./dialogs.ts";
import { askForImport } from "./importDialog.ts";
import type { ImportTarget } from "./importDialog.ts";
import type { InstallPanel } from "./installPanel.ts";
import { saveFile } from "./pageService.ts";

const UNSAVED_WARNING = {
  heading: "Discard your changes?",
  text: "This level has changes that are not saved.",
  button: "Discard changes",
};
const STEAM_WARNING = {
  heading: "Install in EDGE?",
  text: "This adds to the bonus levels of your Steam version of the game. The game's own levels are not changed.",
  button: "Install in EDGE",
};
const TARGET_NAMES: Record<InstallTarget, string> = { steam: "EDGE", copy: "the test copy" };

export type ShareSource = { takePicture: () => Promise<Uint8Array>; getBestKeys: () => string | null };

function describeImport(addedCount: number, chosenCount: number): string {
  if (chosenCount === 1 && addedCount === 1) {
    return "The level was added to your levels.";
  }
  return `${addedCount} of ${chosenCount} levels were added to your levels.`;
}

export class MapFiles {
  private readonly session: EditorSession;
  private readonly installs: InstallPanel;
  private readonly showProgress: (text: string) => void;
  private hasFile: boolean;

  constructor(session: EditorSession, installs: InstallPanel, hasFile: boolean, showProgress: (text: string) => void) {
    this.session = session;
    this.installs = installs;
    this.hasFile = hasFile;
    this.showProgress = showProgress;
  }

  /** Actions return the message to show, or null when canceled. */
  async create(): Promise<string | null> {
    if (!(await this.mayLeaveMap())) {
      return null;
    }
    const answer = await askForNewMap();
    if (!answer) {
      return null;
    }
    const { maps, freeLevelId } = await fetchMaps();
    const name = createMapName(answer.title, maps.map((map) => map.name));
    this.session.open(name, createNewMap(freeLevelId, answer.title, answer.size, answer.floor), false);
    this.hasFile = false;
    return "New level created. Save it to keep it.";
  }

  async open(): Promise<string | null> {
    if (!(await this.mayLeaveMap())) {
      return null;
    }
    const choice = await askForMap();
    if (!choice) {
      return null;
    }
    if (choice.source === "official") {
      return this.openCopy(choice.name);
    }
    await this.openSaved(choice.name);
    return `Opened ${this.session.level.title}.`;
  }

  /** Always makes new files, so nothing is replaced. */
  async import(): Promise<string | null> {
    const answer = await askForImport();
    if (!answer || (answer.target === "steam" && !(await askToConfirm(STEAM_WARNING)))) {
      return null;
    }
    const added: string[] = [];
    const failures: string[] = [];
    for (const [index, map] of answer.maps.entries()) {
      this.showProgress(`Adding ${index + 1} of ${answer.maps.length}: ${map.title}. Keep Kubus open and EDGE closed.`);
      try {
        added.push(await this.addImported(map));
        await this.installImported(added.at(-1)!, answer.target);
      } catch (error) {
        failures.push(`${map.title}: ${(error as Error).message}`);
      }
    }
    await this.installs.refresh();
    if (added[0] && !this.session.hasUnsavedChanges) {
      await this.openSaved(added[0]);
    }
    const report = `${describeImport(added.length, answer.maps.length)} ${failures.join(" ")}`.trim();
    if (failures.length > 0) {
      throw new Error(report);
    }
    return report;
  }

  /** Includes unsaved changes. */
  async share({ takePicture, getBestKeys }: ShareSource): Promise<string | null> {
    const { level, name } = this.session;
    const bestKeys = getBestKeys();
    const text = writeSharedMap({ level, picture: await takePicture(), bestKeys });
    if (!(await saveFile(name + SHARED_MAP_EXTENSION, text))) {
      return null;
    }
    const place = "The level was saved as a .kubus file. Others can open it with Import.";
    if (bestKeys === null) {
      return `${place} It has no best run yet.`;
    }
    return place;
  }

  private async addImported({ title, level, bestKeys }: FoundMap): Promise<string> {
    const { maps, freeLevelId } = await fetchMaps();
    const name = createMapName(title, maps.map((map) => map.name));
    await saveMap(name, writeLevel({ ...level, id: freeLevelId, title }), false);
    if (bestKeys !== null) {
      await saveRecord(name, { best: { keys: bestKeys, isShared: true }, losses: [] });
    }
    return name;
  }

  private async installImported(name: string, target: ImportTarget): Promise<void> {
    if (target !== "none") {
      await installSavedMap(name, target);
    }
  }

  private async openSaved(name: string): Promise<void> {
    this.session.open(name, await fetchMap(name), true);
    this.hasFile = true;
  }

  private async openCopy(officialName: string): Promise<string> {
    const [original, { maps, freeLevelId }] = await Promise.all([fetchOfficialMap(officialName), fetchMaps()]);
    const title = `${original.title} copy`;
    const name = createMapName(title, maps.map((map) => map.name));
    this.session.open(name, { ...original, id: freeLevelId, title }, false);
    this.hasFile = false;
    return `Opened a copy of ${original.title}. Save it to keep it.`;
  }

  async save(): Promise<string> {
    const { name, bytes } = this.session;
    await saveMap(name, bytes, this.hasFile);
    this.hasFile = true;
    this.session.markSaved(bytes);
    return "Saved.";
  }

  async install(target: InstallTarget): Promise<string | null> {
    if (target === "steam" && !(await askToConfirm(STEAM_WARNING))) {
      return null;
    }
    await this.save();
    await installSavedMap(this.session.name, target);
    await this.installs.refresh();
    return `Installed in ${TARGET_NAMES[target]}. Look at the end of the bonus levels.`;
  }

  async uninstall(target: InstallTarget): Promise<string> {
    await uninstallMap(this.session.name, target);
    await this.installs.refresh();
    return `Removed from ${TARGET_NAMES[target]}. It is still in your levels.`;
  }

  private async mayLeaveMap(): Promise<boolean> {
    return !this.session.hasUnsavedChanges || askToConfirm(UNSAVED_WARNING);
  }
}
