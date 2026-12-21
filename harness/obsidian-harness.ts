/* Enough of the Obsidian API to draw the settings tab in the screenshot harness. */
export * from "../tests/obsidian-stub";

const P = HTMLElement.prototype as unknown as Record<string, unknown>;
P.empty = function (this: HTMLElement) { this.replaceChildren(); };
P.addClass = function (this: HTMLElement, ...c: string[]) { this.classList.add(...c); };
P.removeClass = function (this: HTMLElement, ...c: string[]) { this.classList.remove(...c); };
P.setText = function (this: HTMLElement, t: string) { this.textContent = t; };

export class PluginSettingTab {
  containerEl = document.createElement("div");
  constructor(public app: unknown, public plugin: unknown) {}
}
export class Modal {
  titleEl = document.createElement("div");
  contentEl = document.createElement("div");
  constructor(public app: unknown) {}
  open(): void {}
  close(): void {}
}
export class Setting {
  settingEl = document.createElement("div");
  infoEl = document.createElement("div");
  nameEl = document.createElement("div");
  descEl = document.createElement("div");
  controlEl = document.createElement("div");
  constructor(parent: HTMLElement) {
    this.settingEl.className = "setting-item";
    this.infoEl.className = "setting-item-info";
    this.nameEl.className = "setting-item-name";
    this.descEl.className = "setting-item-description";
    this.controlEl.className = "setting-item-control";
    this.infoEl.append(this.nameEl, this.descEl);
    this.settingEl.append(this.infoEl, this.controlEl);
    parent.appendChild(this.settingEl);
  }
  setName(t: string): this { this.nameEl.textContent = t; return this; }
  setDesc(t: string): this { this.descEl.textContent = t; return this; }
  setHeading(): this { this.settingEl.classList.add("setting-item-heading"); return this; }
  addButton(cb: (b: { setButtonText: (t: string) => unknown; onClick: (f: () => void) => unknown }) => void): this {
    const btn = document.createElement("button");
    this.controlEl.appendChild(btn);
    const api = { setButtonText: (t: string) => { btn.textContent = t; return api; }, onClick: (f: () => void) => { btn.onclick = f; return api; }, setCta: () => api };
    cb(api);
    return this;
  }
}
