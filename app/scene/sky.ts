/**
 * Purpose: draw the game's starry sky behind the map.
 * State: each Sky owns its scene, its camera and the shown theme.
 * Public API: Sky.
 */
import { DoubleSide, Mesh, MeshBasicMaterial, PerspectiveCamera, Scene } from "three";
import type { Camera, WebGLRenderer } from "three";
import type { GameArt } from "../gameArt.ts";
import { createModelGeometry, createTexture } from "./gameModels.ts";

const FIELD_OF_VIEW = 50;
const NEAR_DISTANCE = 0.1;
const FAR_DISTANCE = 100;

export class Sky {
  private readonly scene = new Scene();
  // The map has no perspective, so the sky needs a camera of its own.
  private readonly camera = new PerspectiveCamera(FIELD_OF_VIEW, 1, NEAR_DISTANCE, FAR_DISTANCE);
  private readonly domes: Mesh[][];

  constructor(art: GameArt) {
    const map = createTexture(art.stars);
    const background = new MeshBasicMaterial({ vertexColors: true, side: DoubleSide, depthWrite: false });
    const stars = new MeshBasicMaterial({ map, vertexColors: true, side: DoubleSide, depthWrite: false, transparent: true });
    this.domes = art.skies.map((sky) =>
      sky.meshes.map((mesh, index) => {
        let material = stars;
        if (index === 0) {
          material = background;
        }
        const dome = new Mesh(createModelGeometry(mesh, false), material);
        dome.renderOrder = index;
        return dome;
      }),
    );
    this.scene.add(...this.domes.flat());
  }

  showTheme(theme: number): void {
    this.domes.forEach((dome, index) => {
      for (const mesh of dome) {
        mesh.visible = index === theme;
      }
    });
  }

  render(renderer: WebGLRenderer, viewer: Camera, aspect: number): void {
    if (this.camera.aspect !== aspect) {
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
    }
    this.camera.quaternion.copy(viewer.quaternion);
    renderer.render(this.scene, this.camera);
  }
}
