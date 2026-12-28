/**
 * Purpose: start the editor and connect the page to it.
 * State: none. The map lives in EditorSession.
 * Public API: none.
 */
import type { Axis } from "../src/editor/axisDrag.ts";
import { moveCheckpoint } from "../src/editor/checkpointOrder.ts";
import { EditorSession } from "../src/editor/editorSession.ts";
import { copyArea, copyPart } from "../src/editor/clip.ts";
import type { Clip } from "../src/editor/clip.ts";
import { removeArea } from "../src/editor/markedArea.ts";
import { READY_PIECES } from "../src/editor/readyPieces.ts";
import { checkMap } from "../src/editor/mapCheck.ts";
import { getElementPosition } from "../src/editor/elements.ts";
import type { ElementRef } from "../src/editor/elements.ts";
import { createNewMap } from "../src/editor/mapEditing.ts";
import type { Turn } from "../src/editor/placingParts.ts";
import { createMapName } from "../src/editor/mapNaming.ts";
import { KeyDirection } from "../src/level/levelTypes.ts";
import { fetchMap, fetchMaps, GameMissingError } from "./apiClient.ts";
import { CameraPreview } from "./cameraPreview.ts";
import { getElement } from "./dom.ts";
import { EdgePanel } from "./edgePanel.ts";
import { FinishCheck } from "./finishCheck.ts";
import { connectInfoButtons, setInfo } from "./infoPopup.ts";
import { loadGameArt } from "./gameArt.ts";
import { InstallPanel } from "./installPanel.ts";
import { isRemoveKey, isShortcut, nameKeys, nameKeysOnPage } from "./keyboard.ts";
import { MapFiles } from "./mapFiles.ts";
import type { ShareSource } from "./mapFiles.ts";
import { MarkedPanel } from "./markedPanel.ts";
import { MusicPlayer } from "./musicPlayer.ts";
import { chooseGame, GAME_ADVICE, reportUnsaved } from "./pageService.ts";
import { keepLettersSharp, showGameArt } from "./pageArt.ts";
import { OwnPieces } from "./ownPieces.ts";
import { PasteTool, READY_SOURCE } from "./pasteTool.ts";
import { PartsList } from "./partsList.ts";
import { RunPanel } from "./runPanel.ts";
import { RunRecords } from "./runRecords.ts";
import { MapView } from "./scene/mapView.ts";
import { Selection } from "./selection.ts";
import { SelectionPanel } from "./selectionPanel.ts";
import { connectSettingsForm } from "./settingsForm.ts";
import { SimulationPlayer } from "./simulationPlayer.ts";
import { TimelinePanel } from "./timelinePanel.ts";
import { ToolController } from "./toolController.ts";
import type { ToolName } from "./tools.ts";
import { ViewAngles } from "./viewAngles.ts";
import { VIEW_ACTIONS } from "./viewActions.ts";

const NEW_MAP_TITLE = "untitled";
const NEW_MAP_SIZE = { width: 16, length: 10, height: 4 };

const PLAY_KEY = "p";
const HELP_KEY = "?";
/** Only while a copy is being placed. */
const TURN_KEYS: Record<string, Turn> = { r: "clockwise", f: "mirrored" };
/** Up is away from the viewer to the right, as in the game. */
const ARROW_KEYS: Record<string, { axis: Axis; blocks: number; direction: number | null }> = {
  ArrowUp: { axis: "y", blocks: -1, direction: KeyDirection.North },
  ArrowRight: { axis: "x", blocks: 1, direction: KeyDirection.East },
  ArrowDown: { axis: "y", blocks: 1, direction: KeyDirection.South },
  ArrowLeft: { axis: "x", blocks: -1, direction: KeyDirection.West },
  PageUp: { axis: "z", blocks: 1, direction: null },
  PageDown: { axis: "z", blocks: -1, direction: null },
};

/** The game also takes WASD. */
const STEERING_KEYS: Record<string, number> = {
  arrowup: KeyDirection.North,
  arrowright: KeyDirection.East,
  arrowdown: KeyDirection.South,
  arrowleft: KeyDirection.West,
  w: KeyDirection.North,
  d: KeyDirection.East,
  s: KeyDirection.South,
  a: KeyDirection.West,
};

/** Paths are hard to follow on light blocks. */
const PATH_KINDS: ReadonlySet<ElementRef["kind"]> = new Set(["platform", "shadow"]);

