/**
 * Purpose: buttons that only work once all of them are pressed.
 * State: none. Each function changes the level it is given.
 * Public API: getMainButton, getPartners, joinButtons, leaveGroup, setGroupOrder.
 *
 * One main button holds what the group does. The game expects its partners right after it in the list,
 * so joining and leaving a group renumbers buttons.
 */
import { BlockEventType, ButtonMode } from "../level/levelTypes.ts";
import type { BlockEvent, Level } from "../level/levelTypes.ts";
import { getButtonActions, rewriteActions } from "./buttonActions.ts";

const NO_PARENT = -1;

export function getMainButton(level: Level, index: number): number {
  const { parentIndex } = level.buttons[index]!;
  if (parentIndex === NO_PARENT) {
    return index;
  }
  return parentIndex;
}

export function getPartners(level: Level, mainIndex: number): number[] {
  return level.buttons.flatMap((button, index) => {
    if (button.parentIndex === mainIndex) {
      return [index];
    }
    return [];
  });
}

function reorderButtons(level: Level, order: readonly number[]): void {
  const newIndices = new Map(order.map((oldIndex, newIndex) => [oldIndex, newIndex]));
  level.buttons = order.map((oldIndex) => level.buttons[oldIndex]!);
  for (const button of level.buttons) {
    button.parentIndex = newIndices.get(button.parentIndex) ?? NO_PARENT;
  }
  for (const action of level.blockEvents) {
    if (action.type === BlockEventType.Button) {
      action.targetIndex = newIndices.get(action.targetIndex)!;
    }
  }
  rewriteActions(level, (actions) => actions);
}

function moveAfter(level: Level, moved: readonly number[], lastBefore: number): number[] {
  const order = level.buttons.map((_, index) => index).filter((index) => !moved.includes(index));
  order.splice(order.indexOf(lastBefore) + 1, 0, ...moved);
  return order;
}

function hasAction(actions: readonly BlockEvent[], { type, targetIndex }: BlockEvent): boolean {
  return actions.some((action) => action.type === type && action.targetIndex === targetIndex);
}

function giveActions(level: Level, from: number, to: number): void {
  const given = getButtonActions(level, from);
  rewriteActions(level, (actions, index) => {
    if (index === from) {
      return [];
    }
    if (index === to) {
      return [...actions, ...given.filter((action) => !hasAction(actions, action))];
    }
    return actions;
  });
}

/** Returns the new index of the first button. */
export function joinButtons(level: Level, index: number, addedIndex: number): number {
  const main = getMainButton(level, index);
  const addedMain = getMainButton(level, addedIndex);
  if (main === addedMain) {
    return index;
  }
  const added = [addedMain, ...getPartners(level, addedMain)];
  const order = moveAfter(level, added, getPartners(level, main).at(-1) ?? main);
  giveActions(level, addedMain, main);
  const mainButton = level.buttons[main]!;
  mainButton.mode = ButtonMode.StayDown;
  mainButton.siblingCount += added.length;
  for (const partner of added) {
    Object.assign(level.buttons[partner]!, {
      parentIndex: main,
      siblingCount: 0,
      mode: ButtonMode.StayDown,
      sequenceInOrder: mainButton.sequenceInOrder,
    });
  }
  reorderButtons(level, order);
  return order.indexOf(index);
}

/** Returns the partner's new index. */
export function leaveGroup(level: Level, index: number): number {
  const main = getMainButton(level, index);
  if (main === index) {
    return index;
  }
  const order = moveAfter(level, [index], getPartners(level, main).filter((partner) => partner !== index).at(-1) ?? main);
  const button = level.buttons[index]!;
  button.parentIndex = NO_PARENT;
  button.sequenceInOrder = false;
  const mainButton = level.buttons[main]!;
  mainButton.siblingCount = Math.max(mainButton.siblingCount - 1, 0);
  if (mainButton.siblingCount === 0) {
    mainButton.sequenceInOrder = false;
  }
  reorderButtons(level, order);
  return order.indexOf(index);
}

export function setGroupOrder(level: Level, mainIndex: number, isInOrder: boolean): void {
  for (const index of [mainIndex, ...getPartners(level, mainIndex)]) {
    level.buttons[index]!.sequenceInOrder = isInOrder;
  }
}
