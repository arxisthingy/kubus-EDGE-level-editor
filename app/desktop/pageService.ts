/**
 * Purpose: what the editor needs from around the page, in the desktop app. Takes the place of app/pageService.ts.
 * State: whether the app was told about unsaved changes.
 * Public API: the same as app/pageService.ts.
 */
import { createLocalService } from "../../src/service/localService.ts";
import type * as browserService from "../pageService.ts";
import { call, sendBytes } from "./bridge.ts";

type BrowserService = typeof browserService;

const handle = createLocalService(await call<string>("get_maps_folder"), null);
let wasUnsaved = false;

export const GAME_ADVICE = "Choose the folder that holds EDGE's levels and models.";

export const chooseGame: BrowserService["chooseGame"] = () => call("choose_game");

export const callService: BrowserService["callService"] = (path, options) => handle(new Request(new URL(path, location.origin), options));

export const saveFile: BrowserService["saveFile"] = (name, text) => sendBytes("save_file", new TextEncoder().encode(text), { name });

/** Closing the window does not ask the page, so the app has to know. */
export const reportUnsaved: BrowserService["reportUnsaved"] = (hasUnsavedChanges) => {
  if (hasUnsavedChanges !== wasUnsaved) {
    wasUnsaved = hasUnsavedChanges;
    void call("report_unsaved", { hasUnsavedChanges });
  }
};
