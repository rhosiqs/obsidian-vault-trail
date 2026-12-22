import { type App, Modal, PluginSettingTab, Setting } from "obsidian";
import type ActivityTimelinePlugin from "./main";
import { GREY_PRESET, LANE_PRESETS, laneColor, presetFor } from "./lanes";
import { normalizeTag } from "./stats";
import { NO_TAG } from "./model";
import { MAX_LANES, type LaneDef, type LaneMode, type LaneSource } from "./types";
import { h, icon } from "./ui/dom";
import { I } from "./ui/icons";
import { menuButton, menuTitle, openChoice, Popover } from "./ui/menu";

/**
 * Reads a typed hex colour. Takes "#56b4e9", "56B4E9", "#5be", a pasted "Hex #56B4E9", a
 * full-width ＃ and stray spaces. Returns "#RRGGBB" in capitals, or null.
 */
export function parseHex(raw: string): string | null {
  let v = raw.normalize("NFKC").trim().replace(/^hex\s*[:=]?\s*/i, "").replace(/\s+/g, "");
  if (v.startsWith("#")) v = v.slice(1);
  if (!/^[0-9a-f]{3}([0-9a-f]{3})?$/i.test(v)) return null;
  if (v.length === 3) v = v.split("").map((c) => c + c).join("");
  return `#${v.toUpperCase()}`;
}

