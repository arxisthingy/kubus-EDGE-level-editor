/**
 * Purpose: put the game's art on the page and size the text to its square lettering.
 * State: none.
 * Public API: showGameArt, keepLettersSharp.
 */
import { SQUARES_PER_EM } from "../src/assets/trueTypeFont.ts";
import { getElement } from "./dom.ts";
import type { GameArt } from "./gameArt.ts";
import { cropPicture, drawPictures } from "./scene/pictures.ts";
import type { ToolName } from "./tools.ts";

const LETTER_LINE_PIXELS = 1.6;
const ARROWS_SIZE = { width: 17, height: 30 };

export function showGameArt(art: GameArt): void {
  const pictures = drawPictures(art);
  for (const label of getElement("tools", HTMLFieldSetElement).querySelectorAll("label")) {
    const tool = label.querySelector("input")!.value as ToolName;
    label.querySelector("img")!.src = pictures[tool];
  }
  const arrows = cropPicture(art.arrows, ARROWS_SIZE.width, ARROWS_SIZE.height);
  document.documentElement.style.setProperty("--arrows", `url("${arrows}")`);
}

function fitTextSize(): void {
  const linePixels = Math.round(LETTER_LINE_PIXELS * window.devicePixelRatio);
  const textSize = (Math.max(linePixels, 1) / window.devicePixelRatio) * SQUARES_PER_EM;
  document.documentElement.style.fontSize = `${textSize}px`;
}

/** The square letters blur unless each square covers whole pixels. */
export function keepLettersSharp(): void {
  fitTextSize();
  // Also fires on zoom and on another screen.
  window.addEventListener("resize", fitTextSize);
}
