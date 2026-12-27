/**
 * Purpose: files and programs of this computer, through Node. The desktop app uses app/desktop/computer.ts in its place.
 * State: none.
 * Public API: describeComputer, exists, listNames, readBytes, writeBytes, makeFolder, moveFile, copyFile, copyFolder,
 * removeFile, listPrograms, getTarProgram, listArchive, extractArchive, Computer.
 */
import { execFile } from "node:child_process";
import * as files from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";

export type Computer = {
  platform: string;
  home: string;
  /** Only known on Windows. */
  steamFolder: string | null;
  /** Chosen by the user. */
  gameFolder: string | null;
};

const run = promisify(execFile);

const WINDOWS_PROGRAMS = join(process.env["SystemRoot"] ?? "C:/Windows", "System32");
const MAX_OUTPUT_BYTES = 256 * 1024 * 1024;
const MAX_UNPACK_MILLISECONDS = 60_000;

function isMissing(error: unknown): boolean {
  return (error as NodeJS.ErrnoException).code === "ENOENT";
}

async function readSteamFolder(): Promise<string | null> {
  if (process.platform !== "win32") {
    return null;
  }
  try {
    const { stdout } = await run(join(WINDOWS_PROGRAMS, "reg.exe"), ["query", "HKCU\\Software\\Valve\\Steam", "/v", "SteamPath"], { windowsHide: true });
    return /REG_SZ\s+(.+)/.exec(stdout)?.[1]?.trim() ?? null;
  } catch {
    // The key is missing when Steam was never started here.
    return null;
  }
}

export async function describeComputer(): Promise<Computer> {
  return { platform: process.platform, home: homedir(), steamFolder: await readSteamFolder(), gameFolder: process.env["EDGE_GAME_DIR"] ?? null };
}

export async function exists(path: string): Promise<boolean> {
  try {
    await files.access(path);
    return true;
  } catch (error) {
    if (isMissing(error)) {
      return false;
    }
    throw error;
  }
}

/** Empty when the folder is missing. */
export async function listNames(folder: string): Promise<string[]> {
  try {
    return await files.readdir(folder);
  } catch (error) {
    if (isMissing(error)) {
      return [];
    }
    throw error;
  }
}

export async function readBytes(path: string): Promise<Uint8Array> {
  return files.readFile(path);
}

/** With isNew, fails when the file is already there. */
export async function writeBytes(path: string, bytes: Uint8Array, { isNew = false } = {}): Promise<void> {
  await files.writeFile(path, bytes, { flag: isNew ? "wx" : "w" });
}

export async function makeFolder(folder: string): Promise<void> {
  await files.mkdir(folder, { recursive: true });
}

/** Replaces a file that is already there. */
export async function moveFile(from: string, to: string): Promise<void> {
  await files.rename(from, to);
}

export async function copyFile(from: string, to: string): Promise<void> {
  await files.copyFile(from, to);
}

export async function copyFolder(from: string, to: string): Promise<void> {
  await files.cp(from, to, { recursive: true, errorOnExist: true, force: false });
}

/** Does nothing when the file is missing. */
export async function removeFile(path: string): Promise<void> {
  await files.rm(path, { force: true });
}

/** macOS lists programs with their folder. */
export async function listPrograms(): Promise<string[]> {
  if (process.platform === "win32") {
    const { stdout } = await run(join(WINDOWS_PROGRAMS, "tasklist.exe"), ["/FO", "CSV", "/NH"], { windowsHide: true });
    return stdout.split("\n").map((line) => line.split('"')[1] ?? "");
  }
  const { stdout } = await run("ps", ["-A", "-o", "comm="]);
  return stdout.split("\n");
}

/** Windows and macOS come with a tar that also reads 7z and zip. The usual one on Linux does not. */
export function getTarProgram(platform: string = process.platform): string {
  if (platform === "win32") {
    return join(WINDOWS_PROGRAMS, "tar.exe");
  }
  return platform === "darwin" ? "/usr/bin/tar" : "bsdtar";
}

async function runTar(archive: Uint8Array, createOptions: (path: string) => string[]): Promise<Uint8Array> {
  const folder = await files.mkdtemp(join(tmpdir(), "map-import-"));
  try {
    const path = join(folder, "package");
    await files.writeFile(path, archive);
    const { stdout } = await run(getTarProgram(), createOptions(path), {
      encoding: "buffer",
      maxBuffer: MAX_OUTPUT_BYTES,
      timeout: MAX_UNPACK_MILLISECONDS,
      windowsHide: true,
    });
    return stdout;
  } finally {
    await files.rm(folder, { recursive: true });
  }
}

/** One path per line. */
export function listArchive(archive: Uint8Array): Promise<Uint8Array> {
  return runTar(archive, (path) => ["-tf", path]);
}

/** As one uncompressed tar file. */
export function extractArchive(archive: Uint8Array, patterns: readonly string[]): Promise<Uint8Array> {
  return runTar(archive, (path) => ["-cf", "-", "--format=ustar", ...patterns.map((pattern) => `--include=${pattern}`), `@${path}`]);
}
