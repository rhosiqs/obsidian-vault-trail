import { drawScale, h, icon, nameFor } from "./dom";
import { I } from "./icons";

let current: Popover | null = null;

export function closePopovers(): void {
  current?.close();
}

/** The open popover, when it is drawn inside `container`. */
export function popoverIn(container: HTMLElement): Popover | null {
  return current && container.contains(current.el) ? current : null;
}

export interface PopoverOptions {
  label: string;
  /**
   * Name of the button that opens this popover (its data-pop). With it the popover survives a
   * redraw of the view, so several filters can be ticked in one go, and a change in the vault
   * does not close it.
   */
  key?: string;
  role?: "group" | "dialog" | "menu";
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
    this.el = h("div", { cls: "at-pop", attr: { role: opts.role ?? "group", tabindex: "-1" } }, content);
    nameFor(this.el, opts.label);
    if (opts.width) this.el.style.width = `${opts.width}px`;
    host.appendChild(this.el);
    this.place();
    this.follow();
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
    const f = opts.focus?.() ?? this.el.querySelector<HTMLElement>("input, button");
    (f ?? this.el).focus();
  }

  place(): void {
    const hr = this.host.getBoundingClientRect();
    const ar = this.anchor.getBoundingClientRect();
    const w = this.el.offsetWidth || 240;
    const k = drawScale(this.host);
    const maxLeft = Math.max(8, this.host.clientWidth - w - 8);
    const left = Math.max(8, Math.min(maxLeft, (ar.left - hr.left) / k + this.host.scrollLeft));
    const top = (ar.bottom - hr.top) / k + 4;
    this.el.style.left = `${left}px`;
    this.el.style.top = `${top + this.host.scrollTop}px`;
    // long lists scroll inside the popover instead of running out of the view
    const room = this.host.clientHeight - top - 12;
    if (this.host.clientHeight) this.el.style.maxHeight = `${Math.max(180, room)}px`;
  }

  /** Keeps the popover at its button when that button scrolls. */
  private follow(): void {
    this.anchor.closest(".at-scroll")?.addEventListener("scroll", () => current === this && this.place(), { passive: true });
  }

  /**
   * Called before the view is redrawn. The function it returns puts the popover at its button in
   * the new drawing, with its focus and scroll positions, or closes it when the button is gone.
   */
  keep(): (root: HTMLElement) => void {
    const active = document.activeElement as HTMLElement | null;
    const focused = active && this.el.contains(active) ? active : null;
    const scrolled = [this.el, ...this.el.querySelectorAll<HTMLElement>("*")].filter((e) => e.scrollTop > 0).map((e) => [e, e.scrollTop] as const);
    return (root) => {
      if (current !== this) return;
      const anchor = this.opts.key ? root.querySelector<HTMLElement>(`[data-pop="${this.opts.key}"]`) : null;
      if (!anchor) {
        this.close();
        return;
      }
      this.host = root;
      this.anchor = anchor;
      root.appendChild(this.el);
      anchor.setAttribute("aria-expanded", "true");
      this.place();
      this.follow();
      for (const [e, top] of scrolled) e.scrollTop = top;
      focused?.focus({ preventScroll: true });
    };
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
    const active = document.activeElement as HTMLElement | null;
    if (active?.tagName === "INPUT" && ev.key !== "ArrowDown") return;
    const items = [...container.querySelectorAll<HTMLElement>(selector)];
    if (!items.length) return;
    ev.preventDefault();
    const i = active ? items.indexOf(active) : -1;
    let n: number;
    if (ev.key === "Home") n = 0;
    else if (ev.key === "End") n = items.length - 1;
    else if (i < 0) n = ev.key === "ArrowDown" ? 0 : items.length - 1;
    else n = Math.max(0, Math.min(items.length - 1, i + (ev.key === "ArrowDown" ? 1 : -1)));
    items[n].focus();
  });
}

export interface CheckItem {
  key: string;
  label: string;
  /** Drawn in place of the label. */
  el?: () => HTMLElement;
  checked: boolean;
  count?: number;
}

export interface CheckGroup {
  title: string;
  items: () => CheckItem[];
  onToggle: (key: string) => void;
  onAll?: () => void;
  onClear: () => void;
}

/** With more items than this a list gets a search field, and is cut when several share one popover. */
const LONG = 8;

function checkRow(it: CheckItem, onPick: () => void): HTMLElement {
  const b = h(
    "button",
    { cls: "at-menu-item", attr: { type: "button", role: "checkbox", "aria-checked": String(it.checked), "data-key": it.key } },
    h("span", { cls: "at-ell" }, it.el?.() ?? it.label),
    it.checked ? icon(I.check) : it.count === undefined ? null : h("span", { cls: "at-menu-count", text: it.count.toLocaleString("en-US") }),
  );
  b.addEventListener("click", onPick);
  return b;
}

/**
 * Tick lists in one popover, such as Tags, or all filters together in a narrow pane. `head` goes
 * on top. Ticking keeps the popover open.
 */
