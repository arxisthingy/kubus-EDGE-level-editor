/**
 * Purpose: the game's platforms, buttons, bumpers and resizers, ready to draw.
 * State: none.
 * Public API: createElementPieces, ElementPieces, ZONE_COLORS.
 */
import { BoxGeometry, MeshBasicMaterial, Texture } from "three";
import type { BufferGeometry } from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import type { BumperSideName } from "../../src/simulation/mapSimulation.ts";
import type { GameArt, ModelTree } from "../gameArt.ts";
import { createTexture, createTreeGeometry, GAME_MODEL_SIDE } from "./gameModels.ts";
import { createCube } from "./gamePieces.ts";
import type { PieceParts } from "./instancedPiece.ts";

const ACTIVE_COLOR = "#ffb347";
const SHADOW_CUBE_COLOR = "#5a5f73";
const ZONE_OPACITY = 0.45;
const HIDDEN_OPACITY = 0.35;
const HALF_TURN = Math.PI;
/** The game squeezes a bumper's sides flat until they push. */
const PUSHING_SIDE_STRETCH = 300;

export const ZONE_COLORS = { checkpoint: "#4fd66a", camera: "#4fa8ff", trigger: "#b48cff", hiddenButton: "#ff6f91" } as const;

type Piece = PieceParts<MeshBasicMaterial>;

export type ElementPieces = {
  platform: Piece;
  halfPlatform: Piece;
  platformEdges: Piece;
  halfPlatformEdges: Piece;
  falling: Piece;
  button: Piece;
  ghostButton: Piece;
  bumper: Piece;
  pushingSides: Record<BumperSideName, Piece>;
  shrinker: Piece;
  grower: Piece;
  hiddenShrinker: Piece;
  hiddenGrower: Piece;
  shadowCube: Piece;
  zones: Record<keyof typeof ZONE_COLORS, Piece>;
  showTheme: (theme: number) => void;
};

function createPiece(tree: ModelTree, map: Texture | null, opacity = 1): Piece {
  const material = new MeshBasicMaterial({ map, vertexColors: true, side: GAME_MODEL_SIDE, opacity });
  return { geometry: createTreeGeometry(tree), material };
}

function createSeeThroughPiece(tree: ModelTree, map: Texture, opacity = 1): Piece {
  const piece = createPiece(tree, map, opacity);
  piece.material.transparent = true;
  piece.material.depthWrite = false;
  return piece;
}

function createSides(art: GameArt): Record<BumperSideName, BufferGeometry> {
  const south = createTreeGeometry(art.elements.bumperSouth);
  const east = createTreeGeometry(art.elements.bumperEast);
  return { south, east, north: south.clone().rotateY(HALF_TURN), west: east.clone().rotateY(HALF_TURN) };
}

function createPushingSide(side: BufferGeometry, name: BumperSideName, material: MeshBasicMaterial): Piece {
  const geometry = side.clone();
  const offset = { north: [0, -0.5], east: [0.5, 0], south: [0, 0.5], west: [-0.5, 0] } as const;
  const [across, along] = offset[name];
  geometry.translate(-across, 0, -along);
  if (across === 0) {
    geometry.scale(1, 1, PUSHING_SIDE_STRETCH);
  } else {
    geometry.scale(PUSHING_SIDE_STRETCH, 1, 1);
  }
  geometry.translate(across, 0, along);
  return { geometry, material, isAid: true };
}

function createZone(color: string): Piece {
  const material = new MeshBasicMaterial({ color, transparent: true, opacity: ZONE_OPACITY, depthWrite: false });
  return { geometry: new BoxGeometry(1, 1, 1), material, isAid: true };
}

export function createElementPieces(art: GameArt): ElementPieces {
  const { elements } = art;
  const blockTextures = art.blocks.map(createTexture);
  const fallingTextures = elements.fallingColors.map(createTexture);
  const rainbow = createTexture(art.prismColors);
  const resizerColors = createTexture(elements.resizerColors);
  const sides = createSides(art);
  const pushingMaterial = new MeshBasicMaterial({ color: ACTIVE_COLOR, side: GAME_MODEL_SIDE });
  const platform = createPiece(elements.platform, blockTextures[0]!);
  const halfPlatform = createPiece(elements.halfPlatform, blockTextures[0]!);
  const falling = createPiece(elements.falling, fallingTextures[0]!);
  const bumper = createPiece(elements.bumperTop, blockTextures[0]!);
  bumper.geometry = mergeGeometries([bumper.geometry, ...Object.values(sides)]);
  const cube = createCube(art);
  return {
    platform,
    halfPlatform,
    platformEdges: createPiece(elements.platformEdges, rainbow),
    halfPlatformEdges: createPiece(elements.halfPlatformEdges, rainbow),
    falling,
    button: createPiece(elements.button, createTexture(elements.buttonColors)),
    ghostButton: createSeeThroughPiece(elements.ghostButton, createTexture(elements.ghostButtonColors)),
    bumper,
    pushingSides: {
      north: createPushingSide(sides.north, "north", pushingMaterial),
      east: createPushingSide(sides.east, "east", pushingMaterial),
      south: createPushingSide(sides.south, "south", pushingMaterial),
      west: createPushingSide(sides.west, "west", pushingMaterial),
    },
    shrinker: createSeeThroughPiece(elements.shrinker, resizerColors),
    grower: createSeeThroughPiece(elements.grower, resizerColors),
    hiddenShrinker: { ...createSeeThroughPiece(elements.shrinker, resizerColors, HIDDEN_OPACITY), isAid: true },
    hiddenGrower: { ...createSeeThroughPiece(elements.grower, resizerColors, HIDDEN_OPACITY), isAid: true },
    shadowCube: { geometry: cube.geometry, material: new MeshBasicMaterial({ vertexColors: true, color: SHADOW_CUBE_COLOR, side: GAME_MODEL_SIDE }) },
    zones: {
      checkpoint: createZone(ZONE_COLORS.checkpoint),
      camera: createZone(ZONE_COLORS.camera),
      trigger: createZone(ZONE_COLORS.trigger),
      hiddenButton: createZone(ZONE_COLORS.hiddenButton),
    },
    showTheme: (theme) => {
      for (const { material } of [platform, halfPlatform, bumper]) {
        material.map = blockTextures[theme] ?? blockTextures[0]!;
      }
      falling.material.map = fallingTextures[theme] ?? fallingTextures[0]!;
    },
  };
}
