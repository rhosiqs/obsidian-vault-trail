import { drawScale, h, icon } from "./dom";
import { I } from "./icons";

let current: Popover | null = null;

export function closePopovers(): void {
  current?.close();
}

export function popoverOpen(): boolean {
  return current !== null;
}

export interface PopoverOptions {
  label: string;
  role?: "menu" | "dialog";
  width?: number;
  onClose?: () => void;
  /** Element to focus when the popover opens. */
  focus?: () => HTMLElement | null;
}

/** One shell for every menu, picker and popover. */
export class Popover {
  el: HTMLElement;
  private host: HTMLElement;
  private anchor: HTMLElement;
  private opts: PopoverOptions;
  private doc: Document = document;
  /** Pointer and mouse down anywhere outside the popover and its button close it. */
  private onDoc = (ev: Event): void => {
    const t = ev.target as Node;
    if (!this.el.contains(t) && !this.anchor.contains(t)) this.close(false);
  };

  constructor(host: HTMLElement, anchor: HTMLElement, content: HTMLElement, opts: PopoverOptions) {
    current?.close(false);
    this.host = host;
    this.anchor = anchor;
    this.opts = opts;
    this.el = h("div", { cls: "at-pop", attr: { role: opts.role ?? "menu", "aria-label": opts.label, tabindex: "-1" } }, content);
    if (opts.width) this.el.style.width = `${opts.width}px`;
    host.appendChild(this.el);
    this.place();
    anchor.setAttribute("aria-expanded", "true");
    this.el.addEventListener("keydown", (ev) => {
      if (ev.key === "Escape") {
        ev.preventDefault();
        ev.stopPropagation();
        this.close(true);
      }
    });
    // pointerdown as well: Obsidian's settings window can cancel the mousedown that would follow it
    this.doc = host.ownerDocument ?? document;
    window.setTimeout(() => {
      if (current !== this) return;
      this.doc.addEventListener("pointerdown", this.onDoc, true);
      this.doc.addEventListener("mousedown", this.onDoc, true);
    }, 0);
    // eslint-disable-next-line @typescript-eslint/no-this-alias -- one open popover at a time
    current = this;
    const f = opts.focus?.() ?? (this.el.querySelector<HTMLElement>("input, [role^=menuitem], button") as HTMLElement | null);
    (f ?? this.el).focus();
  }

  place(): void {
    const hr = this.host.getBoundingClientRect();
    const ar = this.anchor.getBoundingClientRect();
    const w = this.el.offsetWidth || 232;
    const k = drawScale(this.host);
    let left = (ar.left - hr.left) / k + this.host.scrollLeft;
    const maxLeft = Math.max(4, this.host.clientWidth - w - 4);
    if (left > maxLeft) left = maxLeft;
    if (left < 4) left = 4;
    this.el.style.left = `${left}px`;
    this.el.style.top = `${(ar.bottom - hr.top) / k + this.host.scrollTop + 4}px`;
  }

  close(returnFocus = false): void {
    if (current !== this) return;
    current = null;
    this.doc.removeEventListener("pointerdown", this.onDoc, true);
    this.doc.removeEventListener("mousedown", this.onDoc, true);
    this.el.remove();
    this.anchor.setAttribute("aria-expanded", "false");
    if (returnFocus) this.anchor.focus();
    this.opts.onClose?.();
  }
}

/** Arrow-key movement between a container's items. */
export function arrowNav(container: HTMLElement, selector: string): void {
  container.addEventListener("keydown", (ev) => {
    if (ev.key !== "ArrowDown" && ev.key !== "ArrowUp" && ev.key !== "Home" && ev.key !== "End") return;
    const items = [...container.querySelectorAll<HTMLElement>(selector)].filter((x) => x.offsetParent !== null || !x.hidden);
    if (!items.length) return;
    ev.preventDefault();
    const i = items.indexOf(document.activeElement as HTMLElement);
    let n: number;
    if (ev.key === "Home") n = 0;
    else if (ev.key === "End") n = items.length - 1;
    else if (i < 0) n = ev.key === "ArrowDown" ? 0 : items.length - 1;
    else n = Math.max(0, Math.min(items.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)));
    items[n].focus();
  });
}

export function menuTitle(text: string): HTMLElement {
  return h("div", { cls: "at-pop-title", text });
}

export interface CheckItem {
  key: string;
  label: string;
  checked: boolean;
  count?: number;
  /** Leading colour dot. */
  color?: string;
  /** Leading mark (SVG). */
  mark?: () => SVGSVGElement;
}

export interface ChecklistOptions {
  title: string;
  items: () => CheckItem[];
  onToggle: (key: string) => void;
  onAll?: () => void;
  onClear?: () => void;
  findLabel?: string;
  /** Extra items after a separator (e.g. "Hide estimated entries"). */
  extra?: () => CheckItem[];
  onExtra?: (key: string) => void;
}

function box(on: boolean): HTMLElement {
  return h("span", { cls: ["at-check", on && "is-on"], attr: { "aria-hidden": "true" } }, on ? icon(I.check, 10, "at-icon at-check-icon") : null);
}

