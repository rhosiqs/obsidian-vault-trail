import { type App, Modal, PluginSettingTab, Setting } from "obsidian";
import type ActivityTimelinePlugin from "./main";
import { laneColor } from "./lanes";
import { normalizeTag } from "./stats";
import { MAX_LANES, type LaneDef, type LaneSource } from "./types";
import { h, icon } from "./ui/dom";
import { I } from "./ui/icons";
import { menuButton, menuTitle, openChoice, Popover } from "./ui/menu";

const PRESETS = ["Orange", "Sky blue", "Bluish green", "Yellow", "Blue", "Vermilion", "Reddish purple", "Grey", "Violet", "Brick", "Leaf green", "Sand"];

class ConfirmModal extends Modal {
  constructor(app: App, private titleText: string, private body: string, private action: string, private onYes: () => void) {
    super(app);
  }

  onOpen(): void {
    this.titleEl.setText(this.titleText);
    this.contentEl.appendChild(h("p", { text: this.body }));
    const row = h("div", { cls: "modal-button-container" });
    const no = h("button", { text: "Cancel", on: { click: () => this.close() } });
    const yes = h("button", { cls: "mod-warning", text: this.action, on: { click: () => { this.close(); this.onYes(); } } });
    row.append(no, yes);
    this.contentEl.appendChild(row);
    no.focus();
  }

  onClose(): void {
    this.contentEl.empty();
  }
}

export class SettingsTab extends PluginSettingTab {
  plugin: ActivityTimelinePlugin;
  private dragFrom: number | null = null;

  constructor(app: App, plugin: ActivityTimelinePlugin) {
    super(app, plugin);
    this.plugin = plugin;
  }

  private get s() {
    return this.plugin.settings;
  }

  private async save(): Promise<void> {
    await this.plugin.saveSettings();
    this.display();
  }

