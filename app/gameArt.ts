/**
 * Purpose: load the game's font, pictures and models from the installed game.
 * State: none. Nothing is kept outside the open page.
 * Public API: loadGameArt, GAME_FONT, GameArt, ModelTree.
 */
import { readGameFont } from "../src/assets/gameFont.ts";
import { readTextureImage } from "../src/assets/textureFile.ts";
import { createTrueTypeFont } from "../src/assets/trueTypeFont.ts";
import { hashAsset, hashToHex, MODELS_NAMESPACE, NO_ASSET, TEXTURES_NAMESPACE } from "../src/model/assetHash.ts";
import type { AssetHash } from "../src/model/assetHash.ts";
import { readModel } from "../src/model/modelReader.ts";
import type { Model } from "../src/model/modelTypes.ts";
import { fetchGameAsset } from "./apiClient.ts";

/** Only usable after loadGameArt. */
export const GAME_FONT = "Game Lettering";
/** In theme order. */
const BLOCK_TEXTURES = ["levelwall_1", "levelwall_2", "levelwall_3", "levelwall_4"];
const SKY_MODELS = ["skybox_1", "skybox_2", "skybox_3", "skybox_4"];

export type ModelTree = { model: Model; children: ModelTree[] };

/** In theme order. */
const FALLING_TEXTURES = ["fallingplatform_1", "fallingplatform_2", "fallingplatform_3", "fallingplatform_4"];

const ELEMENT_MODELS = {
  platform: "platform_active",
  halfPlatform: "platform_active_small",
  platformEdges: "platform_edges_active",
  halfPlatformEdges: "platform_edges_active_small",
  falling: "falling_platform",
  button: "switch",
  ghostButton: "switch_ghost",
  bumperTop: "bumper_roof",
  bumperSouth: "bumper_bottom",
  bumperEast: "bumper_right",
  shrinker: "shrinker_tomini",
  grower: "shrinker_tobig",
} as const;

type ElementArt = Record<keyof typeof ELEMENT_MODELS, ModelTree> & {
  fallingColors: ImageBitmap[];
  buttonColors: ImageBitmap;
  ghostButtonColors: ImageBitmap;
  resizerColors: ImageBitmap;
};

export type GameArt = {
  blocks: ImageBitmap[];
  exitColors: ImageBitmap;
  prismColors: ImageBitmap;
  stars: ImageBitmap;
  arrows: ImageBitmap;
  cube: Model;
  exit: Model;
  prism: Model;
  skies: Model[];
  elements: ElementArt;
};

async function loadFont(): Promise<void> {
  const font = createTrueTypeFont(readGameFont(await fetchGameAsset("font")));
  const face = new FontFace(GAME_FONT, new Uint8Array(font));
  document.fonts.add(await face.load());
}

async function loadPicture(name: string): Promise<ImageBitmap> {
  const hash = hashToHex(hashAsset(name, TEXTURES_NAMESPACE));
  const image = readTextureImage(await fetchGameAsset(`textures/${hash}`));
  const blob = new Blob([new Uint8Array(image)], { type: "image/png" });
  return createImageBitmap(blob, { colorSpaceConversion: "none", premultiplyAlpha: "none" });
}

async function loadModelByHash(hash: AssetHash): Promise<Model> {
  return readModel(await fetchGameAsset(`models/${hashToHex(hash)}`));
}

function loadModel(name: string): Promise<Model> {
  return loadModelByHash(hashAsset(name, MODELS_NAMESPACE));
}

function isAsset(hash: AssetHash): boolean {
  return hash.name !== NO_ASSET.name || hash.namespace !== NO_ASSET.namespace;
}

/** A model names its first child, and each child its next sibling. */
async function loadModelTree(model: Model): Promise<ModelTree> {
  const children: ModelTree[] = [];
  let next = model.child;
  while (isAsset(next)) {
    const child = await loadModelByHash(next);
    children.push(await loadModelTree(child));
    next = child.sibling;
  }
  return { model, children };
}

async function loadElementArt(): Promise<ElementArt> {
  const names = Object.keys(ELEMENT_MODELS) as (keyof typeof ELEMENT_MODELS)[];
  const [trees, fallingColors, buttonColors, ghostButtonColors, resizerColors] = await Promise.all([
    Promise.all(names.map(async (name) => [name, await loadModelTree(await loadModel(ELEMENT_MODELS[name]))] as const)),
    Promise.all(FALLING_TEXTURES.map(loadPicture)),
    loadPicture("switch"),
    loadPicture("switch_30opacity"),
    loadPicture("shrinker"),
  ]);
  const models = Object.fromEntries(trees) as Record<keyof typeof ELEMENT_MODELS, ModelTree>;
  return { ...models, fallingColors, buttonColors, ghostButtonColors, resizerColors };
}

export async function loadGameArt(): Promise<GameArt> {
  const [blocks, exitColors, prismColors, stars, arrows, cube, exit, prism, skies, elements] = await Promise.all([
    Promise.all(BLOCK_TEXTURES.map(loadPicture)),
    loadPicture("rainbowcube_smooth"),
    loadPicture("rainbowcube"),
    loadPicture("flickering_star"),
    loadPicture("slider"),
    loadModel("cube_idle"),
    loadModel("finish"),
    loadModel("prism"),
    Promise.all(SKY_MODELS.map(loadModel)),
    loadElementArt(),
    loadFont(),
  ]);
  return { blocks, exitColors, prismColors, stars, arrows, cube, exit, prism, skies, elements };
}