function itemButton(it: CheckItem, role: string, toggle: () => void): HTMLElement {
  const b = h(
    "button",
    { cls: "at-pop-item", attr: { type: "button", role, "aria-checked": String(it.checked), "data-key": it.key } },
    box(it.checked),
    it.color ? h("span", { cls: "at-dot", style: { background: it.color }, attr: { "aria-hidden": "true" } }) : null,
    it.mark ? it.mark() : null,
    h("span", { cls: "at-ell", text: it.label }),
    it.count !== undefined ? h("span", { cls: "at-pop-count at-mono", text: String(it.count) }) : null,
  );
  b.addEventListener("click", toggle);
  b.addEventListener("keydown", (ev) => {
    if (ev.key === " ") {
      ev.preventDefault();
      toggle();
    }
  });
  return b;
}

/** Multi-select menu with checkboxes, optional search, Select all / Clear footer. */
export function openChecklist(host: HTMLElement, anchor: HTMLElement, o: ChecklistOptions): Popover {
  const list = h("div", { cls: "at-pop-list" });
  let q = "";
  const find = o.findLabel
    ? h("input", { cls: "at-pop-find-input", attr: { "aria-label": o.findLabel, placeholder: o.findLabel, type: "text" } })
    : null;
  const render = (): void => {
    const focusedKey = (document.activeElement as HTMLElement | null)?.dataset?.key;
    list.replaceChildren();
    const items = o.items().filter((it) => !q || it.label.toLowerCase().includes(q));
    if (!items.length) list.appendChild(h("div", { cls: "at-pop-empty", text: q ? "No matches" : "Nothing recorded yet" }));
    for (const it of items) {
      list.appendChild(itemButton(it, "menuitemcheckbox", () => {
        o.onToggle(it.key);
        render();
      }));
    }
    if (o.extra) {
      list.appendChild(h("div", { cls: "at-pop-sep", attr: { role: "separator" } }));
      for (const it of o.extra()) {
        list.appendChild(itemButton(it, "menuitemcheckbox", () => {
          o.onExtra?.(it.key);
          render();
        }));
      }
    }
    if (focusedKey) list.querySelector<HTMLElement>(`[data-key="${CSS.escape(focusedKey)}"]`)?.focus();
  };
  find?.addEventListener("input", () => {
    q = find.value.trim().toLowerCase();
    render();
  });
  find?.addEventListener("keydown", (ev) => {
    if (ev.key === "ArrowDown") {
      ev.preventDefault();
      list.querySelector<HTMLElement>(".at-pop-item")?.focus();
    }
  });
  render();
  const footer = h(
    "div",
    { cls: "at-pop-foot" },
    o.onAll ? h("button", { cls: "at-link", attr: { type: "button" }, text: "Select all", on: { click: () => { o.onAll?.(); render(); } } }) : null,
    o.onClear ? h("button", { cls: "at-link is-muted", attr: { type: "button" }, text: "Clear", on: { click: () => { o.onClear?.(); render(); } } }) : null,
    h("span", { cls: "at-pop-hint", text: "↑↓ Space Esc" }),
  );
  const content = h(
    "div",
    null,
    menuTitle(o.title),
    find ? h("label", { cls: "at-pop-find" }, icon(I.search, 12), find) : null,
    list,
    footer,
  );
  arrowNav(content, ".at-pop-item");
  return new Popover(host, anchor, content, { label: o.title, role: "menu" });
}

export interface ChoiceItem {
  key: string;
  label: string;
}

/** Single-select menu: amber check mark on the chosen item, Enter chooses. */
export function openChoice(host: HTMLElement, anchor: HTMLElement, title: string, items: ChoiceItem[], selected: string, onPick: (key: string) => void): Popover {
  let pop: Popover | null = null;
  const list = h("div", { cls: "at-pop-list" });
  for (const it of items) {
    const on = it.key === selected;
    const b = h(
      "button",
      { cls: "at-pop-item", attr: { type: "button", role: "menuitemradio", "aria-checked": String(on), "data-key": it.key } },
      h("span", { cls: "at-choice-check", attr: { "aria-hidden": "true" } }, on ? icon(I.check, 14, "at-icon at-accent") : null),
      h("span", { cls: "at-ell", text: it.label }),
    );
    b.addEventListener("click", () => {
      pop?.close(true);
      onPick(it.key);
    });
    list.appendChild(b);
  }
  const content = h("div", null, menuTitle(title), list, h("div", { cls: "at-pop-foot" }, h("span", { cls: "at-pop-hint", text: "↑↓ move · Enter choose · Esc close" })));
  arrowNav(content, ".at-pop-item");
  pop = new Popover(host, anchor, content, {
    label: title,
    role: "menu",
    focus: () => list.querySelector<HTMLElement>('[aria-checked="true"]') ?? list.querySelector<HTMLElement>(".at-pop-item"),
  });
  return pop;
}

/** A button that opens a menu: label, optional count, chevron. */
export function menuButton(label: string, onOpen: (btn: HTMLElement) => void, extraCls = ""): HTMLButtonElement {
  const b = h("button", { cls: ["at-btn", extraCls], attr: { type: "button", "aria-haspopup": "menu", "aria-expanded": "false" } }, h("span", { text: label }), icon(I.down, 12));
  b.addEventListener("click", () => {
    if (b.getAttribute("aria-expanded") === "true") closePopovers();
    else onOpen(b);
  });
  return b;
}