const canvas = getElement("view", HTMLCanvasElement);
const message = getElement("message", HTMLParagraphElement);
const toolFieldset = getElement("tools", HTMLFieldSetElement);
const fileButtons = ["new-map", "open-map", "import-map", "save-map", "share-map", "install-copy", "install-steam", "uninstall-copy", "uninstall-steam"].map((id) => getElement(id, HTMLButtonElement));
const toolInputs = [...toolFieldset.querySelectorAll("input")];
const toolKeys = new Map(toolInputs.map((input) => [input.parentElement!.querySelector("kbd")!.textContent.toLowerCase(), input]));

function showHint(tools: ToolController): void {
  getElement("hint", HTMLParagraphElement).textContent = nameKeys(tools.hint);
  setInfo(getElement("hint-info", HTMLButtonElement), nameKeys(tools.help));
}

function showMessage(text: string, isFailure: boolean): void {
  message.textContent = text;
  message.classList.toggle("failed", isFailure);
}

async function createSession(): Promise<{ session: EditorSession; hasFile: boolean }> {
  const { maps, freeLevelId } = await fetchMaps();
  const firstMap = maps[0];
  if (firstMap) {
    return { session: new EditorSession(firstMap.name, await fetchMap(firstMap.name), true), hasFile: true };
  }
  const level = createNewMap(freeLevelId, NEW_MAP_TITLE, NEW_MAP_SIZE);
  return { session: new EditorSession(createMapName(NEW_MAP_TITLE, []), level, false), hasFile: false };
}

function showProblems(session: EditorSession): boolean {
  const problems = checkMap(session.level);
  const items = problems.map((problem) => {
    const item = document.createElement("li");
    item.textContent = problem.message;
    item.classList.toggle("blocking", problem.isBlocking);
    return item;
  });
  if (items.length === 0) {
    const item = document.createElement("li");
    item.textContent = "Ready to play.";
    items.push(item);
  }
  getElement("problems", HTMLUListElement).replaceChildren(...items);
  return problems.some((problem) => problem.isBlocking);
}

function describeSaveState(session: EditorSession): string {
  if (session.hasUnsavedChanges) {
    return "Not saved";
  }
  return "Saved";
}

function showSession(session: EditorSession, view: MapView, installs: InstallPanel): void {
  view.showLevel(session.level);
  getElement("map-title", HTMLHeadingElement).textContent = session.level.title || "No title";
  getElement("save-state", HTMLParagraphElement).textContent = describeSaveState(session);
  getElement("undo", HTMLButtonElement).disabled = !session.canUndo;
  getElement("redo", HTMLButtonElement).disabled = !session.canRedo;
  installs.show(session.name, showProblems(session));
}

function connectFiles(session: EditorSession, selection: Selection, files: MapFiles, shared: ShareSource, view: MapView, tools: ToolController): () => void {
  let isBusy = false;
  const run = async (action: () => Promise<string | null>) => {
    if (isBusy) {
      return;
    }
    isBusy = true;
    tools.release();
    const openName = session.name;
    try {
      const result = await action();
      if (result) {
        showMessage(result, false);
      }
      if (session.name !== openName) {
        selection.select(null);
        view.resetView();
      }
    } catch (error) {
      console.error(error);
      showMessage((error as Error).message, true);
    } finally {
      isBusy = false;
    }
  };
  const actions = [
    () => files.create(),
    () => files.open(),
    () => files.import(),
    () => files.save(),
    () => files.share(shared),
    () => files.install("copy"),
    () => files.install("steam"),
    () => files.uninstall("copy"),
    () => files.uninstall("steam"),
  ];
  fileButtons.forEach((button, index) => button.addEventListener("click", () => void run(actions[index]!)));
  return () => void run(() => files.save());
}

function connectMarkedPanel(session: EditorSession, selection: Selection, tools: ToolController, clipboard: Clipboard, showSelection: () => void): MarkedPanel {
  return new MarkedPanel(session, {
    finish: (platform) => {
      tools.release();
      selection.select(platform);
    },
    close: () => tools.release(),
    copy: () => {
      if (clipboard.copy()) {
        clipboard.paste();
      }
    },
    cut: () => {
      if (clipboard.cut()) {
        clipboard.paste();
      }
    },
    mark: (area) => tools.mark(area),
    askForBlock: (blocks, choose) => {
      tools.askForBlock(blocks, choose);
      showHint(tools);
    },
    showPlan: showSelection,
    showFailure: (text) => showMessage(text, true),
  });
}

