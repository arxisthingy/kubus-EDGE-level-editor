/**
 * Purpose: find page elements. A missing one throws.
 * State: none.
 * Public API: getElement, getInput.
 */
export function getElement<Type extends HTMLElement>(id: string, type: new () => Type): Type {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`The page has no ${type.name} called ${id}`);
  }
  return element;
}

export function getInput(form: HTMLFormElement, name: string): HTMLInputElement | HTMLSelectElement {
  const element = form.elements.namedItem(name);
  if (element instanceof HTMLInputElement || element instanceof HTMLSelectElement) {
    return element;
  }
  throw new Error(`The form has no single field called ${name}`);
}
