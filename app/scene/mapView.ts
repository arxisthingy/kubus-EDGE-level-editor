/**
 * Purpose: show the map in 3D and turn pointer positions into rays.
 * State: owns the renderer, camera and scene.
 * Public API: MapView.
 */
import {
  Box3,
  BufferGeometry,
  Mesh,
  MeshBasicMaterial,
  MOUSE,
  OrthographicCamera,
  Raycaster,
  Scene,
  Texture,
  Vector2,
  Vector3,
  WebGLRenderer,
} from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import type { Axis } from "../../src/editor/axisDrag.ts";
import type { Clip } from "../../src/editor/clip.ts";
import type { BuildSteps } from "../../src/editor/buildPlan.ts";
import type { ElementRef } from "../../src/editor/elements.ts";
import type { Ray } from "../../src/editor/mapPicking.ts";
import { cutLevel, getSliceFace, pointAt, startAtSlice } from "../../src/editor/mapSlice.ts";
import type { Pointing, Slice } from "../../src/editor/mapSlice.ts";
import type { Level, LevelSize, Vector } from "../../src/level/levelTypes.ts";
import type { MapSimulation } from "../../src/simulation/mapSimulation.ts";
import type { PlayRun } from "../../src/simulation/playRun.ts";
import type { Pose } from "../../src/simulation/runRecord.ts";
import type { GameArt } from "../gameArt.ts";
import { createBlockGeometry } from "./blockGeometry.ts";
import { ClipGhost } from "./clipGhost.ts";
import type { FloorMark } from "./floorMarks.ts";
import { createTexture } from "./gameModels.ts";
import { AID_LAYER } from "./layers.ts";
import { GamePreview } from "./gamePreview.ts";
import type { PreviewFrame, PreviewTarget } from "./gamePreview.ts";
import { aimCamera, CAMERA_DISTANCE, GAME_VIEW_DIRECTION, measureExtent, VIEW_DIRECTIONS } from "./gameView.ts";
import type { ViewAngle } from "./gameView.ts";
import { MapMarkers } from "./markers.ts";
import type { PreviewArea } from "./markers.ts";
import { MoveArrows } from "./moveArrows.ts";
import { Sky } from "./sky.ts";

/** Paths are hard to see on light blocks. */
const DIMMED_COLOR = "#6d7a82";
const FULL_COLOR = "#ffffff";
/** Flat views have no depth, so the shade tells what lies behind. */
const BEHIND_COLOR = "#56616a";
/** These would point straight at the viewer. */
const HIDDEN_ARROWS: Record<ViewAngle, Axis | null> = { game: null, top: "z", front: "y", side: "x" };
const VIEW_MARGIN = 1.15;
/** Beside the map, for the height slider. */
const CONTROL_ROOM_PIXELS = 80;
const LEAST_FREE_SHARE = 0.5;
/** Share of the remaining distance per cube move. */
const FOLLOW_SHARE = 0.18;
const NEAREST = 1;
const PICTURE_SIZE = { width: 640, height: 400 };
const MAX_POLAR_ANGLE = Math.PI / 2 - 0.05;

function findLabelPlace({ from, to }: PreviewArea): Vector {
  return { x: Math.max(from.x, to.x) + 1, y: Math.min(from.y, to.y), z: Math.max(from.z, to.z) + 1 };
}

export class MapView {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new OrthographicCamera(-1, 1, 1, -1, NEAREST, CAMERA_DISTANCE * 2);
  private readonly controls: OrbitControls;
  /** Drawn last, so a slice never cuts them. */
  private readonly arrowScene = new Scene();
  private readonly blocks = new Mesh(new BufferGeometry(), new MeshBasicMaterial());
  private readonly blocksBehind = new Mesh(new BufferGeometry(), new MeshBasicMaterial({ color: BEHIND_COLOR }));
  private readonly blockTextures: Texture[];
  private readonly markers: MapMarkers;
  private readonly arrows = new MoveArrows();
  private readonly ghost = new ClipGhost();
  private readonly sky: Sky;
  private readonly raycaster = new Raycaster();
  private readonly canvas: HTMLCanvasElement;
  private readonly preview: GamePreview;
  private readonly previewArea: HTMLElement;
  private readonly areaLabel: HTMLElement;
  private labelPlace: Vector | null = null;
  private level: Level | null = null;
  private seen: Level | null = null;
  private slice: Slice | null = null;
  private angle: ViewAngle = "game";
  /** Kept for going back to 3D. */
  private readonly turned = GAME_VIEW_DIRECTION.clone();
  private size: LevelSize = { width: 1, length: 1, height: 1 };
  private readonly step = new Vector3();
  private isFrameRequested = false;

