import { type App, Modal, PluginSettingTab, Setting } from "obsidian";
import type ActivityTimelinePlugin from "./main";
import { normalizeTag } from "./stats";
import type { Look, Theme, TopicSource } from "./types";
import { h, icon } from "./ui/dom";
import { tagPill } from "./views/common";
import { I } from "./ui/icons";
import { menuButton, openChoice } from "./ui/menu";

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
    // this page belongs to Obsidian's settings window, so it takes the theme's colours in both looks
    el.addClass("at-settings", "at-obsidian");

    el.appendChild(h("p", { cls: "at-settings-intro", text: "Records what happens in this vault and shows it day by day. The text of your notes is never stored, and all records stay in this vault." }));

    // Appearance
    new Setting(el).setName("Appearance").setHeading();
    this.choice(el, "Look", "Vault Trail’s own colours, type and shapes, or the colours and font of the theme you have installed.", [{ key: "loam", label: "Vault Trail" }, { key: "obsidian", label: "Obsidian theme" }], this.s.look, (k) => (this.s.look = k as Look));
    if (this.s.look === "loam")
      this.choice(el, "Light or dark", "The sun or moon at the top of the view changes this too. The rest of Obsidian stays as it is.", [{ key: "auto", label: "Same as Obsidian" }, { key: "light", label: "Always light" }, { key: "dark", label: "Always dark" }], this.s.theme, (k) => (this.s.theme = k as Theme));

    // Topics
    new Setting(el).setName("Topics").setHeading();
    this.choice(el, "Topics from", "What each day is said to be about, and what the summary counts: the tags of the notes, or their top-level folders.", [{ key: "tags", label: "Tags" }, { key: "folders", label: "Top-level folders" }], this.s.topics, (k) => (this.s.topics = k as TopicSource));
    const nested = this.s.nestedTags;
    new Setting(el)
      .setName("Include nested tags")
      .setDesc("#test also stands for #test/one and #test/two, in topics and in filters. Off, each nested tag is a tag of its own.")
      .controlEl.appendChild(
        this.toggle("Include nested tags", nested, () => {
          this.s.nestedTags = !nested;
          void this.save();
        }),
      );

    // Exclusions
    new Setting(el).setName("Exclusions").setHeading();
    this.chipSetting(el, "Excluded folders", "Changes inside these folders are not recorded.", "Add a folder…", this.s.excludedFolders, (v) => v.replace(/^\/+/, "").replace(/\/*$/, "/"), (list) => (this.s.excludedFolders = list));
    this.chipSetting(el, "Excluded tags", "Notes with any of these tags are not recorded.", "Add a tag…", this.s.excludedTags, (v) => normalizeTag(v), (list) => (this.s.excludedTags = list), (v) => tagPill(this.plugin, v));

    // Recording
    new Setting(el).setName("Recording").setHeading();
    const mins = this.s.mergeMinutes;
    const minsLabel = h("span", { cls: "at-slider-value", text: `${mins} ${mins === 1 ? "minute" : "minutes"}` });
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

    const privSetting = new Setting(el).setName("Privacy mode").setDesc("Record activity without file names or paths. A change then shows only its top-level folder, its tags, the kind of change and its counts.");
    const sw = this.toggle("Privacy mode", this.s.privacy, () => {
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

  /** A setting with a menu of choices. */
  private choice(el: HTMLElement, name: string, desc: string, items: { key: string; label: string }[], cur: string, set: (k: string) => void): void {
    const btn = menuButton(items.find((i) => i.key === cur)?.label ?? "", "choice", (b) =>
      openChoice(el, b, name, items, cur, (k) => {
        set(k);
        void this.save();
      }),
    );
    btn.setAttribute("aria-label", `${name}: ${btn.textContent ?? ""}`);
    new Setting(el).setName(name).setDesc(desc).controlEl.appendChild(btn);
  }

  private toggle(label: string, on: boolean, onClick: () => void): HTMLElement {
    return h("button", { cls: ["at-switch", on && "is-on"], attr: { type: "button", role: "switch", "aria-checked": String(on), "aria-label": label }, on: { click: onClick } }, h("span", { cls: "at-switch-knob" }));
  }

  private chipSetting(el: HTMLElement, name: string, desc: string, placeholder: string, values: string[], norm: (v: string) => string, set: (list: string[]) => void, draw?: (v: string) => HTMLElement): void {
    const setting = new Setting(el).setName(name).setDesc(desc);
    setting.settingEl.addClass("at-setting-block");
    const box = h("div", { cls: "at-chip-input" });
    for (const v of values) {
      box.appendChild(
        h("span", { cls: draw ? "is-tag" : "" }, draw?.(v) ?? v, h("button", { cls: "at-chip-x", attr: { type: "button", "aria-label": `Remove ${v}` }, on: { click: () => { set(values.filter((x) => x !== v)); void this.save(); } } }, icon(I.close, 14))),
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
