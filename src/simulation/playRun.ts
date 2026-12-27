/**
 * Purpose: play a map from start to exit: the running parts and the player's cube together.
 * State: owns both, the prisms collected so far, the last checkpoint, and the time and edge time spent.
 * Public API: PlayRun.
 *
 * Losing the cube puts all parts back to how they were at the last checkpoint, or else at the start, as the game does.
 * Prisms stay collected. A checkpoint only counts when it comes later in the map's list than the last one reached.
 */
import { ResizerDirection } from "../level/levelTypes.ts";
import type { Level, Vector } from "../level/levelTypes.ts";
import { MapSimulation } from "./mapSimulation.ts";
import { PlayerMotion } from "./playerMotion.ts";
import { isInTrigger } from "./pressing.ts";
import { ButtonToucher, isCubeOn } from "./touching.ts";

const EXIT_RADIUS = 1;
const RESPAWN_TICKS = 30;
/** Between the centers of the cube and a prism. */
const PRISM_REACH = 0.8;

/** Never runs on, so copies of a run can share it. */
type Reached = { index: number; simulation: MapSimulation };

export class PlayRun {
  simulation: MapSimulation;
  player: PlayerMotion;
  /** One entry per prism. */
  readonly collected: boolean[];
  isFinished = false;
  lostCubes = 0;
  ticks = 0;
  stoodIn: Vector;
  private readonly level: Level;
  private earlierEdgeTicks = 0;
  private reached: Reached | null = null;
  private lostTicks = 0;
  private toucher = new ButtonToucher();

  constructor(level: Level, source: PlayRun | null = null) {
    this.level = level;
    this.stoodIn = source?.stoodIn ?? level.spawnPoint;
    if (source) {
      this.simulation = source.simulation.clone();
      this.player = source.player.clone(this.simulation);
      this.collected = [...source.collected];
      return;
    }
    this.simulation = new MapSimulation(level);
    this.player = new PlayerMotion(level, this.simulation, level.spawnPoint);
    this.collected = level.prisms.map(() => false);
  }

  get edgeTicks(): number {
    return this.earlierEdgeTicks + this.player.edgeTicks;
  }

  get prismCount(): number {
    return this.collected.filter(Boolean).length;
  }

  clone(): PlayRun {
    const copy = new PlayRun(this.level, this);
    copy.isFinished = this.isFinished;
    copy.lostCubes = this.lostCubes;
    copy.ticks = this.ticks;
    copy.earlierEdgeTicks = this.earlierEdgeTicks;
    copy.reached = this.reached;
    copy.lostTicks = this.lostTicks;
    copy.toucher = this.toucher.clone();
    return copy;
  }

  /** Leaves out where the cube is. */
  describeMoment(): string {
    const prisms = this.collected.map(Number).join("");
    return [prisms, this.toucher.describe(), this.simulation.describeMoment()].join("|");
  }

  tick(heldDirection: number | null): void {
    if (this.isFinished) {
      return;
    }
    this.ticks++;
    this.simulation.tick();
    if (this.player.isLost) {
      this.waitForNextCube();
      return;
    }
    this.player.tick(heldDirection);
    this.collectPrisms();
    if (this.player.isResting) {
      this.touchParts();
    } else {
      this.toucher.rollOff(this.simulation);
    }
  }

  private waitForNextCube(): void {
    this.lostTicks++;
    if (this.lostTicks < RESPAWN_TICKS) {
      return;
    }
    this.lostTicks = 0;
    this.lostCubes++;
    this.earlierEdgeTicks += this.player.edgeTicks;
    this.toucher = new ButtonToucher();
    let start = this.level.spawnPoint;
    if (this.reached) {
      const { index, simulation } = this.reached;
      const checkpoint = this.level.checkpoints[index]!;
      this.simulation = simulation.clone();
      start = { ...checkpoint.position, z: checkpoint.respawnZ };
    } else {
      this.simulation = new MapSimulation(this.level);
    }
    this.player = new PlayerMotion(this.level, this.simulation, start);
  }

  private collectPrisms(): void {
    const { x, y, z, size } = this.player.box;
    const middle = size / 2;
    this.level.prisms.forEach(({ position }, index) => {
      const isNear =
        Math.abs(x + middle - position.x - 0.5) < PRISM_REACH &&
        Math.abs(y + middle - position.y - 0.5) < PRISM_REACH &&
        Math.abs(z + middle - position.z - 0.5) < PRISM_REACH;
      if (isNear) {
        this.collected[index] = true;
      }
    });
  }

  private touchParts(): void {
    this.toucher.touch(this.level, this.simulation, this.player.box);
    this.touchFalling();
    const cell = this.getCell();
    this.stoodIn = cell;
    this.level.otherCubes.forEach((cube, index) => {
      if (isInTrigger(cube, cell)) {
        this.simulation.press({ kind: "shadow", index });
      }
    });
    this.touchZones(cell);
    this.touchResizers();
  }

  private getCell(): Vector {
    const { x, y, z, size } = this.player.box;
    return { x: Math.floor(x + size / 2), y: Math.floor(y + size / 2), z: Math.round(z) };
  }

  private touchFalling(): void {
    this.level.fallingPlatforms.forEach(({ position }, index) => {
      if (isCubeOn(this.player.box, position)) {
        this.simulation.press({ kind: "falling", index });
      }
    });
  }

  private touchZones(cell: Vector): void {
    const { exitPoint, checkpoints } = this.level;
    const isIn = (middle: Vector, radiusX: number, radiusY: number) => {
      return Math.abs(cell.x - middle.x) <= radiusX && Math.abs(cell.y - middle.y) <= radiusY && cell.z === middle.z;
    };
    this.isFinished = isIn(exitPoint, EXIT_RADIUS, EXIT_RADIUS);
    const lastIndex = this.reached?.index ?? -1;
    const index = checkpoints.findIndex(({ position, radiusX, radiusY }, place) => place > lastIndex && isIn(position, radiusX, radiusY));
    if (index >= 0) {
      this.reached = { index, simulation: this.simulation.clone() };
    }
  }

  private touchResizers(): void {
    const resizer = this.level.resizers.find(({ position }) => isCubeOn(this.player.box, position));
    const isMini = resizer?.direction === ResizerDirection.Shrink;
    if (!resizer || isMini === this.player.isMini) {
      return;
    }
    this.player.settle();
    this.player.resize(isMini);
  }
}