  constructor(canvas: HTMLCanvasElement, previewArea: HTMLElement, areaLabel: HTMLElement, art: GameArt) {
    this.areaLabel = areaLabel;
    this.canvas = canvas;
    this.previewArea = previewArea;
    this.preview = new GamePreview(art);
    this.camera.layers.enable(AID_LAYER);
    this.raycaster.layers.set(AID_LAYER);
    this.blockTextures = art.blocks.map(createTexture);
    this.markers = new MapMarkers(art);
    this.sky = new Sky(art);
    this.renderer = new WebGLRenderer({ canvas, antialias: true });
    this.renderer.setPixelRatio(window.devicePixelRatio);
    // The sky is drawn first and must not be cleared.
    this.renderer.autoClear = false;
    this.arrowScene.add(this.arrows.group);
    this.scene.add(this.blocks, this.blocksBehind, this.markers.group, this.ghost.group, this.preview.cube);
    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.mouseButtons = { LEFT: null, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE };
    this.controls.maxPolarAngle = MAX_POLAR_ANGLE;
    this.controls.addEventListener("change", () => this.requestFrame());
    this.fitCanvas();
    new ResizeObserver(() => this.fitCanvas()).observe(canvas.parentElement!);
  }

  showLevel(level: Level): void {
    this.level = level;
    this.showBlocks(level);
    const map = this.blockTextures[level.theme] ?? this.blockTextures[0]!;
    for (const { material } of [this.blocks, this.blocksBehind]) {
      material.map = map;
      material.needsUpdate = true;
    }
    this.sky.showTheme(level.theme);
    this.size = level.size;
    this.markers.update(level);
    this.requestFrame();
  }

  showSelection(level: Level, selection: ElementRef | null, targets: readonly ElementRef[], plan: BuildSteps | null): void {
    this.markers.showSelection(level, selection, targets, plan);
    this.requestFrame();
  }

  setDimmed(isDimmed: boolean): void {
    let color = FULL_COLOR;
    if (isDimmed) {
      color = DIMMED_COLOR;
    }
    this.blocks.material.color.set(color);
    this.requestFrame();
  }

  /** Null removes it. */
  showGrid(height: number | null): void {
    this.markers.showGrid(height, this.slice);
    this.requestFrame();
  }

  /** Null shows the whole map. */
  setSlice(slice: Slice | null): void {
    if (this.slice?.axis === slice?.axis && this.slice?.cell === slice?.cell) {
      return;
    }
    this.slice = slice;
    if (this.level) {
      this.showBlocks(this.level);
    }
    this.requestFrame();
  }

  setAngle(angle: ViewAngle): void {
    if (this.angle === "game") {
      this.turned.copy(this.camera.position).sub(this.controls.target).normalize();
    }
    this.angle = angle;
    const isFlat = angle !== "game";
    let direction = VIEW_DIRECTIONS[angle];
    this.controls.maxPolarAngle = Math.PI;
    this.controls.mouseButtons.RIGHT = MOUSE.PAN;
    if (!isFlat) {
      direction = this.turned;
      this.controls.maxPolarAngle = MAX_POLAR_ANGLE;
      this.controls.mouseButtons.RIGHT = MOUSE.ROTATE;
    }
    this.controls.enableRotate = !isFlat;
    this.camera.position.copy(this.controls.target).addScaledVector(direction, CAMERA_DISTANCE);
    this.controls.update();
    this.requestFrame();
  }

  get middleCell(): Vector {
    const { x, y, z } = this.controls.target;
    return { x: Math.floor(x), y: Math.floor(z), z: Math.floor(y) };
  }

  point(event: PointerEvent): Pointing {
    let sight = this.getRay(event);
    if (this.slice) {
      sight = startAtSlice(sight, this.slice);
    }
    return pointAt(this.seen!, sight, this.slice);
  }

  get shownSlice(): Slice | null {
    return this.slice;
  }

  private showBlocks(level: Level): void {
    const cut = this.slice && cutLevel(level, this.slice);
    this.seen = cut?.seen ?? level;
    this.blocks.geometry.dispose();
    this.blocks.geometry = createBlockGeometry(cut?.within ?? level);
    this.blocksBehind.visible = cut !== null;
    if (cut) {
      this.blocksBehind.geometry.dispose();
      this.blocksBehind.geometry = createBlockGeometry(cut.behind);
    }
  }

  startMotion(level: Level, simulation: MapSimulation): void {
    this.markers.startMotion(level, simulation);
    this.requestFrame();
  }

