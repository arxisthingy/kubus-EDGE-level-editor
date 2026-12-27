/**
 * Purpose: files and programs of this computer, through the desktop app. Takes the place of src/system/computer.ts.
 * State: none.
 * Public API: the same as src/system/computer.ts, without getTarProgram.
 */
import type * as nodeComputer from "../../src/system/computer.ts";
import { call, sendBytes } from "./bridge.ts";

type NodeComputer = typeof nodeComputer;

export const describeComputer: NodeComputer["describeComputer"] = () => call("describe_computer");

export const exists: NodeComputer["exists"] = (path) => call("exists", { path });

export const listNames: NodeComputer["listNames"] = (folder) => call("list_names", { folder });

export const readBytes: NodeComputer["readBytes"] = async (path) => new Uint8Array(await call<ArrayBuffer>("read_bytes", { path }));

export const writeBytes: NodeComputer["writeBytes"] = (path, bytes, { isNew = false } = {}) => sendBytes("write_bytes", bytes, { path, new: String(isNew) });

export const makeFolder: NodeComputer["makeFolder"] = (folder) => call("make_folder", { folder });

export const moveFile: NodeComputer["moveFile"] = (from, to) => call("move_file", { from, to });

export const copyFile: NodeComputer["copyFile"] = (from, to) => call("copy_file", { from, to });

export const copyFolder: NodeComputer["copyFolder"] = async () => {
  throw new Error("The desktop app does not make copies of the game");
};

export const removeFile: NodeComputer["removeFile"] = (path) => call("remove_file", { path });

export const listPrograms: NodeComputer["listPrograms"] = () => call("list_programs");

export const listArchive: NodeComputer["listArchive"] = async (archive) => new Uint8Array(await sendBytes<ArrayBuffer>("list_archive", archive));

export const extractArchive: NodeComputer["extractArchive"] = async (archive, patterns) =>
  new Uint8Array(await sendBytes<ArrayBuffer>("extract_archive", archive, { patterns: patterns.join(" ") }));
