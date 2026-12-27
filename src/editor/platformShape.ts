/**
 * Purpose: build larger platforms out of pieces that move together.
 * State: none. Each function changes the level it is given.
 * Public API: MAX_PIECES, getShapeSize, setShapeSize, setShapeCells, addPiece, takePiece, takeLastPiece, joinPlatforms, removePart,
 * keepGroups.
 */
import type { Level, MovingPlatform, Vector } from "../level/levelTypes.ts";
import { copyPlatformLinks, describePlatformLinks } from "./buttonActions.ts";
import { getPlatformStart, removeElement } from "./elements.ts";
import type { ElementRef } from "./elements.ts";
import { isSameCell } from "./mapCells.ts";
import { getStep } from "./placingParts.ts";
import { createGroupNumber, getLead, listLeads, listMembers, NO_GROUP } from "./platformGroup.ts";
import { findTrail, removePlatforms, setLeavesTrail } from "./platformTrail.ts";

export const MAX_PIECES = 400;

type Bounds = { minimum: Vector; size: Vector };

function getStart(platform: MovingPlatform): Vector {
  return platform.waypoints[0]!.position;
}

function getMemberPlatforms(level: Level, index: number): MovingPlatform[] {
  return listMembers(level, index).map((member) => level.movingPlatforms[member]!);
}

function getBounds(level: Level, index: number): Bounds {
  const cells = getMemberPlatforms(level, index).map(getStart);
  const findEnds = (axis: keyof Vector) => {
    const values = cells.map((cell) => cell[axis]);
    return { lowest: Math.min(...values), highest: Math.max(...values) };
  };
  const [x, y, z] = [findEnds("x"), findEnds("y"), findEnds("z")];
  return {
    minimum: { x: x.lowest, y: y.lowest, z: z.lowest },
    size: { x: x.highest - x.lowest + 1, y: y.highest - y.lowest + 1, z: z.highest - z.lowest + 1 },
  };
}

/** Includes gaps in the shape. */
export function getShapeSize(level: Level, index: number): Vector {
  return getBounds(level, index).size;
}

function followLead(piece: MovingPlatform, lead: MovingPlatform, { x, y, z }: Vector): void {
  const waypoints = lead.waypoints.map((stop) => ({
    ...stop,
    position: { x: stop.position.x + x, y: stop.position.y + y, z: stop.position.z + z },
  }));
  Object.assign(piece, { ...lead, waypoints });
}

function createPiece(level: Level, lead: MovingPlatform, cell: Vector): void {
  const piece = { ...lead };
  followLead(piece, lead, getStep(getStart(lead), cell));
  level.movingPlatforms.push(piece);
}

function removePieces(level: Level, pieces: readonly MovingPlatform[]): void {
  for (const piece of pieces) {
    const followers = findTrail(level, level.movingPlatforms.indexOf(piece))?.followers ?? [];
    removePlatforms(level, [...followers.map((index) => level.movingPlatforms[index]!), piece]);
  }
}

function shareLinks(level: Level, lead: MovingPlatform): void {
  const index = level.movingPlatforms.indexOf(lead);
  const others = listMembers(level, index).filter((member) => member !== index);
  copyPlatformLinks(level, index, new Set(others));
}

/** Trails are laid again, because each piece leaves its own. */
function reshape(level: Level, lead: MovingPlatform, change: () => void): number {
  const leavesTrail = findTrail(level, level.movingPlatforms.indexOf(lead)) !== null;
  if (leavesTrail) {
    setLeavesTrail(level, level.movingPlatforms.indexOf(lead), false);
  }
  change();
  shareLinks(level, lead);
  if (leavesTrail) {
    setLeavesTrail(level, level.movingPlatforms.indexOf(lead), true);
  }
  return getLead(level, level.movingPlatforms.indexOf(lead));
}

function listBoxCells({ minimum, size }: Bounds): Vector[] {
  const cells: Vector[] = [];
  for (let z = 0; z < size.z; z++) {
    for (let y = 0; y < size.y; y++) {
      for (let x = 0; x < size.x; x++) {
        cells.push({ x: minimum.x + x, y: minimum.y + y, z: minimum.z + z });
      }
    }
  }
  return cells;
}

/** The leading piece stays, so the platform keeps its number. */
function fillBox(level: Level, lead: MovingPlatform, members: readonly MovingPlatform[], cells: readonly Vector[]): void {
  const isWanted = (piece: MovingPlatform) => cells.some((cell) => isSameCell(cell, getStart(piece)));
  const kept = members.filter(isWanted);
  const removed = members.filter((piece) => piece !== lead && !kept.includes(piece));
  const missing = cells.filter((cell) => !kept.some((piece) => isSameCell(cell, getStart(piece))));
  if (!kept.includes(lead)) {
    let place = missing.shift();
    if (!place) {
      const replaced = kept.pop()!;
      place = getStart(replaced);
      removed.push(replaced);
    }
    followLead(lead, structuredClone(lead), getStep(getStart(lead), place));
  }
  removePieces(level, removed);
  missing.forEach((cell) => createPiece(level, lead, cell));
}