  showMotion(): void {
    this.markers.showMotion();
    this.requestFrame();
  }

  showPlayer(run: PlayRun): void {
    this.markers.showPlayer(run);
    this.requestFrame();
  }

  /** Null removes it. */
  showRival(pose: Pose | null): void {
    this.markers.showRival(pose);
    this.requestFrame();
  }

  showLosses(marks: readonly FloorMark[]): void {
    this.markers.showLosses(marks);
    this.requestFrame();
  }

  showRides(marks: readonly FloorMark[]): void {
    this.markers.showRides(marks);
    this.requestFrame();
  }

  /** A PNG without the editor's own marks. */
  async takePicture(): Promise<Uint8Array> {
    const { position, zoom, quaternion } = this.camera.clone();
    const target = this.controls.target.clone();
    const { angle, slice } = this;
    this.angle = "game";
    this.setSlice(null);
    this.markers.setCubeInPicture(true);
    this.camera.layers.disable(AID_LAYER);
    this.renderer.setPixelRatio(1);
    this.setCanvasSize(PICTURE_SIZE.width, PICTURE_SIZE.height);
    this.aimAtWholeMap(0);
    this.renderView(PICTURE_SIZE.width, PICTURE_SIZE.height);
    // Read right after drawing, before the browser clears the canvas.
    const picture = this.canvas.toDataURL("image/png");
    this.markers.setCubeInPicture(false);
    this.camera.layers.enable(AID_LAYER);
    this.renderer.setPixelRatio(window.devicePixelRatio);
    this.controls.target.copy(target);
    this.camera.position.copy(position);
    this.camera.quaternion.copy(quaternion);
    this.camera.zoom = zoom;
    this.angle = angle;
    this.setSlice(slice);
    this.fitCanvas();
    return new Uint8Array(await (await fetch(picture)).arrayBuffer());
  }

  follow({ x, y, z }: Vector): void {
    this.step.set(x, z, y).sub(this.controls.target).multiplyScalar(FOLLOW_SHARE);
    this.moveView(this.step);
  }

  /** Pixels from the view's top left corner. */
  getPagePlace({ x, y, z }: Vector): { left: number; top: number } {
    this.camera.updateMatrixWorld();
    this.step.set(x, z, y).project(this.camera);
    const { clientWidth, clientHeight } = this.canvas;
    return { left: ((this.step.x + 1) / 2) * clientWidth, top: ((1 - this.step.y) / 2) * clientHeight };
  }

  endMotion(level: Level): void {
    this.markers.endMotion(level);
    this.requestFrame();
  }

  setLeftButtonPans(isPanning: boolean): void {
    this.controls.mouseButtons.LEFT = null;
    if (isPanning) {
      this.controls.mouseButtons.LEFT = MOUSE.PAN;
    }
  }

  showPreview(area: PreviewArea | null): void {
    this.markers.showPreview(area);
    this.labelPlace = null;
    if (area?.text) {
      this.areaLabel.textContent = area.text;
      this.labelPlace = findLabelPlace(area);
    }
    this.requestFrame();
  }

  /** Null removes it. */
  showClip(clip: Clip | null): void {
    this.ghost.show(clip);
    this.requestFrame();
  }

  moveClip(place: Vector | null): void {
    this.ghost.moveTo(place);
    this.requestFrame();
  }

  /** Null removes them. */
  showArrows(middle: Vector | null, axes: readonly Axis[] = []): void {
    if (middle) {
      this.arrows.show(middle, axes.filter((axis) => axis !== HIDDEN_ARROWS[this.angle]));
    } else {
      this.arrows.hide();
    }
    this.requestFrame();
  }

  lightArrow(axis: Axis | null): void {
    this.arrows.light(axis);
    this.requestFrame();
  }

  pickArrow(event: PointerEvent): Axis | null {
    this.arrows.fitScreen(this.camera);
    this.aimRaycaster(event);
    return this.arrows.pick(this.raycaster);
  }

  /** Null removes it. */
  showGamePreview(target: PreviewTarget | null): void {
    this.preview.show(target);
    this.requestFrame();
  }

  lookAtCell({ x, y, z }: Vector): void {
    this.moveView(this.step.set(x + 0.5, z + 0.5, y + 0.5).sub(this.controls.target));
  }

  private moveView(step: Vector3): void {
    this.controls.target.add(step);
    this.camera.position.add(step);
    this.controls.update();
    this.requestFrame();
  }

