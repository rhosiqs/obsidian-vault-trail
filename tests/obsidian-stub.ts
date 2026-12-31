/* Minimal stand-ins for the Obsidian API, enough to load the view modules in tests. */
export class Component {
  registerDomEvent(el: HTMLElement, type: string, fn: (ev: Event) => void): void {
    el.addEventListener(type, fn);
  }
}
export class ItemView extends Component {
  contentEl = document.createElement("div");
  app = { workspace: { requestSaveLayout: () => {} }, vault: { getMarkdownFiles: () => [], getAbstractFileByPath: () => null } };
  constructor(public leaf: unknown) {
    super();
  }
  async setState(): Promise<void> {}
}
export class Plugin extends Component {}
export class PluginSettingTab {}
export class Modal {}
export class Setting {}
export class Notice {
  constructor(public message: string) {}
}
export class TFile {}
export class TFolder {}
export class TAbstractFile {}
export type ViewStateResult = Record<string, never>;
export type WorkspaceLeaf = unknown;
export type MarkdownView = unknown;
export type App = unknown;
export const normalizePath = (p: string): string => p;
export const addIcon = (): void => {};
export const getAllTags = (): string[] => [];