function togglePreview(selection: Selection, player: SimulationPlayer): void {
  const { element } = selection;
  if (player.isPreviewing || !element) {
    player.stop();
    return;
  }
  selection.stopViewAction();
  player.preview(element);
}

function copyHeld(session: EditorSession, selection: Selection, tools: ToolController): Clip | null {
  if (tools.markedArea) {
    return copyArea(session.level, tools.markedArea);
  }
  if (selection.element) {
    return copyPart(session.level, selection.element);
  }
  return null;
}

type Clipboard = { copy: () => boolean; cut: () => boolean; paste: () => void };

function createClipboard(session: EditorSession, selection: Selection, tools: ToolController, paster: PasteTool): Clipboard {
  const copy = () => {
    const clip = copyHeld(session, selection, tools);
    if (!clip) {
      showMessage("Select a part first, or mark blocks with the Move tool and Shift-drag.", false);
      return false;
    }
    paster.copy(clip);
    showMessage(nameKeys("Copied. Ctrl+V puts it down, or keeps it in Ready-made."), false);
    return true;
  };
  const cut = () => {
    const area = tools.markedArea;
    if (!copy()) {
      return false;
    }
    if (area) {
      tools.release();
      session.edit((level) => removeArea(level, area));
    } else {
      tools.removeSelected();
    }
    showMessage(nameKeys("Cut. Ctrl+V puts it down."), false);
    return true;
  };
  const paste = () => {
    if (!paster.startCopied()) {
      showMessage("Nothing is copied yet.", false);
    }
  };
  return { copy, cut, paste };
}

function showReadyPieces(paster: PasteTool): void {
  const buttons = READY_PIECES.map(({ name, hint, create }) => {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = name;
    button.title = hint;
    button.addEventListener("click", () => paster.start({ source: READY_SOURCE, name, note: hint, clip: create() }));
    return button;
  });
  getElement("ready-pieces", HTMLDivElement).replaceChildren(...buttons);
}

/** Keeps the blocks marked, to make another trail. */
function turnIntoBlocks(tools: ToolController): void {
  const area = tools.turnIntoBlocks();
  if (area) {
    toolInputs.find((input) => input.value === "move")!.click();
    tools.mark(area);
  }
}

function connectSelection(session: EditorSession, selection: Selection, view: MapView, tools: ToolController, player: SimulationPlayer, paster: PasteTool, clipboard: Clipboard, onHold: Set<() => void>): SelectionPanel {
  const showElement = (element: ElementRef) => {
    selection.select(element);
    tools.lookAt(getElementPosition(session.level, element));
  };
  const changeOrder = (from: number, to: number) => {
    session.edit((level) => moveCheckpoint(level, from, to));
    if (selection.element?.kind === "checkpoint" && selection.element.index === from) {
      selection.follow({ kind: "checkpoint", index: to });
    }
  };
  const panel = new SelectionPanel(session, selection, {
    removeSelected: () => tools.removeSelected(),
    turnIntoBlocks: () => turnIntoBlocks(tools),
    togglePreview: () => togglePreview(selection, player),
    isPreviewing: () => player.isPreviewing,
    showElement,
    moveCheckpoint: changeOrder,
  });
  new PartsList(session, showElement, changeOrder);
  new TimelinePanel(session, player, showElement);
  new FinishCheck(session, (keys) => player.watch(keys));
  new EdgePanel(session, view);
  new CameraPreview(session, selection, view);
  const showLines = () => {
    const { element, viewAction } = selection;
    let targets: ElementRef[] = [];
    if (element && viewAction) {
      targets = VIEW_ACTIONS[viewAction].listTargets?.(session.level, element) ?? [];
    }
    view.showSelection(session.level, element, targets, marked.plan);
    const hasPath = element !== null && PATH_KINDS.has(element.kind);
    view.setDimmed(!player.isRunning && (hasPath || marked.plan !== null));
  };
  const marked = connectMarkedPanel(session, selection, tools, clipboard, showLines);
  const showMarked = () => {
    marked.show(tools.markedArea);
    getElement("map-panel", HTMLDivElement).hidden = marked.isShown || paster.isActive || selection.element !== null;
    showLines();
  };
  onHold.add(showMarked);
  const show = () => {
    showMarked();
    tools.showIdle();
    showHint(tools);
  };
  selection.onChange(() => {
    if (selection.element) {
      paster.stop();
    }
    // Parts are added to the resting map, not the running one.
    if (selection.viewAction) {
      player.stop();
    }
    show();
  });
  player.onChange(() => {
    if (player.isRunning) {
      paster.stop();
    }
    tools.cancel();
    panel.update();
    show();
  });
  session.onChange(() => {
    selection.dropMissing(session.level);
    panel.update();
    show();
  });
  return panel;
}

