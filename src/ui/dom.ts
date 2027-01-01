/** A tiny DOM builder, so views work in tests without Obsidian's element helpers. */

type Child = Node | string | number | null | undefined | false;
export interface Attrs {
  cls?: string | (string | false | null | undefined)[];
  text?: string;
  attr?: Record<string, string | number | boolean | null | undefined>;
  style?: Record<string, string | number>;
  on?: Partial<{ [K in keyof HTMLElementEventMap]: (ev: HTMLElementEventMap[K]) => void }>;
}

const SVG_NS = "http://www.w3.org/2000/svg";

function apply(node: Element, a: Attrs | undefined): void {
  if (!a) return;
  if (a.cls) {
    const list = Array.isArray(a.cls) ? a.cls : [a.cls];
    for (const c of list) if (c) for (const part of c.split(/\s+/)) if (part) node.classList.add(part);
  }
  if (a.text !== undefined) node.textContent = a.text;
  if (a.attr) {
    for (const [k, v] of Object.entries(a.attr)) {
      if (v === null || v === undefined || v === false) continue;
      node.setAttribute(k, v === true ? "" : String(v));
    }
  }
  if (a.style) {
    const st = (node as HTMLElement).style;
    for (const [k, v] of Object.entries(a.style)) st.setProperty(k, typeof v === "number" ? `${v}px` : v);
  }
  if (a.on) {
    for (const [k, fn] of Object.entries(a.on)) if (fn) node.addEventListener(k, fn as EventListener);
  }
}

function append(node: Node, children: Child[]): void {
  for (const c of children) {
    if (c === null || c === undefined || c === false) continue;
    node.appendChild(typeof c === "string" || typeof c === "number" ? document.createTextNode(String(c)) : c);
  }
}

export function h<K extends keyof HTMLElementTagNameMap>(tag: K, a?: Attrs | null, ...children: Child[]): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  apply(node, a ?? undefined);
  append(node, children);
  return node;
}

export function s<K extends keyof SVGElementTagNameMap>(tag: K, a?: Attrs | null, ...children: Child[]): SVGElementTagNameMap[K] {
  const node = document.createElementNS(SVG_NS, tag);
  apply(node, a ?? undefined);
  append(node, children);
  return node;
}

/** Stroke icon on a 24-unit grid. */
export function icon(d: string, size = 18, cls = "at-icon"): SVGSVGElement {
  return s("svg", { cls, attr: { width: size, height: size, viewBox: "0 0 24 24", "aria-hidden": "true" } }, s("path", { attr: { d } }));
}

let named = 0;

/**
 * Names an element for screen readers only. Obsidian shows its own tooltip for whatever has an
 * aria-label, and for everything inside it, so an aria-label is only for a control that has no
 * text and no other tooltip. Groups, and controls with a tooltip of their own, are named here.
 */
export function nameFor<T extends Element>(el: T, name: string): T {
  const id = `at-name-${++named}`;
  el.appendChild(h("span", { cls: "at-sr", attr: { id, hidden: true }, text: name }));
  el.setAttribute("aria-labelledby", id);
  return el;
}

/**
 * How much bigger an element is drawn than its own CSS pixels (the view's zoom). Screen
 * rectangles divided by this give positions inside the element.
 */
export function drawScale(el: HTMLElement): number {
  const w = el.offsetWidth;
  const k = w > 0 ? el.getBoundingClientRect().width / w : 1;
  return Number.isFinite(k) && k > 0 ? k : 1;
}