export function openChecklist(host: HTMLElement, anchor: HTMLElement, o: { label: string; key: string; groups: CheckGroup[]; head?: () => HTMLElement[] }): Popover {
  const single = o.groups.length === 1;
  const head = h("div", { cls: "at-menu-head" });
  const list = h("div", { cls: "at-menu-list" });
  const whole = new Set<string>();
  let q = "";
  const long = o.groups.some((g) => g.items().length > LONG);
  const find = long ? h("input", { cls: "at-menu-find", attr: { type: "text", "aria-label": "Find in this list", placeholder: "Find", spellcheck: "false" } }) : null;
  const act = (label: string, name: string, run: () => void): HTMLElement =>
    h("button", { cls: "at-text-btn", attr: { type: "button", "aria-label": name }, text: label, on: { click: () => { run(); render(); } } });

  const render = (): void => {
    const active = document.activeElement as HTMLElement | null;
    const inside = !!active && list.contains(active);
    const focused = inside ? active.dataset.key : undefined;
    const group = active?.closest<HTMLElement>("[data-group]")?.dataset.group;
    const inHead = active ? [...head.querySelectorAll<HTMLElement>("button")].indexOf(active as HTMLButtonElement) : -1;
    head.replaceChildren(...(o.head?.() ?? []));
    list.replaceChildren();
    for (const g of o.groups) {
      const all = g.items();
      const found = all.filter((it) => !q || it.label.toLowerCase().includes(q));
      if (q && !found.length && !single) continue;
      const cut = !single && !q && !whole.has(g.title) && found.length > LONG;
      const shown = cut ? found.filter((it, i) => i < LONG - 2 || it.checked) : found;
      list.appendChild(
        nameFor(h(
          "div",
          { cls: "at-menu-group", attr: { role: "group", "data-group": g.title } },
          h(
            "div",
            { cls: "at-menu-title" },
            h("span", { text: g.title }),
            g.onAll && all.length > 1 ? act("All", `Select all ${g.title.toLowerCase()}`, g.onAll) : null,
            all.some((it) => it.checked) ? act("Clear", `Clear ${g.title.toLowerCase()}`, g.onClear) : null,
          ),
          ...shown.map((it) => checkRow(it, () => { g.onToggle(it.key); render(); })),
          found.length ? null : h("p", { cls: "at-help at-menu-empty", text: q ? "Nothing found" : "Nothing recorded yet" }),
          cut ? h("button", { cls: "at-text-btn", attr: { type: "button" }, text: `Show all ${found.length}`, on: { click: () => { whole.add(g.title); render(); } } }) : null,
        ), g.title),
      );
    }
    if (!list.childElementCount) list.appendChild(h("p", { cls: "at-help at-menu-empty", text: "Nothing found" }));
    // redrawing drops the focus: give it back to the same item, or to the popover so Esc still works
    let next: HTMLElement | null = null;
    if (inHead >= 0) next = head.querySelectorAll<HTMLElement>("button")[inHead] ?? null;
    else if (focused !== undefined) next = list.querySelector<HTMLElement>(`[data-group="${CSS.escape(group ?? "")}"] [data-key="${CSS.escape(focused)}"]`);
    if (inHead >= 0 || inside) (next ?? list.closest<HTMLElement>(".at-pop"))?.focus({ preventScroll: true });
  };
  // the buttons in the head act first; then everything is drawn again with the new state
  head.addEventListener("click", render);
  find?.addEventListener("input", () => {
    q = find.value.trim().toLowerCase();
    render();
  });
  render();
  const content = h("div", { cls: "at-menu" }, head, find, list);
  arrowNav(content, ".at-menu-item");
  return new Popover(host, anchor, content, { label: o.label, key: o.key, width: 248, focus: () => find ?? list.querySelector<HTMLElement>(".at-menu-item") });
}

export interface ChoiceItem {
  key: string;
  label: string;
}

/** Single-select menu. */
export function openChoice(host: HTMLElement, anchor: HTMLElement, title: string, items: ChoiceItem[], selected: string, onPick: (key: string) => void): Popover {
  let pop: Popover | null = null;
  const list = h("div", { cls: "at-menu-list" });
  for (const it of items) {
    const on = it.key === selected;
    const b = h(
      "button",
      { cls: "at-menu-item", attr: { type: "button", role: "menuitemradio", "aria-checked": String(on), "data-key": it.key } },
      h("span", { cls: "at-ell", text: it.label }),
      on ? icon(I.check) : null,
    );
    b.addEventListener("click", () => {
      pop?.close(true);
      onPick(it.key);
    });
    list.appendChild(b);
  }
  const content = h("div", { cls: "at-menu" }, list);
  arrowNav(content, ".at-menu-item");
  pop = new Popover(host, anchor, content, {
    label: title,
    key: anchor.dataset.pop,
    role: "menu",
    width: 240,
    focus: () => list.querySelector<HTMLElement>('[aria-checked="true"]') ?? list.querySelector<HTMLElement>(".at-menu-item"),
  });
  return pop;
}

/** A button that opens a popover and closes it again. `key` names it for popovers that survive a redraw. */
export function menuButton(label: string, key: string, onOpen: (btn: HTMLElement) => void): HTMLButtonElement {
  return opener(h("button", { cls: "at-btn", attr: { type: "button", "data-pop": key, "aria-expanded": "false" } }, label, icon(I.down, 16)), onOpen);
}

/** Makes a button open a popover, and close it when pressed again. */
export function opener<T extends HTMLElement>(b: T, onOpen: (btn: HTMLElement) => void): T {
  b.addEventListener("click", () => {
    if (b.getAttribute("aria-expanded") === "true") closePopovers();
    else onOpen(b);
  });
  return b;
}