function connectTools(tools: ToolController, player: SimulationPlayer): void {
  const showTool = () => {
    player.stop();
    const chosen = toolInputs.find((input) => input.checked)!;
    tools.chooseTool(chosen.value as ToolName);
    showHint(tools);
  };
  toolFieldset.addEventListener("change", showTool);
  showTool();
}

/** Goes back one step: playing, adding, the stop, the selection, then the chosen height. */
function stepBack(tools: ToolController, selection: Selection, player: SimulationPlayer): void {
  if (player.isRunning) {
    player.stop();
    return;
  }
  if (tools.stopAsking()) {
    return;
  }
  tools.release();
  if (selection.viewAction) {
    selection.stopViewAction();
    return;
  }
  if (selection.stop !== null) {
    selection.selectStop(null);
    return;
  }
  if (selection.element) {
    selection.select(null);
    return;
  }
  tools.followGround();
}

/** Returns false when the key was not used. */
function pressArrow(key: string, session: EditorSession, selection: Selection, tools: ToolController): boolean {
  const arrow = ARROW_KEYS[key];
  if (!arrow) {
    return false;
  }
  const { element, viewAction } = selection;
  const steer = viewAction && VIEW_ACTIONS[viewAction].steer;
  const { direction } = arrow;
  if (element && steer && direction !== null) {
    session.edit((level) => steer(level, element, direction));
    return true;
  }
  return tools.nudge(arrow.axis, arrow.blocks) || (arrow.axis === "z" && tools.raise(arrow.blocks));
}

function connectShortcuts(session: EditorSession, selection: Selection, tools: ToolController, player: SimulationPlayer, paster: PasteTool, clipboard: Clipboard, panel: SelectionPanel, save: () => void, angles: ViewAngles): void {
  const changeHistory = (move: () => void) => {
    tools.release();
    move();
  };
  const redo = () => changeHistory(() => session.redo());
  getElement("undo", HTMLButtonElement).addEventListener("click", () => changeHistory(() => session.undo()));
  getElement("redo", HTMLButtonElement).addEventListener("click", redo);
  const controlShortcuts: Record<string, (event: KeyboardEvent) => unknown> = {
    c: clipboard.copy,
    x: clipboard.cut,
    v: clipboard.paste,
    z: ({ shiftKey }) => (shiftKey ? redo() : changeHistory(() => session.undo())),
    y: redo,
    s: save,
  };
  window.addEventListener("keydown", (event) => {
    const isTyping = event.target instanceof HTMLElement && event.target.matches('input:not([type="radio"], [type="range"]), select');
    if (document.querySelector("dialog[open]") || (isTyping && event.key.toLowerCase() !== "s")) {
      return;
    }
    // The browser closes the popover itself.
    if (event.key === "Escape" && document.querySelector(":popover-open")) {
      return;
    }
    if (event.ctrlKey || event.metaKey) {
      // Macs do not report other keys released while Cmd is held.
      player.letGoOfAll();
      const shortcut = isShortcut(event) && controlShortcuts[event.key.toLowerCase()];
      if (shortcut) {
        event.preventDefault();
        shortcut(event);
      }
      return;
    }
    const turn = TURN_KEYS[event.key.toLowerCase()];
    if (paster.isActive && turn) {
      paster.turn(turn);
      return;
    }
    if (paster.isActive && event.key === "Escape") {
      paster.stop();
      return;
    }
    if (event.key === "Escape") {
      stepBack(tools, selection, player);
      return;
    }
    const direction = STEERING_KEYS[event.key.toLowerCase()];
    if (player.isSteerable && direction !== undefined) {
      event.preventDefault();
      player.hold(direction);
      return;
    }
    if (isInView(event) && (pressArrow(event.key, session, selection, tools) || (event.key === "Backspace" && panel.removeLast()))) {
      event.preventDefault();
      return;
    }
    if (event.key === "Delete" || (isRemoveKey(event) && !selection.viewAction)) {
      tools.removeHeld();
      return;
    }
    if (event.key.toLowerCase() === PLAY_KEY) {
      player.toggle();
      return;
    }
    if (event.key === HELP_KEY) {
      showHelp();
      return;
    }
    if (angles.press(event.key.toLowerCase())) {
      return;
    }
    toolKeys.get(event.key.toLowerCase())?.click();
  });
  window.addEventListener("keyup", (event) => {
    const direction = STEERING_KEYS[event.key.toLowerCase()];
    if (direction !== undefined) {
      player.letGo(direction);
    }
  });
  window.addEventListener("blur", () => player.letGoOfAll());
}

