/**
 * Purpose: draw a path as small cubes ending in a stepped arrow.
 * State: each PathDrawing owns one set of paths, and collects the next set until finish.
 * Public API: PathDrawing.
 */
import { Group, InstancedMesh, Matrix4, MeshBasicMaterial, Quaternion, Vector3 } from "three";
import type { Mesh } from "three";
import type { Vector } from "../../src/level/levelTypes.ts";
import { AID_LAYER } from "./layers.ts";
import { createDepthReset, createShadedBox } from "./solidBox.ts";

const CUBE_SIZE = 0.13;
const CUBE_DISTANCE = 0.5;
/** From back to tip, in blocks. */
const HEAD_STEPS = [
  { length: 0.16, width: 0.5 },
  { length: 0.16, width: 0.34 },
  { length: 0.16, width: 0.18 },
];
const HEAD_LENGTH = HEAD_STEPS.reduce((total, step) => total + step.length, 0);
/** Shorter ways are climbs, too small for an arrow. */
const SHORTEST_ARROW_WAY = 0.5;
/** Longer ways get a second arrow, so their end need not be in view. */
const LONGEST_SINGLE_ARROW_WAY = 4;
/** Past the middle, so arrows there and back do not overlap. */
const EXTRA_ARROW_PART = 0.65;
const SMALLEST_TURN = 1e-6;
const FORWARD = new Vector3(1, 0, 0);

export type PathStyle = { color: string; isAlwaysVisible: boolean; drawOrder: number };

export class PathDrawing {
  readonly group = new Group();
  private readonly geometry = createShadedBox(1, 1, 1);
  private readonly material: MeshBasicMaterial;
  private readonly drawOrder: number;
  private readonly depthReset: Mesh | null = null;
  private mesh: InstancedMesh | null = null;
  private boxes: Matrix4[] = [];

  constructor({ color, isAlwaysVisible, drawOrder }: PathStyle) {
    this.drawOrder = drawOrder;
    this.material = new MeshBasicMaterial({ color, vertexColors: true, transparent: isAlwaysVisible });
    this.group.visible = false;
    if (isAlwaysVisible) {
      this.depthReset = createDepthReset(drawOrder);
      this.depthReset.layers.set(AID_LAYER);
      this.group.add(this.depthReset);
    }
  }

  add(places: readonly Vector[]): void {
    const points = places.map(({ x, y, z }) => new Vector3(x, z, y));
    for (let index = 1; index < points.length; index++) {
      this.addWay(points[index - 1]!, points[index]!, points[index + 1]);
    }
  }

  finish(): void {
    if (this.mesh) {
      this.group.remove(this.mesh);
      this.mesh.dispose();
      this.mesh = null;
    }
    const { boxes } = this;
    this.boxes = [];
    this.group.visible = boxes.length > 0;
    if (boxes.length === 0) {
      return;
    }
    const mesh = new InstancedMesh(this.geometry, this.material, boxes.length);
    boxes.forEach((box, index) => mesh.setMatrixAt(index, box));
    mesh.frustumCulled = false;
    mesh.renderOrder = this.drawOrder;
    mesh.layers.set(AID_LAYER);
    this.mesh = mesh;
    this.group.add(mesh);
  }

  private addWay(from: Vector3, to: Vector3, next: Vector3 | undefined): void {
    const length = from.distanceTo(to);
    if (length === 0) {
      return;
    }
    const heading = to.clone().sub(from).divideScalar(length);
    // One arrow per straight part.
    const goesOn = next !== undefined && next.clone().sub(to).normalize().distanceTo(heading) < SMALLEST_TURN;
    const tips: number[] = [];
    if (!goesOn && length >= SHORTEST_ARROW_WAY) {
      tips.push(length);
    }
    if (length > LONGEST_SINGLE_ARROW_WAY) {
      tips.push(length * EXTRA_ARROW_PART);
    }
    const turn = new Quaternion().setFromUnitVectors(FORWARD, heading);
    tips.forEach((tip) => this.addHead(from, heading, turn, tip));
    this.addCubes(from, heading, turn, length, tips);
  }

  private addCubes(from: Vector3, heading: Vector3, turn: Quaternion, length: number, tips: readonly number[]): void {
    const count = Math.max(1, Math.round(length / CUBE_DISTANCE));
    for (let index = 0; index <= count; index++) {
      const distance = (length * index) / count;
      const isInHead = tips.some((tip) => distance > tip - HEAD_LENGTH - CUBE_SIZE && distance <= tip + CUBE_SIZE);
      if (!isInHead) {
        this.addBox(from, heading, turn, distance, { length: CUBE_SIZE, width: CUBE_SIZE });
      }
    }
  }

  private addHead(from: Vector3, heading: Vector3, turn: Quaternion, tip: number): void {
    let back = tip - HEAD_LENGTH;
    for (const step of HEAD_STEPS) {
      this.addBox(from, heading, turn, back + step.length / 2, step);
      back += step.length;
    }
  }

  private addBox(from: Vector3, heading: Vector3, turn: Quaternion, distance: number, { length, width }: { length: number; width: number }): void {
    const place = from.clone().addScaledVector(heading, distance);
    this.boxes.push(new Matrix4().compose(place, turn, new Vector3(length, width, width)));
  }
}
