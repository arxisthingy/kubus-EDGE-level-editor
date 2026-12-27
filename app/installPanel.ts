/**
 * Purpose: offer only the install and remove buttons that can work on this computer.
 * State: which maps are in the game and in the test copy, and which map is open.
 * Public API: InstallPanel.
 */
import { fetchInstalls } from "./apiClient.ts";
import type { Installs, InstallTarget } from "./apiClient.ts";
import { getElement } from "./dom.ts";

type TargetButtons = { target: InstallTarget; install: HTMLButtonElement; remove: HTMLButtonElement };

function findButtons(target: InstallTarget): TargetButtons {
  return {
    target,
    install: getElement(`install-${target}`, HTMLButtonElement),
    remove: getElement(`uninstall-${target}`, HTMLButtonElement),
  };
}

export class InstallPanel {
  private readonly buttons = [findButtons("steam"), findButtons("copy")];
  private readonly importChoice = getElement("import-to-copy", HTMLOptionElement);
  private installs: Installs = { steam: [], copy: null };
  private mapName = "";
  private isBlocked = false;

  async refresh(): Promise<void> {
    this.installs = await fetchInstalls();
    this.update();
  }

  show(mapName: string, isBlocked: boolean): void {
    this.mapName = mapName;
    this.isBlocked = isBlocked;
    this.update();
  }

  private update(): void {
    for (const { target, install, remove } of this.buttons) {
      const names = this.installs[target];
      install.hidden = names === null;
      install.disabled = this.isBlocked;
      remove.hidden = !names?.includes(this.mapName);
    }
    const hasCopy = this.installs.copy !== null;
    this.importChoice.hidden = !hasCopy;
    this.importChoice.disabled = !hasCopy;
  }
}