function showHelp(): void {
  getElement("help-dialog", HTMLDialogElement).showModal();
}

/** Elsewhere the arrow keys change tools or scroll. */
function isInView(event: KeyboardEvent): boolean {
  return event.target === document.body || event.target === canvas;
}

async function start(): Promise<void> {
  nameKeysOnPage();
  const [{ session, hasFile }, art] = await Promise.all([createSession(), loadGameArt()]);
  showGameArt(art);
  const view = new MapView(canvas, getElement("game-preview-area", HTMLDivElement), getElement("area-label", HTMLOutputElement), art);
  const selection = new Selection();
  const player = new SimulationPlayer(session, view);
  const onHold = new Set<() => void>();
  const onPaste = new Set<() => void>();
  const paster = new PasteTool(session, view, () => onPaste.forEach((listener) => listener()), (text) => showMessage(text, true));
  const tools = new ToolController(canvas, session, selection, view, player, paster, () => onHold.forEach((listener) => listener()));
  const clipboard = createClipboard(session, selection, tools, paster);
  showReadyPieces(paster);
  connectSettingsForm(session);
  const music = new MusicPlayer(() => session.level.music, (text) => showMessage(text, true));
  session.onChange(() => music.follow(session.level.music));
  const installs = new InstallPanel();
  await installs.refresh();
  session.onChange(() => {
    showMessage("", false);
    showSession(session, view, installs);
    reportUnsaved(session.hasUnsavedChanges);
  });
  const fail = (text: string) => showMessage(text, true);
  const tell = (text: string) => showMessage(text, false);
  const records = new RunRecords(session, fail);
  new RunPanel(session, records, player, view, tell);
  const ownPieces = new OwnPieces(paster, { tell, fail });
  onPaste.add(() => ownPieces.update());
  const panel = connectSelection(session, selection, view, tools, player, paster, clipboard, onHold);
  connectTools(tools, player);
  onPaste.add(() => {
    if (paster.isActive) {
      player.stop();
      tools.release();
      selection.select(null);
    } else {
      selection.refresh();
    }
  });
  const shared: ShareSource = {
    takePicture: () => {
      player.stop();
      selection.select(null);
      return view.takePicture();
    },
    getBestKeys: () => (records.usableRun && records.best?.keys) ?? null,
  };
  const save = connectFiles(session, selection, new MapFiles(session, installs, hasFile, (text) => showMessage(text, false)), shared, view, tools);
  const angles = new ViewAngles((angle) => {
    tools.setAngle(angle);
    showHint(tools);
  });
  connectShortcuts(session, selection, tools, player, paster, clipboard, panel, save, angles);
  connectInfoButtons();
  getElement("help", HTMLButtonElement).addEventListener("click", showHelp);
  getElement("reset-view", HTMLButtonElement).addEventListener("click", () => view.resetView());
  window.addEventListener("beforeunload", (event) => {
    if (session.hasUnsavedChanges) {
      event.preventDefault();
    }
  });
  session.refresh();
  view.resetView();
  document.querySelectorAll<HTMLElement>("[inert]").forEach((area) => (area.inert = false));
}

function offerGameChoice(): void {
  showMessage(`EDGE was not found on this computer. ${GAME_ADVICE}`, true);
  if (!chooseGame) {
    return;
  }
  const choose = chooseGame;
  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Choose folder";
  button.addEventListener("click", async () => {
    if (await choose()) {
      location.reload();
    }
  });
  message.append(" ", button);
}

keepLettersSharp();
try {
  await start();
} catch (error) {
  console.error(error);
  getElement("map-title", HTMLHeadingElement).textContent = "The editor could not start";
  if (error instanceof GameMissingError) {
    offerGameChoice();
  } else {
    showMessage((error as Error).message, true);
  }
}
