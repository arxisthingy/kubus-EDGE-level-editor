/**
 * Purpose: the game's cube, exit and prism, colored the way the game shows them.
 * State: none.
 * Public API: createCube, createRival, createExit, createPrismParts.
 */
import { Mesh, MeshBasicMaterial } from "three";
import type { Model } from "../../src/model/modelTypes.ts";
import type { GameArt } from "../gameArt.ts";
import { createModelGeometry, createTexture, GAME_MODEL_SIDE } from "./gameModels.ts";
import type { PieceParts } from "./instancedPiece.ts";

/** One of the colors the game's cube flashes through. */
const CUBE_COLOR = "#ffb347";
const RIVAL_COLOR = "#8fd0f2";
const RIVAL_OPACITY = 0.45;
/** The picture has sixteen colors side by side, from red to orange. */
const PRISM_COLOR_SHIFT = 15 / 16;

function getOnlyMesh(model: Model) {
  const mesh = model.meshes[0];
  if (!mesh) {
    throw new Error(`The game's model ${model.name} is empty`);
  }
  return mesh;
}

export function createCube(art: GameArt): Mesh {
  return new Mesh(createModelGeometry(getOnlyMesh(art.cube), true), new MeshBasicMaterial({ vertexColors: true, color: CUBE_COLOR, side: GAME_MODEL_SIDE }));
}

export function createRival(art: GameArt): Mesh {
  const material = new MeshBasicMaterial({ color: RIVAL_COLOR, side: GAME_MODEL_SIDE, transparent: true, opacity: RIVAL_OPACITY, depthWrite: false });
  const rival = new Mesh(createModelGeometry(getOnlyMesh(art.cube), true), material);
  rival.matrixAutoUpdate = false;
  rival.visible = false;
  return rival;
}

export function createExit(art: GameArt): Mesh {
  const material = new MeshBasicMaterial({ map: createTexture(art.exitColors), side: GAME_MODEL_SIDE });
  // The exit lies exactly on top of its blocks.
  material.polygonOffset = true;
  material.polygonOffsetFactor = -1;
  material.polygonOffsetUnits = -1;
  return new Mesh(createModelGeometry(getOnlyMesh(art.exit), true), material);
}

export function createPrismParts(art: GameArt): PieceParts {
  const { uniformScale, scale, translate } = art.prism.transform;
  const geometry = createModelGeometry({ ...getOnlyMesh(art.prism), colors: null }, true);
  geometry.scale(scale.x * uniformScale, scale.y * uniformScale, scale.z * uniformScale);
  geometry.translate(translate.x, translate.y, translate.z);
  const map = createTexture(art.prismColors);
  map.offset.x = PRISM_COLOR_SHIFT;
  return { geometry, material: new MeshBasicMaterial({ map, vertexColors: true, side: GAME_MODEL_SIDE }) };
}