  resetView(): void {
    this.aimAtWholeMap(CONTROL_ROOM_PIXELS);
    this.controls.update();
    this.requestFrame();
  }

  private aimAtWholeMap(sideRoom: number): void {
    const { width, length, height } = this.size;
    this.controls.target.set(width / 2, height / 2, length / 2);
    this.camera.zoom = this.findFittingZoom(sideRoom);
    this.camera.updateProjectionMatrix();
  }

  private getRay(event: PointerEvent): Ray {
    this.aimRaycaster(event);
    const { origin } = this.raycaster.ray;
    let { direction } = this.raycaster.ray;
    if (this.angle !== "game") {
      // Rounding errors would tilt the ray, which then lands far away.
      direction = VIEW_DIRECTIONS[this.angle].clone().round().negate();
    }
    return {
      origin: { x: origin.x, y: origin.z, z: origin.y },
      direction: { x: direction.x, y: direction.z, z: direction.y },
    };
  }

  private aimRaycaster(event: PointerEvent): void {
    const area = this.canvas.getBoundingClientRect();
    const pointer = new Vector2(
      ((event.clientX - area.left) / area.width) * 2 - 1,
      1 - ((event.clientY - area.top) / area.height) * 2,
    );
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(pointer, this.camera);
  }

  private findFittingZoom(sideRoom: number): number {
    const { width, length, height } = this.size;
    this.camera.zoom = 1;
    this.camera.updateProjectionMatrix();
    aimCamera(this.camera, this.controls.target, VIEW_DIRECTIONS[this.angle]);
    const { across, up } = measureExtent(this.camera, new Box3(new Vector3(), new Vector3(width, height, length)));
    const freeShare = Math.max(LEAST_FREE_SHARE, 1 - (sideRoom * 2) / (this.camera.right - this.camera.left));
    return 1 / (Math.max(across / freeShare, up) * VIEW_MARGIN);
  }

  /** One world unit is one pixel at zoom 1, so resizing keeps the scale. */
  private fitCanvas(): void {
    const { clientWidth, clientHeight } = this.canvas.parentElement!;
    if (clientWidth === 0 || clientHeight === 0) {
      return;
    }
    this.setCanvasSize(clientWidth, clientHeight);
    this.render();
  }

  private setCanvasSize(width: number, height: number): void {
    this.renderer.setSize(width, height, false);
    this.camera.left = -width / 2;
    this.camera.right = width / 2;
    this.camera.top = height / 2;
    this.camera.bottom = -height / 2;
    this.camera.updateProjectionMatrix();
  }

  private requestFrame(): void {
    if (this.isFrameRequested) {
      return;
    }
    this.isFrameRequested = true;
    requestAnimationFrame(() => {
      this.isFrameRequested = false;
      this.render();
    });
  }

  private cutView(): void {
    let near = NEAREST;
    if (this.slice) {
      const { x, y, z } = this.camera.position;
      near = { x, y: z, z: y }[this.slice.axis] - getSliceFace(this.slice);
    }
    this.setNear(near);
  }

  private setNear(near: number): void {
    if (near !== this.camera.near) {
      this.camera.near = near;
      this.camera.updateProjectionMatrix();
    }
  }

  private placeLabel(): void {
    this.areaLabel.hidden = this.labelPlace === null;
    if (this.labelPlace) {
      const { left, top } = this.getPagePlace(this.labelPlace);
      this.areaLabel.style.translate = `calc(${left}px + 1rem) calc(${top}px - 50%)`;
    }
  }

  private render(): void {
    this.cutView();
    this.placeLabel();
    this.arrows.fitScreen(this.camera);
    this.markers.fitScreen(this.camera);
    const { clientWidth, clientHeight } = this.canvas;
    this.renderView(clientWidth, clientHeight);
    this.preview.render(this.renderer, this.scene, this.sky, this.getPreviewFrame());
  }

  private renderView(width: number, height: number): void {
    this.renderer.setViewport(0, 0, width, height);
    this.renderer.clear();
    this.sky.render(this.renderer, this.camera, width / height);
    this.renderer.clearDepth();
    this.renderer.render(this.scene, this.camera);
    if (this.arrows.group.visible) {
      const { near } = this.camera;
      this.setNear(NEAREST);
      this.renderer.render(this.arrowScene, this.camera);
      this.setNear(near);
    }
  }

  private getPreviewFrame(): PreviewFrame {
    const outer = this.canvas.getBoundingClientRect();
    const inner = this.previewArea.getBoundingClientRect();
    return { left: inner.left - outer.left, bottom: outer.bottom - inner.bottom, width: inner.width, height: inner.height };
  }
}