  display(): void {
    const el = this.containerEl;
    const scrollTop = el.scrollTop;
    el.empty();
    el.addClass("at-settings");
    el.removeClass("at-composed", "at-obsidian");
    el.addClass(`at-${this.s.look}`);

    el.appendChild(h("p", { cls: "at-settings-intro", text: "Records what happens in this vault and shows it as a timeline and a heatmap. All records stay in this vault." }));

    // Appearance
    new Setting(el).setName("Appearance").setHeading();
    const lookLabel = this.s.look === "composed" ? "composed (default)" : "Follow Obsidian theme";
    new Setting(el)
      .setName("Look")
      .setDesc("composed is the plugin’s own look: its colours, type and shapes. Follow Obsidian theme uses the colours and fonts of the theme you have installed. Light and dark always follow Obsidian’s setting.")
      .controlEl.appendChild(
        menuButton(lookLabel, (b) =>
          openChoice(el, b, "Look", [{ key: "composed", label: "composed (default)" }, { key: "obsidian", label: "Follow Obsidian theme" }], this.s.look, (k) => {
            this.s.look = k as "composed" | "obsidian";
            void this.save();
          }),
        ),
      );

    // Lanes
    new Setting(el).setName("Lanes").setHeading();
    const src = this.s.laneSource;
    new Setting(el)
      .setName("Lane source")
      .setDesc("What each lane stands for: one tag or one top-level folder.")
      .controlEl.appendChild(
        menuButton(src === "tags" ? "Tags" : "Top-level folders", (b) =>
          openChoice(el, b, "Lane source", [{ key: "tags", label: "Tags" }, { key: "folders", label: "Top-level folders" }], src, (k) => {
            this.s.laneSource = k as LaneSource;
            void this.save();
          }),
        ),
      );
    const auto = this.s.laneMode[src] === "auto";
    const what = src === "tags" ? "tags" : "folders";
    new Setting(el)
      .setName("Choose lanes")
      .setDesc(auto ? `Auto: Vault Trail picks the ${what} with the most changes in the last 90 days, then the ones on the most notes, and shows fewer lanes when the pane is narrow.` : `Manual: the ${what} in the list below, up to ${MAX_LANES}.`)
      .controlEl.appendChild(
        this.segment("Choose lanes", [{ key: "auto", label: "Auto" }, { key: "manual", label: "Manual" }], auto ? "auto" : "manual", (k) => void this.setMode(src, k as "auto" | "manual")),
      );
    if (auto) {
      const max = this.s.autoMax;
      const maxLabel = h("span", { cls: "at-mono at-slider-value", text: `${max} lanes` });
      const maxSlider = h("input", { cls: "at-slider", attr: { type: "range", min: 3, max: MAX_LANES, step: 1, value: max, "aria-label": "Most lanes in Auto mode" } });
      maxSlider.value = String(max);
      maxSlider.addEventListener("input", () => (maxLabel.textContent = `${maxSlider.value} lanes`));
      maxSlider.addEventListener("change", () => {
        this.s.autoMax = Number(maxSlider.value);
        void this.save();
      });
      new Setting(el).setName("Most lanes").setDesc("Auto shows up to this many when the pane is wide enough.").controlEl.append(maxSlider, maxLabel);
    }
    if (src === "tags") {
      const nested = this.s.nestedTags;
      new Setting(el)
        .setName("Include nested tags")
        .setDesc("A lane for #test also counts #test/test1 and #test/test2. Off, each nested tag is its own tag.")
        .controlEl.appendChild(
          this.toggle("Include nested tags", nested, () => {
            this.s.nestedTags = !nested;
            void this.save();
          }),
        );
    }
    this.laneList(el, src);

    // Exclusions
    new Setting(el).setName("Exclusions").setHeading();
    this.chipSetting(el, "Excluded folders", "Changes inside these folders are not recorded.", "Add a folder…", this.s.excludedFolders, (v) => v.replace(/^\/+/, "").replace(/\/*$/, "/"), (list) => (this.s.excludedFolders = list));
    this.chipSetting(el, "Excluded tags", "Notes with any of these tags are not recorded.", "Add a tag…", this.s.excludedTags, (v) => normalizeTag(v), (list) => (this.s.excludedTags = list));

    // Recording
    new Setting(el).setName("Recording").setHeading();
    const mins = this.s.mergeMinutes;
    const minsLabel = h("span", { cls: "at-mono at-slider-value", text: `${mins} ${mins === 1 ? "minute" : "minutes"}` });
    const slider = h("input", { cls: "at-slider", attr: { type: "range", min: 1, max: 60, step: 1, value: mins, "aria-label": "Edit session merge interval in minutes" } });
    slider.value = String(mins);
    slider.addEventListener("input", () => {
      const v = Number(slider.value);
      minsLabel.textContent = `${v} ${v === 1 ? "minute" : "minutes"}`;
    });
    slider.addEventListener("change", () => {
      this.s.mergeMinutes = Number(slider.value);
      void this.plugin.saveSettings();
    });
    const mergeSetting = new Setting(el).setName("Edit session merge interval").setDesc("Saves to the same file closer together than this count as one edit session.");
    mergeSetting.controlEl.append(slider, minsLabel);

    const privSetting = new Setting(el).setName("Privacy mode").setDesc("Record activity without file names or paths. Cards and day details show the lane and the kind of change only.");
    const sw = h("button", { cls: ["at-switch", this.s.privacy && "is-on"], attr: { type: "button", role: "switch", "aria-checked": String(this.s.privacy), "aria-label": "Privacy mode" } }, h("span", { cls: "at-switch-knob" }));
    sw.addEventListener("click", () => {
      const on = !this.s.privacy;
      if (on && this.s.privacyScope === "all") {
        new ConfirmModal(this.app, "Remove file names from existing records?", "Privacy mode is set to also remove file names and paths from everything already recorded. This can’t be undone.", "Remove names", () => {
          void this.plugin.setPrivacy(true, true).then(() => this.display());
        }).open();
        return;
      }
      void this.plugin.setPrivacy(on, false).then(() => this.display());
    });
    privSetting.controlEl.appendChild(sw);

    const scope = h("div", { cls: "at-radio-group", attr: { role: "radiogroup", "aria-label": "When privacy mode is turned on" } });
    const radio = (key: "new" | "all", label: string): HTMLElement => {
      const on = this.s.privacyScope === key;
      const b = h("button", { cls: ["at-radio", on && "is-on"], attr: { type: "button", role: "radio", "aria-checked": String(on) } }, h("span", { cls: "at-radio-dot" }), label);
      b.addEventListener("click", () => {
        this.s.privacyScope = key;
        void this.save();
      });
      return b;
    };
    scope.append(radio("new", "Apply to new records only"), radio("all", "Also remove file names from existing records (can’t be undone)"));
    const scopeSetting = new Setting(el).setName("When privacy mode is turned on");
    scopeSetting.settingEl.addClass("at-setting-sub", "at-setting-block");
    scopeSetting.settingEl.appendChild(h("div", { cls: "at-setting-wide" }, scope));
    if (this.s.privacy && this.s.privacyScope === "all") {
      scopeSetting.descEl.setText("Names already recorded are kept until you turn privacy mode off and on again, or remove them now.");
      scopeSetting.controlEl.appendChild(
        h("button", {
          cls: "at-btn",
          attr: { type: "button" },
          text: "Remove names now",
          on: { click: () => new ConfirmModal(this.app, "Remove file names from existing records?", "This can’t be undone.", "Remove names", () => void this.plugin.setPrivacy(true, true).then(() => this.display())).open() },
        }),
      );
    }

    // Data
    new Setting(el).setName("Data").setHeading();
    new Setting(el)
      .setName("Estimated history")
      .setDesc("Rebuild earlier days from each file’s creation and last-modified dates. Offered once on first run; run it again here at any time.")
      .addButton((b) => b.setButtonText("Build estimated history").onClick(async () => {
        b.setDisabled(true);
        await this.plugin.buildEstimatedHistory();
        b.setDisabled(false);
      }));
    const exp = new Setting(el).setName("Export history").setDesc("Save every recorded and estimated entry to a file in this vault.");
    exp.controlEl.append(
      h("button", { cls: "at-btn", attr: { type: "button" }, on: { click: () => void this.plugin.exportHistory("json") } }, icon(I.download), "Export JSON"),
      h("button", { cls: "at-btn", attr: { type: "button" }, on: { click: () => void this.plugin.exportHistory("csv") } }, icon(I.download), "Export CSV"),
    );
    const clr = new Setting(el).setName("Clear history").setDesc("Delete all recorded and estimated activity. This can’t be undone.");
    clr.controlEl.appendChild(
      h(
        "button",
        {
          cls: "at-btn is-danger",
          attr: { type: "button" },
          on: {
            click: () =>
              new ConfirmModal(this.app, "Clear all activity history?", `This deletes ${this.plugin.log.records.length.toLocaleString("en-US")} recorded and estimated entries. It can’t be undone. Export first if you want a copy.`, "Clear history", () => void this.plugin.clearHistory()).open(),
          },
        },
        icon(I.trash),
        "Clear history…",
      ),
    );
    el.scrollTop = scrollTop;
  }

  private segment(label: string, items: { key: string; label: string }[], cur: string, onPick: (k: string) => void): HTMLElement {
    const wrap = h("div", { cls: "at-seg", attr: { role: "group", "aria-label": label } });
    for (const it of items) {
      const on = it.key === cur;
      wrap.appendChild(h("button", { cls: ["at-seg-item", on && "is-on"], attr: { type: "button", "aria-pressed": String(on) }, text: it.label, on: { click: () => !on && onPick(it.key) } }));
    }
    return wrap;
  }

  private toggle(label: string, on: boolean, onClick: () => void): HTMLElement {
    return h("button", { cls: ["at-switch", on && "is-on"], attr: { type: "button", role: "switch", "aria-checked": String(on), "aria-label": label }, on: { click: onClick } }, h("span", { cls: "at-switch-knob" }));
  }

  /** Switching to Manual starts from the lanes Auto shows now, so nothing jumps. */
  private async setMode(src: LaneSource, mode: "auto" | "manual"): Promise<void> {
    if (mode === "manual") {
      const list = src === "tags" ? this.s.tagLanes : this.s.folderLanes;
      if (!list.length) {
        const picks = this.plugin.laneDefs(src).map((d) => ({ ...d }));
        if (src === "tags") this.s.tagLanes = picks;
        else this.s.folderLanes = picks;
      }
    }
    this.s.laneMode = { ...this.s.laneMode, [src]: mode };
    await this.save();
  }

  private lanesFor(src: LaneSource): LaneDef[] {
    return this.plugin.laneDefs(src).map((d) => ({ ...d }));
  }

  private async setLanes(src: LaneSource, lanes: LaneDef[]): Promise<void> {
    if (src === "tags") this.s.tagLanes = lanes;
    else this.s.folderLanes = lanes;
    this.s.laneMode = { ...this.s.laneMode, [src]: "manual" };
    await this.save();
  }

  private laneList(el: HTMLElement, src: LaneSource): void {
    const lanes = this.lanesFor(src);
    const auto = this.s.laneMode[src] === "auto";
    const label0 = (k: string): string => (src === "folders" ? (k === "" ? "Vault root" : k) : k === "" ? "No tag" : k);
    if (auto) {
      const setting = new Setting(el).setName("Lanes now").setDesc("What Auto picks today, in a wide pane. Switch to Manual to reorder, recolour or change them.");
      setting.settingEl.addClass("at-setting-block");
      const list = h(
        "div",
        { cls: "at-auto-lanes" },
        ...lanes.map((l, i) => h("span", { cls: "at-auto-lane" }, h("span", { cls: "at-side-dot", style: { background: laneColor(l.color, i) } }), label0(l.key))),
      );
      if (!lanes.length) list.appendChild(h("span", { cls: "at-faint", text: src === "tags" ? "No tags found in this vault yet." : "No folders found in this vault yet." }));
      setting.settingEl.appendChild(h("div", { cls: "at-setting-wide" }, list));
      return;
    }
    const setting = new Setting(el)
      .setName("Lanes")
      .setDesc(`Up to ${MAX_LANES} lanes, top to bottom in the order shown. Drag to reorder; click a swatch to change its colour.`);
    setting.settingEl.addClass("at-setting-block");
    const list = h("div", { cls: "at-lane-list", attr: { role: "list" } });
    const label = (k: string): string => (src === "folders" ? (k === "" ? "Vault root" : k) : k === "" ? "No tag" : k);
    lanes.forEach((l, i) => {
      const color = laneColor(l.color, i);
      const swatch = h("button", { cls: "at-swatch-btn", attr: { type: "button", "aria-label": `Lane colour for ${label(l.key)}`, "aria-haspopup": "dialog" }, style: { background: color } });
      swatch.addEventListener("click", () => this.colourPopover(el, swatch, src, lanes, i));
      const row = h(
        "div",
        { cls: "at-lane-row", attr: { role: "listitem", draggable: "true", "data-i": i } },
        h("span", { cls: "at-grip", attr: { "aria-hidden": "true" } }, icon(I.grip, 12)),
        h("span", { cls: "at-mono at-lane-num", text: String(i + 1) }),
        swatch,
        h("span", { cls: "at-ell at-lane-label", text: label(l.key) }),
        h("button", { cls: "at-icon-btn is-small", attr: { type: "button", "aria-label": `Move ${label(l.key)} up`, title: "Move up", disabled: i === 0 }, on: { click: () => void this.move(src, lanes, i, i - 1) } }, icon(I.up, 12)),
        h("button", { cls: "at-icon-btn is-small", attr: { type: "button", "aria-label": `Move ${label(l.key)} down`, title: "Move down", disabled: i === lanes.length - 1 }, on: { click: () => void this.move(src, lanes, i, i + 1) } }, icon(I.down, 12)),
        h("button", { cls: "at-icon-btn is-small", attr: { type: "button", "aria-label": `Remove lane ${label(l.key)}`, title: "Remove lane" }, on: { click: () => void this.setLanes(src, lanes.filter((_, j) => j !== i)) } }, icon(I.close, 12)),
      );
      row.addEventListener("dragstart", (ev) => {
        this.dragFrom = i;
        ev.dataTransfer?.setData("text/plain", String(i));
        row.addClass("is-dragging");
      });
      row.addEventListener("dragend", () => row.removeClass("is-dragging"));
      row.addEventListener("dragover", (ev) => {
        ev.preventDefault();
        row.addClass("is-drop");
      });
      row.addEventListener("dragleave", () => row.removeClass("is-drop"));
      row.addEventListener("drop", (ev) => {
        ev.preventDefault();
        if (this.dragFrom !== null && this.dragFrom !== i) void this.move(src, lanes, this.dragFrom, i);
        this.dragFrom = null;
      });
      list.appendChild(row);
    });
    if (!lanes.length) list.appendChild(h("div", { cls: "at-faint", text: src === "tags" ? "No tags found in this vault yet." : "No folders found in this vault yet." }));

    const full = lanes.length >= MAX_LANES;
    const add = h("button", { cls: "at-btn", attr: { type: "button", disabled: full, "aria-haspopup": "menu" } }, icon(I.plus), "Add lane");
    add.addEventListener("click", () => {
      const used = new Set(lanes.map((l) => l.key));
      const candidates = this.candidates(src).filter((k) => !used.has(k));
      openChoice(el, add, `Add a ${src === "tags" ? "tag" : "folder"} lane`, candidates.map((k) => ({ key: k, label: label(k) })), "", (k) => void this.setLanes(src, [...lanes, { key: k }]));
    });
    const foot = h(
      "div",
      { cls: "at-lane-foot" },
      add,
      h("span", { cls: "at-faint", text: full ? `${MAX_LANES} of ${MAX_LANES} lanes used. Remove one to add another.` : `${lanes.length} of ${MAX_LANES} lanes used.` }),
      h("button", { cls: "at-link", attr: { type: "button" }, text: "Let Vault Trail choose (Auto)", on: { click: () => void this.setMode(src, "auto") } }),
    );
    setting.settingEl.appendChild(h("div", { cls: "at-setting-wide" }, list, foot));
  }

  private candidates(src: LaneSource): string[] {
    const app = this.app;
    if (src === "folders") {
      const out = app.vault.getRoot().children.filter((c) => "children" in c).map((c) => c.name);
      return ["", ...out.sort((a, b) => a.localeCompare(b))];
    }
    const tags = new Set<string>();
    for (const [t] of this.plugin.getIndex().allTags) tags.add(t);
    const mc = app.metadataCache as unknown as { getTags?: () => Record<string, number> };
    for (const t of Object.keys(mc.getTags?.() ?? {})) tags.add(normalizeTag(t));
    return ["", ...[...tags].filter(Boolean).sort()];
  }

  private async move(src: LaneSource, lanes: LaneDef[], from: number, to: number): Promise<void> {
    if (to < 0 || to >= lanes.length) return;
    // keep each lane's colour when it moves
    const withColours = lanes.map((l, i) => ({ ...l, color: l.color ?? `lane-${(i % MAX_LANES) + 1}` }));
    const [x] = withColours.splice(from, 1);
    withColours.splice(to, 0, x);
    await this.setLanes(src, withColours);
  }

  private colourPopover(host: HTMLElement, anchor: HTMLElement, src: LaneSource, lanes: LaneDef[], i: number): void {
    const cur = lanes[i].color ?? `lane-${i + 1}`;
    let pop: Popover | null = null;
    const apply = (c: string): void => {
      pop?.close(true);
      const next = lanes.map((l, j) => (j === i ? { ...l, color: c } : l));
      void this.setLanes(src, next);
    };
    const grid = h("div", { cls: "at-preset-grid" });
    PRESETS.forEach((name, j) => {
      const key = `lane-${j + 1}`;
      const b = h("button", { cls: ["at-preset", cur === key && "is-on"], attr: { type: "button", "aria-label": name, title: name }, style: { background: `var(--at-lane-${j + 1})` } });
      b.addEventListener("click", () => apply(key));
      grid.appendChild(b);
    });
    const hex = h("input", { cls: "at-mono at-hex-input", attr: { type: "text", "aria-label": "Hex colour", placeholder: "#56B4E9", value: cur.startsWith("#") ? cur : "", spellcheck: "false" } });
    const err = h("span", { cls: "at-hex-err" });
    const tryHex = (): void => {
      let v = hex.value.trim();
      if (v && !v.startsWith("#")) v = "#" + v;
      if (/^#[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v)) apply(v.toUpperCase());
      else err.textContent = "Use 3 or 6 hex digits, like #56B4E9.";
    };
    hex.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter") {
        ev.preventDefault();
        tryHex();
      }
    });
    const content = h(
      "div",
      { cls: "at-colour-pop" },
      menuTitle("Lane colour"),
      grid,
      h("label", { cls: "at-pop-find" }, h("span", { cls: "at-faint", text: "Hex" }), hex, h("button", { cls: "at-link", attr: { type: "button" }, text: "Apply", on: { click: tryHex } })),
      err,
      h("p", { cls: "at-pop-note", text: "Pick a preset or type any hex colour. Event types are shown by shape, so any colour works." }),
    );
    pop = new Popover(host, anchor, content, { label: "Lane colour", role: "dialog", width: 248 });
  }

  private chipSetting(el: HTMLElement, name: string, desc: string, placeholder: string, values: string[], norm: (v: string) => string, set: (list: string[]) => void): void {
    const setting = new Setting(el).setName(name).setDesc(desc);
    setting.settingEl.addClass("at-setting-block");
    const box = h("div", { cls: "at-chip-input" });
    for (const v of values) {
      box.appendChild(
        h("span", { cls: "at-chip" }, v, h("button", { cls: "at-chip-x", attr: { type: "button", "aria-label": `Remove ${v}` }, on: { click: () => { set(values.filter((x) => x !== v)); void this.save(); } } }, icon(I.close, 10))),
      );
    }
    const input = h("input", { attr: { type: "text", placeholder, "aria-label": placeholder } });
    input.addEventListener("keydown", (ev) => {
      if (ev.key === "Enter" || ev.key === ",") {
        ev.preventDefault();
        const v = norm(input.value.trim());
        if (v && v !== "/" && !values.includes(v)) {
          set([...values, v]);
          void this.save();
        }
      } else if (ev.key === "Backspace" && !input.value && values.length) {
        set(values.slice(0, -1));
        void this.save();
      }
    });
    box.appendChild(input);
    setting.settingEl.appendChild(h("div", { cls: "at-setting-wide" }, box));
  }
}
