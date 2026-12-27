import assert from "node:assert/strict";
import { test } from "node:test";
import { isRemoveKey, isShortcut, nameKeys } from "../app/keyboard.ts";

function press(key: string, held: "ctrl" | "meta" | null = null): { key: string; ctrlKey: boolean; metaKey: boolean } {
  return { key, ctrlKey: held === "ctrl", metaKey: held === "meta" };
}

test("shortcuts use Cmd on a Mac and Ctrl elsewhere", () => {
  assert.deepEqual([isShortcut(press("s", "meta"), true), isShortcut(press("s", "ctrl"), true)], [true, false]);
  assert.deepEqual([isShortcut(press("s", "meta"), false), isShortcut(press("s", "ctrl"), false)], [false, true]);
});

test("Backspace only removes things on a Mac", () => {
  assert.deepEqual([isRemoveKey(press("Backspace"), true), isRemoveKey(press("Backspace"), false)], [true, false]);
  assert.deepEqual([isRemoveKey(press("Delete"), true), isRemoveKey(press("Delete"), false)], [true, true]);
});

test("keys are named as they are on the keyboard", () => {
  const text = "Ctrl+Z, Ctrl+Y, Backspace";
  assert.equal(nameKeys(text, true), "Cmd+Z, Cmd+Shift+Z, Delete");
  assert.equal(nameKeys(text, false), text);
});
