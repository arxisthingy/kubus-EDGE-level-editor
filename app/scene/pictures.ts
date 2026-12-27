/**
 * Purpose: draw the tool pictures once, from the game's own models.
 * State: none. The renderer is released after drawing.
 * Public API: drawPictures, cropPicture, ToolPictures.
 */
import { Box3, BoxGeometry, EdgesGeometry, Group, LineBasicMaterial, LineSegments, Mesh, MeshBasicMaterial, OrthographicCamera, Scene, Vector3, WebGLRenderer } from "three";
import type { Object3D } from "three";
import { createEmptyLevel } from "../../src/level/createLevel.ts";
import type { GameArt } from "../gameArt.ts";
import type { ToolName } from "../tools.ts";
import { createBlockGeometry } from "./blockGeometry.ts";
import { createElementPieces } from "./elementPieces.ts";
import type { PieceParts } from "./instancedPiece.ts";
import { createCube, createExit, createPrismParts } from "./gamePieces.ts";
import { createTexture } from "./gameModels.ts";
import { aimCamera, CAMERA_DISTANCE, measureExtent } from "./gameView.ts";

const TOOL_PICTURE_SIZE = 96;
const PICTURE_MARGIN = 1.04;
const ERASED_OPACITY = 0.25;
const ERASED_EDGE_COLOR = "#262626";
const SELECTED_EDGE_COLOR = "#e06a00";
const SELECTED_EDGE_SCALES = [1, 1.02, 1.04, 1.06];
const MOVED_DISTANCE = 1.4;
const ZONE_PICTURE_HEIGHT = 0.25;

export type ToolPictures = Record<ToolName, string>;

function createBlock(art: GameArt, opacity: number): Group {
  const corner = { x: 0, y: 0, z: 0 };
  const level = createEmptyLevel({ id: 0, title: "", size: { width: 1, length: 1, height: 2 }, spawnPoint: corner, exitPoint: corner });
  // The bottom layer is drawn as half blocks.
  level.collisionLayers[1]!.set(0, 0, true);
  const geometry = createBlockGeometry(level);
  const material = new MeshBasicMaterial({ map: createTexture(art.blocks[1]!), transparent: opacity < 1, opacity });
  const group = new Group();
  group.add(new Mesh(geometry, material));
  return group;
}

function createErasedBlock(art: GameArt): Group {
  const group = createBlock(art, ERASED_OPACITY);
  const block = group.children[0] as Mesh;
  group.add(new LineSegments(new EdgesGeometry(block.geometry), new LineBasicMaterial({ color: ERASED_EDGE_COLOR })));
  return group;
}

function combine(...parts: PieceParts[]): Group {
  const group = new Group();
  for (const { geometry, material } of parts) {
    group.add(new Mesh(geometry, material));
  }
  return group;
}

/** The game has no picture for zones. */
function createZonePicture(art: GameArt, zone: PieceParts): Group {
  const group = createBlock(art, 1);
  const field = new Mesh(zone.geometry, zone.material);
  const top = new Box3().setFromObject(group).max.y;
  field.scale.y = ZONE_PICTURE_HEIGHT;
  field.position.set(0.5, top + ZONE_PICTURE_HEIGHT / 2, 0.5);
  return group.add(field);
}

function createSelectionPicture(art: GameArt): Group {
  const group = createBlock(art, ERASED_OPACITY);
  const color = new LineBasicMaterial({ color: SELECTED_EDGE_COLOR });
  // Lines are one pixel wide, so several are stacked.
  for (const scale of SELECTED_EDGE_SCALES) {
    const edges = new LineSegments(new EdgesGeometry(new BoxGeometry(scale, scale, scale)), color);
    edges.position.set(0.5, 1.5, 0.5);
    group.add(edges);
  }
  return group;
}

function createMovePicture(art: GameArt): Group {
  const group = new Group();
  const moved = createBlock(art, 1);
  moved.position.x = MOVED_DISTANCE;
  return group.add(createErasedBlock(art), moved);
}

function drawPicture(renderer: WebGLRenderer, subject: Object3D): string {
  const scene = new Scene().add(subject);
  const box = new Box3().setFromObject(subject);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 1, CAMERA_DISTANCE * 2);
  aimCamera(camera, box.getCenter(new Vector3()));
  const extent = measureExtent(camera, box);
  const reach = Math.max(extent.across, extent.up) * PICTURE_MARGIN;
  camera.left = -reach;
  camera.right = reach;
  camera.top = reach;
  camera.bottom = -reach;
  camera.updateProjectionMatrix();
  renderer.render(scene, camera);
  return renderer.domElement.toDataURL();
}

export function drawPictures(art: GameArt): ToolPictures {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
  const pieces = createElementPieces(art);
  renderer.setSize(TOOL_PICTURE_SIZE, TOOL_PICTURE_SIZE, false);
  const drawTool = (subject: Object3D) => drawPicture(renderer, subject);
  const pictures = {
    block: drawTool(createBlock(art, 1)),
    erase: drawTool(createErasedBlock(art)),
    spawn: drawTool(createCube(art)),
    exit: drawTool(createExit(art)),
    prism: drawTool(combine(createPrismParts(art))),
    select: drawTool(createSelectionPicture(art)),
    platform: drawTool(combine(pieces.platform, pieces.platformEdges)),
    falling: drawTool(combine(pieces.falling)),
    button: drawTool(combine(pieces.button)),
    bumper: drawTool(combine(pieces.bumper, pieces.pushingSides.south)),
    checkpoint: drawTool(createZonePicture(art, pieces.zones.checkpoint)),
    resizer: drawTool(combine(pieces.shrinker)),
    camera: drawTool(createZonePicture(art, pieces.zones.camera)),
    shadow: drawTool(combine(pieces.shadowCube)),
    move: drawTool(createMovePicture(art)),
  };
  renderer.dispose();
  renderer.forceContextLoss();
  return pictures;
}

/** The picture sits in the top left of a larger empty image. */
export function cropPicture(image: ImageBitmap, width: number, height: number): string {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")!.drawImage(image, 0, 0);
  return canvas.toDataURL();
}
