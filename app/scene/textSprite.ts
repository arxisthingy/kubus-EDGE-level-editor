/**
 * Purpose: write short texts in the view with the game's lettering.
 * State: none.
 * Public API: createTextSprite, removeTextSprite.
 */
import { CanvasTexture, Sprite, SpriteMaterial, SRGBColorSpace } from "three";
import { GAME_FONT } from "../gameArt.ts";

const PICTURE_HEIGHT = 64;
/** A multiple of the lettering's ten squares, which stays sharp. */
const FONT_SIZE = 40;
const EDGE = 8;
const SIDE_ROOM = 24;
/** Above everything, also the arrows. */
const DRAW_ORDER = 11;

function setStyle(context: CanvasRenderingContext2D, color: string): void {
  context.font = `${FONT_SIZE}px "${GAME_FONT}"`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.lineWidth = EDGE;
  context.lineJoin = "miter";
  // Keeps the text readable on white blocks.
  context.strokeStyle = "#10181c";
  context.fillStyle = color;
}

export function createTextSprite(text: string, color: string, height: number): Sprite {
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d")!;
  setStyle(context, color);
  canvas.width = Math.max(PICTURE_HEIGHT, Math.ceil(context.measureText(text).width) + SIDE_ROOM);
  canvas.height = PICTURE_HEIGHT;
  // Resizing the canvas resets its style.
  setStyle(context, color);
  context.strokeText(text, canvas.width / 2, PICTURE_HEIGHT / 2);
  context.fillText(text, canvas.width / 2, PICTURE_HEIGHT / 2);
  const map = new CanvasTexture(canvas);
  map.colorSpace = SRGBColorSpace;
  const sprite = new Sprite(new SpriteMaterial({ map, depthTest: false }));
  sprite.scale.set((height * canvas.width) / PICTURE_HEIGHT, height, 1);
  sprite.renderOrder = DRAW_ORDER;
  return sprite;
}

export function removeTextSprite(sprite: Sprite): void {
  sprite.removeFromParent();
  sprite.material.map?.dispose();
  sprite.material.dispose();
}