export function setShapeSize(level: Level, index: number, size: Vector): void {
  if (size.x * size.y * size.z > MAX_PIECES) {
    throw new RangeError(`A platform can have up to ${MAX_PIECES} blocks`);
  }
  const lead = level.movingPlatforms[index]!;
  const bounds = getBounds(level, index);
  if (isSameCell(bounds.size, size)) {
    return;
  }
  const cells = listBoxCells({ ...bounds, size });
  reshape(level, lead, () => {
    const members = getMemberPlatforms(level, level.movingPlatforms.indexOf(lead));
    const group = createGroupNumber(level);
    members.forEach((piece) => (piece.clones = group));
    fillBox(level, lead, members, cells);
  });
}

function requireGroup(level: Level, lead: MovingPlatform): void {
  if (lead.clones >= NO_GROUP) {
    lead.clones = createGroupNumber(level);
  }
}

export function setShapeCells(level: Level, index: number, cells: readonly Vector[]): void {
  if (cells.length > MAX_PIECES) {
    throw new RangeError(`A platform can have up to ${MAX_PIECES} blocks`);
  }
  const lead = level.movingPlatforms[index]!;
  const others = cells.filter((cell) => !isSameCell(cell, getStart(lead)));
  if (others.length === 0) {
    return;
  }
  requireGroup(level, lead);
  others.forEach((cell) => createPiece(level, lead, cell));
  shareLinks(level, lead);
}

/** Does nothing where the platform has a block, or at its largest size. */
export function addPiece(level: Level, index: number, cell: Vector): void {
  const members = getMemberPlatforms(level, index);
  if (members.length >= MAX_PIECES || members.some((piece) => isSameCell(getStart(piece), cell))) {
    return;
  }
  const lead = level.movingPlatforms[index]!;
  requireGroup(level, lead);
  reshape(level, lead, () => createPiece(level, lead, cell));
}

/** Returns the platform's new index. The last piece stays. */
export function takePiece(level: Level, piece: number): number {
  const members = getMemberPlatforms(level, piece);
  const taken = level.movingPlatforms[piece]!;
  const remaining = members.find((member) => member !== taken);
  if (!remaining) {
    return piece;
  }
  removePieces(level, [taken]);
  return getLead(level, level.movingPlatforms.indexOf(remaining));
}

export function takeLastPiece(level: Level, index: number): void {
  takePiece(level, listMembers(level, index).at(-1)!);
}

/** Returns the index of the joined platform. */
export function joinPlatforms(level: Level, index: number, other: number): number {
  const lead = level.movingPlatforms[index]!;
  const joined = getMemberPlatforms(level, other);
  if (joined.includes(lead) || joined.length + listMembers(level, index).length > MAX_PIECES) {
    return getLead(level, index);
  }
  setLeavesTrail(level, other, false);
  requireGroup(level, lead);
  return reshape(level, lead, () => joined.forEach((piece) => followLead(piece, lead, getStep(getStart(lead), getStart(piece)))));
}

export function removePart(level: Level, ref: ElementRef): void {
  if (ref.kind === "platform") {
    removePieces(level, getMemberPlatforms(level, ref.index));
  } else {
    removeElement(level, ref);
  }
}

type Piece = { platform: MovingPlatform; offset: Vector };
type Group = { number: number; lead: MovingPlatform; pieces: Piece[] };

function listGroups(level: Level): Group[] {
  const grouped = level.movingPlatforms.flatMap(({ clones }, index) => {
    if (clones < NO_GROUP) {
      return [index];
    }
    return [];
  });
  return listLeads(level, grouped).map((index) => {
    const lead = level.movingPlatforms[index]!;
    const others = getMemberPlatforms(level, index).filter((platform) => platform !== lead);
    const pieces = others.map((platform) => ({ platform, offset: getStep(getPlatformStart(level, index), getStart(platform)) }));
    return { number: lead.clones, lead, pieces };
  });
}

export function keepGroups(level: Level, change: (level: Level) => void): void {
  const groups = listGroups(level);
  change(level);
  if (groups.length === 0) {
    return;
  }
  const numbers = new Map(level.movingPlatforms.map((platform, index) => [platform, index]));
  const links = describePlatformLinks(level);
  for (const { number, lead, pieces } of groups) {
    if (!numbers.has(lead) || lead.clones !== number) {
      continue;
    }
    // Pieces with another number were already placed by a change of shape.
    const following = pieces.filter(({ platform }) => numbers.has(platform) && platform.clones === number);
    following.forEach(({ platform, offset }) => followLead(platform, lead, offset));
    const wanted = links.get(numbers.get(lead)!);
    if (following.some(({ platform }) => links.get(numbers.get(platform)!) !== wanted)) {
      shareLinks(level, lead);
    }
  }
}
