/**
 * Purpose: draw the map the way the game shows it, in a corner of the view.
 * State: owns the preview's camera and cube, and what they look at.
 * Public API: GamePreview, PreviewTarget.
 */
import { MathUtils, PerspectiveCamera, Vector3 } from "three";
import type { Mesh, Scene, WebGLRenderer } from "three";
import type { GameView } from "../../src/editor/gameCamera.ts";
import type { Vector } from "../../src/level/levelTypes.ts";
import type { GameArt } from "../gameArt.ts";
import { createCube } from "./gamePieces.ts";
import { PREVIEW_LAYER } from "./layers.ts";
import type { Sky } from "./sky.ts";

/** The game looks down along a block's diagonal. */
const DIRECTION = new Vector3(1, 1, 1).normalize();
const FAR_MARGIN = 500;
const NEAR_DISTANCE = 1;

export type PreviewTarget = { cell: Vector; view: GameView };
/** Pixels from the bottom left. */
export type PreviewFrame = { left: number; bottom: number; width: number; height: number };

export class GamePreview {
  readonly cube: Mesh;
  private readonly camera = new PerspectiveCamera();
  private readonly middle = new Vector3();
  private isShown = false;

  constructor(art: GameArt) {
    this.cube = createCube(art);
    this.cube.layers.set(PREVIEW_LAYER);
    this.camera.layers.enable(PREVIEW_LAYER);
  }

  show(target: PreviewTarget | null): void {
    this.isShown = target !== null;
    if (!target) {
      return;
    }
    const { cell, view } = target;
    this.middle.set(cell.x + 0.5, cell.z + 0.5, cell.y + 0.5);
    this.cube.position.copy(this.middle);
    // The cube keeps its size, so a wider lens comes closer.
    const distance = view.blocksInView / 2 / Math.tan(MathUtils.degToRad(view.lens) / 2);
    this.camera.fov = view.lens;
    this.camera.near = Math.min(NEAR_DISTANCE, distance / 2);
    this.camera.far = distance + FAR_MARGIN;
    this.camera.position.copy(this.middle).addScaledVector(DIRECTION, distance);
    this.camera.lookAt(this.middle);
  }

  render(renderer: WebGLRenderer, scene: Scene, sky: Sky, frame: PreviewFrame): void {
    if (!this.isShown || frame.width === 0) {
      return;
    }
    const aspect = frame.width / frame.height;
    this.camera.aspect = aspect;
    this.camera.updateProjectionMatrix();
    renderer.setViewport(frame.left, frame.bottom, frame.width, frame.height);
    renderer.setScissor(frame.left, frame.bottom, frame.width, frame.height);
    renderer.setScissorTest(true);
    renderer.clear();
    sky.render(renderer, this.camera, aspect);
    renderer.clearDepth();
    renderer.render(scene, this.camera);
    renderer.setScissorTest(false);
  }
}