/** Preset names by number; 8, the grey, is kept for the No tag lane. */
const PRESET_NAMES: Record<number, string> = { 1: "Orange", 2: "Sky blue", 3: "Bluish green", 4: "Yellow", 5: "Blue", 6: "Vermilion", 7: "Reddish purple", 8: "Grey", 9: "Violet", 10: "Brick", 11: "Leaf green", 12: "Sand", 13: "Teal" };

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
    const mode = this.s.laneMode[src];
    const what = src === "tags" ? "tags" : "folders";
    const modeDesc: Record<LaneMode, string> = {
      auto: `Auto: Vault Trail picks every lane: the ${what} with the most changes in the last 90 days, then the ones on the most notes. A narrow pane shows fewer.`,
      mixed: `Mixed: the ${what} you pin always get a lane, in your order and colours; Auto picks the rest, up to Most lanes.`,
      manual: `Manual: only the ${what} in the list below, up to ${MAX_LANES}.`,
    };
    new Setting(el)
      .setName("Choose lanes")
      .setDesc(modeDesc[mode])
      .controlEl.appendChild(
        this.segment("Choose lanes", [{ key: "auto", label: "Auto" }, { key: "mixed", label: "Mixed" }, { key: "manual", label: "Manual" }], mode, (k) => void this.setMode(src, k as LaneMode)),
      );
    if (mode !== "manual") {
      const max = this.s.autoMax;
      const maxLabel = h("span", { cls: "at-mono at-slider-value", text: `${max} lanes` });
      const maxSlider = h("input", { cls: "at-slider", attr: { type: "range", min: 3, max: MAX_LANES, step: 1, value: max, "aria-label": "Most lanes in Auto mode" } });
      maxSlider.value = String(max);
      maxSlider.addEventListener("input", () => (maxLabel.textContent = `${maxSlider.value} lanes`));
      maxSlider.addEventListener("change", () => {
        this.s.autoMax = Number(maxSlider.value);
        void this.save();
      });
      new Setting(el).setName("Most lanes").setDesc(mode === "mixed" ? "Pinned lanes plus Auto's picks come to at most this many, when the pane is wide enough." : "Auto shows up to this many when the pane is wide enough.").controlEl.append(maxSlider, maxLabel);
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
    privSetting.settingEl.addClass("at-setting-top");

    // the choice sits in the Privacy mode row's own text column, so it lines up with its name and
    // description; plain elements, not buttons, so Obsidian's button styles can't shift it
    const scope = h("div", { cls: "at-radio-group", attr: { role: "radiogroup", "aria-label": "When privacy mode is turned on" } });
    const radio = (key: "new" | "all", label: string): HTMLElement => {
      const on = this.s.privacyScope === key;
      const pick = (): void => {
        this.s.privacyScope = key;
        void this.save();
      };
      return h(
        "div",
        {
          cls: ["at-radio", on && "is-on"],
          attr: { role: "radio", "aria-checked": String(on), tabindex: on ? "0" : "-1" },
          on: {
            click: pick,
            keydown: (ev: KeyboardEvent) => {
              if (ev.key === " " || ev.key === "Enter") {
                ev.preventDefault();
                pick();
              } else if (["ArrowDown", "ArrowUp", "ArrowLeft", "ArrowRight"].includes(ev.key)) {
                ev.preventDefault();
                this.s.privacyScope = key === "new" ? "all" : "new";
                void this.save();
              }
            },
          },
        },
        h("span", { cls: "at-radio-dot", attr: { "aria-hidden": "true" } }),
        h("span", { cls: "at-radio-label", text: label }),
      );
    };
    scope.append(radio("new", "Apply to new records only"), radio("all", "Also remove file names from existing records (can’t be undone)"));
    privSetting.infoEl.appendChild(h("div", { cls: "at-privacy-scope" }, h("div", { cls: "at-privacy-scope-title", text: "When privacy mode is turned on" }), scope));
    if (this.s.privacy && this.s.privacyScope === "all") {
      const scopeSetting = new Setting(el).setDesc("Names already recorded are kept until you turn privacy mode off and on again, or remove them now.");
      scopeSetting.settingEl.addClass("at-setting-sub");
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

  /** Switching to Manual starts from the lanes Auto shows now, so nothing jumps. Mixed keeps the list as its pinned lanes. */
  private async setMode(src: LaneSource, mode: LaneMode): Promise<void> {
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
    // editing the list in Auto makes it Manual; Mixed stays Mixed
    if (this.s.laneMode[src] === "auto") this.s.laneMode = { ...this.s.laneMode, [src]: "manual" };
    await this.save();
  }

  private laneList(el: HTMLElement, src: LaneSource): void {
    const mode = this.s.laneMode[src];
    const auto = mode === "auto";
    const all = this.lanesFor(src);
    // in Mixed the list holds only the pinned lanes; Auto's picks follow them
    const lanes = mode === "mixed" ? (src === "tags" ? this.s.tagLanes : this.s.folderLanes).map((d) => ({ ...d })) : all;
    const label0 = (k: string): string => (src === "folders" ? (k === "" ? "Vault root" : k) : k === "" ? "No tag" : k);
    if (auto) {
      const setting = new Setting(el).setName("Lanes now").setDesc("What Auto picks today, in a wide pane. Switch to Manual to reorder, recolour or change them.");
      setting.settingEl.addClass("at-setting-block");
      const list = h(
        "div",
        { cls: "at-auto-lanes" },
        ...lanes.map((l, i) => h("span", { cls: "at-auto-lane" }, h("span", { cls: "at-side-dot", style: { background: laneColor(l.color, i, src === "tags" && l.key === NO_TAG) } }), label0(l.key))),
      );
      if (!lanes.length) list.appendChild(h("span", { cls: "at-faint", text: src === "tags" ? "No tags found in this vault yet." : "No folders found in this vault yet." }));
      setting.settingEl.appendChild(h("div", { cls: "at-setting-wide" }, list));
      return;
    }
    const setting = new Setting(el)
      .setName(mode === "mixed" ? "Pinned lanes" : "Lanes")
      .setDesc(mode === "mixed" ? "These always get a lane, top to bottom in the order shown. Drag to reorder; click a swatch to change its colour." : `Up to ${MAX_LANES} lanes, top to bottom in the order shown. Drag to reorder; click a swatch to change its colour.`);
    setting.settingEl.addClass("at-setting-block");
    const list = h("div", { cls: "at-lane-list", attr: { role: "list" } });
    const label = (k: string): string => (src === "folders" ? (k === "" ? "Vault root" : k) : k === "" ? "No tag" : k);
    lanes.forEach((l, i) => {
      const color = laneColor(l.color, i, src === "tags" && l.key === NO_TAG);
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
      h("span", { cls: "at-faint", text: full ? `${MAX_LANES} of ${MAX_LANES} lanes used. Remove one to add another.` : `${lanes.length} of ${MAX_LANES} lanes ${mode === "mixed" ? "pinned" : "used"}.` }),
      mode === "manual" ? h("button", { cls: "at-link", attr: { type: "button" }, text: "Let Vault Trail choose (Auto)", on: { click: () => void this.setMode(src, "auto") } }) : null,
    );
    const autoPart = mode === "mixed" ? all.slice(lanes.length) : [];
    const autoRow =
      mode === "mixed"
        ? h(
            "div",
            { cls: "at-auto-after" },
            h("span", { cls: "at-faint", text: autoPart.length ? "Auto adds now:" : "Auto adds nothing now: the pinned lanes fill Most lanes." }),
            ...autoPart.map((l, i) => h("span", { cls: "at-auto-lane" }, h("span", { cls: "at-side-dot", style: { background: laneColor(l.color, lanes.length + i, src === "tags" && l.key === NO_TAG) } }), label0(l.key))),
          )
        : null;
    setting.settingEl.appendChild(h("div", { cls: "at-setting-wide" }, list, foot, autoRow));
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
    const withColours = lanes.map((l, i) => ({ ...l, color: l.color ?? presetFor(i, src === "tags" && l.key === NO_TAG) }));
    const [x] = withColours.splice(from, 1);
    withColours.splice(to, 0, x);
    await this.setLanes(src, withColours);
  }

  private colourPopover(host: HTMLElement, anchor: HTMLElement, src: LaneSource, lanes: LaneDef[], i: number): void {
    const noTag = src === "tags" && lanes[i].key === NO_TAG;
    const cur = lanes[i].color && !(lanes[i].color === `lane-${GREY_PRESET}` && !noTag) ? (lanes[i].color as string) : presetFor(i, noTag);
    let pop: Popover | null = null;
    const apply = (c: string): void => {
      pop?.close(true);
      const next = lanes.map((l, j) => (j === i ? { ...l, color: c } : l));
      void this.setLanes(src, next);
    };
    const grid = h("div", { cls: "at-preset-grid" });
    // grey only for the No tag lane
    for (const n of noTag ? [GREY_PRESET, ...LANE_PRESETS] : LANE_PRESETS) {
      const name = PRESET_NAMES[n];
      const key = `lane-${n}`;
      const b = h("button", { cls: ["at-preset", cur === key && "is-on"], attr: { type: "button", "aria-label": name, title: name }, style: { background: `var(--at-lane-${n})` } });
      b.addEventListener("click", () => apply(key));
      grid.appendChild(b);
    }
    // start from the current colour, so the field is never an empty box that looks filled in
    const curHex = cur.startsWith("#") ? cur : parseHex(getComputedStyle(host).getPropertyValue(`--at-${cur}`)) ?? "";
    const hex = h("input", { cls: "at-mono at-hex-input", attr: { type: "text", "aria-label": "Hex colour", placeholder: "#RRGGBB", value: curHex, spellcheck: "false" } });
    hex.value = curHex;
    const err = h("span", { cls: "at-hex-err" });
    const tryHex = (): void => {
      const v = parseHex(hex.value);
      if (v) apply(v);
      else err.textContent = hex.value.trim() ? "Use 3 or 6 hex digits, like #56B4E9." : "Type a colour first, like #56B4E9.";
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
