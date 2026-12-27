/**
 * Purpose: show the explanation behind a ? button.
 * State: the button whose text is shown.
 * Public API: connectInfoButtons, createInfoButton, setInfo.
 *
 * A button carries its text in data-info, one paragraph per line. The page's own popover closes on Escape or a click.
 */
import { getElement } from "./dom.ts";

const POPUP_ID = "info";
const DISTANCE_PIXELS = 8;

export function createInfoButton(subject: string, text: string): HTMLButtonElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "info";
  button.textContent = "?";
  button.ariaLabel = `About ${subject}`;
  button.setAttribute("popovertarget", POPUP_ID);
  setInfo(button, text);
  return button;
}

export function setInfo(button: HTMLButtonElement, text: string): void {
  button.dataset["info"] = text;
  button.hidden = text === "";
}

function placePopup(popup: HTMLElement, button: HTMLElement): void {
  const anchor = button.getBoundingClientRect();
  const { width, height } = popup.getBoundingClientRect();
  let top = anchor.bottom + DISTANCE_PIXELS;
  if (top + height > window.innerHeight) {
    top = Math.max(DISTANCE_PIXELS, anchor.top - DISTANCE_PIXELS - height);
  }
  const left = Math.max(DISTANCE_PIXELS, Math.min(anchor.left, window.innerWidth - width - DISTANCE_PIXELS));
  popup.style.left = `${left}px`;
  popup.style.top = `${top}px`;
}

function fillPopup(popup: HTMLElement, text: string): void {
  const paragraphs = text.split("\n").map((line) => {
    const paragraph = document.createElement("p");
    paragraph.textContent = line;
    return paragraph;
  });
  popup.replaceChildren(...paragraphs);
}

export function connectInfoButtons(): void {
  const popup = getElement(POPUP_ID, HTMLDivElement);
  let shown: HTMLButtonElement | null = null;
  // The click fires before the popover opens.
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element && event.target.closest<HTMLButtonElement>("button.info");
    if (!button) {
      return;
    }
    if (button !== shown && popup.matches(":popover-open")) {
      popup.hidePopover();
    }
    shown = button;
    fillPopup(popup, button.dataset["info"] ?? "");
  });
  popup.addEventListener("toggle", () => {
    if (shown && popup.matches(":popover-open")) {
      placePopup(popup, shown);
    }
  });
}
