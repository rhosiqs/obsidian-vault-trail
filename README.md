# Vault Trail

<p align="center">
  <a href="https://github.com/rhosiqs/obsidian-vault-trail/releases/latest"><img alt="version" src="https://img.shields.io/github/v/release/rhosiqs/obsidian-vault-trail?label=version&color=blue"></a>
  <a href="LICENSE"><img alt="license GPL-3.0-only" src="https://img.shields.io/badge/license-GPL--3.0--only-green"></a>
</p>

Vault Trail is an Obsidian desktop plugin that keeps a record of what happens in your vault (which notes you create, edit, delete, rename and move) and shows it as a timeline, a day view and a heatmap.

![Timeline in the main pane, dark](docs/screenshots/timeline-dark.png)

> Every screenshot here is drawn from made-up sample data, not from a real vault.

## Contents

- [What it shows](#what-it-shows)
- [Install](#install)
- [Using it](#using-it)
- [Settings](#settings)
- [How activity is detected](#how-activity-is-detected)
- [Word counts](#word-counts)
- [What is stored, and where](#what-is-stored-and-where)
- [Develop](#develop)
- [Changes](#changes)
- [License](#license)

## What it shows

### Timeline

Days run from newest to oldest, with the date centred on the left. On a long day the date stays at the top while you scroll through its changes. Each **lane** is one tag or one top-level folder, up to 12. A lane is drawn as a violin whose width follows how busy that lane was, stronger in the last 70 days. Every change is a mark on each lane the note belongs to:

| Mark | Meaning |
| --- | --- |
| filled circle | created |
| ring | edited |
| square with a cross | deleted |
| arrowhead | renamed or moved |
| dashed | estimated from file dates |

Mark size follows the amount of change, scaled to your own vault. The card on the right gives the note's name, its [word counts](#word-counts) (green `+338` added, red `−18` removed), the rest of the change such as `2 tasks done · +2 links`, and its tags as small dots. Days with many changes can be folded with the triangle by the date, and older days load as you scroll. A card for a note that was later renamed or moved opens the note where it is now; a card for a note that is no longer in the vault is struck through. A note renamed within the merge interval after it was created (a new "Untitled" note given its name) shows as one new note under its final name.

![Timeline in the main pane, light](docs/screenshots/timeline-light.png)

### Summary panel

In the main pane, Timeline and Day view have a panel on the right:

- **Total notes:** the Markdown notes in the vault right now.
- **Vault size:** the size of all files Obsidian sees in the vault (not its settings folder) in GB, with a bar and a row for each kind of file: Notes, Images, PDF, Audio, Video, Canvas and bases, and Other, each with its size and share. 1 GB = 1,000,000,000 bytes.
- **By event:** counts of Created, Edited, Deleted, Renamed / moved and Batch, each with its own colour. In the timeline these follow the current search and filters; in Day view they cover that day.
- **Lanes:** the Tags / Folders switch and each lane's count.
- **Legend.**

The **›** button folds the panel into a narrow strip that keeps the numbers, and the lane header above the lanes folds into a row of coloured dots. Both are remembered per view.

![Panel and lane header folded](docs/screenshots/timeline-collapsed.png)

### Day view

One day on an hour axis with the same lanes. Quiet hours fold into one row, and an edit session is drawn as a capsule as long as the session. An hour with more cards than fit grows taller, so the lanes run as far as the cards; time on the axis is relative.

![Day view](docs/screenshots/day-view.png)

### Heatmap

One square per day, with 7 days, 30 days, 90 days, Year, YTD and **Custom** spans (Custom asks for a From and a To day, up to five years apart) (weeks start on Sunday) and six metrics: Total activity, Files touched, Words added, Edit sessions, Create / delete / rename and Tasks completed. Hover for a summary of the day; click to open it.

![Heatmap, year](docs/screenshots/heatmap-year.png)

![Heatmap, 90 days, light](docs/screenshots/heatmap-90-light.png)

### Day detail

Every event of one day in time order, with word, task, link and tag changes. Batch operations (for example moving a folder of 42 notes) fold into one group you can open. Stat tiles and the current streak sit on top.

![Day detail](docs/screenshots/day-detail.png)

### Jump to date

Each day with activity shows a circle sized by how many notes changed that day.

![Jump to date](docs/screenshots/jump-to-date.png)

### Sidebar

Everything also works in a narrow right sidebar (about 320–400 px). There the summary panel is left out and the controls fit on one row, so the lanes and cards keep most of the height:

- The view buttons are icons: Timeline, Day view and Heatmap.
- **Search** opens the search field; closing it clears the search.
- **Filters** opens a sheet with the Tags, Folders and Events menus, the Tags / Folders lane switch, zoom and the legend. A small number on the button counts the active filters.
- The lane header starts collapsed to a row of coloured dots. Use the arrow at its right end to open the bar charts; the sidebar remembers this apart from the wide view.
- Day view keeps the date and its arrows on a second row; its lane switch, zoom and legend are under **Lanes and legend**. In the heatmap, the metric and zoom are under **Metric and zoom**.

<img src="docs/screenshots/sidebar.png" alt="Timeline in the sidebar" width="360">

## Install

Vault Trail is desktop only. It is not in the Community plugins list yet.

### From a release (manual)

1. Open the [latest release](https://github.com/rhosiqs/obsidian-vault-trail/releases) and download `main.js`, `manifest.json` and `styles.css`.
2. Put the three files in `<your vault>/.obsidian/plugins/vault-trail/` (make the folder if it isn't there).
3. In Obsidian, open Settings → Community plugins, reload the list if needed, and turn on **Vault Trail**.

To update, replace the three files with the ones from a newer release and reload Obsidian.

### With BRAT

1. Install and turn on the [BRAT](https://github.com/TfTHacker/obsidian42-brat) plugin from Community plugins.
2. In BRAT's settings choose **Add beta plugin** and enter `rhosiqs/obsidian-vault-trail`.
3. Turn on **Vault Trail** in Settings → Community plugins.

BRAT can then keep it up to date.

## Using it

### Opening it

- Click the trail icon in the left ribbon. If Vault Trail is already open, this brings it to the front.
- Or use the command palette. Every command starts with **Vault Trail:**
  - Open timeline
  - Open day view
  - Open heatmap
  - Back to today
  - Jump to date
  - Search file names
  - Zoom in, Zoom out, Reset zoom

You can give any of them a hotkey in Settings → Hotkeys. The view itself has no single-letter shortcuts.

### Moving around

- **Timeline / Day / Heatmap** switch views at the top left.
- Click a card to open the note (Ctrl/Cmd-click or Shift+Enter opens it in a new tab). Click a date to open its Day detail.
- **Back to today** and **Jump to date** move through the timeline; in Day view, ‹ › change the day.
- **Zoom:** the **− 100% +** control at the top right zooms the Vault Trail view only, not the rest of Obsidian (50% to 200%). Ctrl + mouse wheel (Cmd + wheel on a Mac) or a trackpad pinch over the view does the same, and clicking the percentage goes back to 100%. The zoom is remembered.
- Keyboard: ↑/↓ move between cards, Enter opens, Esc leaves the list; ←/→ change day in Day view and Day detail; arrows, Home/End and Enter in the heatmap.

### Search and filters

- **Search file names** narrows the timeline to matching notes.
- **Tags**, **Folders** and **Events** menus filter by tag, top-level folder, event type, or hide estimated entries. Active filters show as chips under the toolbar, with **Clear all**.
- Clicking a lane's header filters by that lane.

### Lanes by tag or folder

Lanes stand for tags or for top-level folders. Switch between them in the summary panel (or the sidebar's Filters sheet, or Settings).

- In tag mode, notes without any tag can have their own **No tag** lane.
- In folder mode, notes outside any folder go to a **Vault root** lane.
- A note with several lane tags gets a mark on every matching lane.
- **Choose lanes** in Settings is **Auto**, **Mixed** or **Manual**:
  - **Auto** (the default): Vault Trail picks every lane: the tags or folders with the most changes in the last 90 days, then the ones on the most notes. It shows up to **Most lanes** (8 to start, up to 12) and fewer when the pane is narrow, so the lanes always fit.
  - **Mixed:** the lanes you pin always show, in your order and colours, and Auto picks the rest up to **Most lanes**. In a narrow pane Auto's lanes go first.
  - **Manual:** you keep a list of up to 12, in your order and colours. Switching to Manual starts from what Auto shows.
- Lane colours: pick a preset or type any hex colour, such as `#56B4E9`. Neutral grey is kept for the **No tag** lane, so tag lanes never get it.
- **Include nested tags** (off by default): with it off, `#test`, `#test/test1` and `#test/test2` are three separate tags. With it on, a lane for `#test` also counts `#test/test1` and `#test/test2`, and filtering by `#test` keeps them too. In Auto mode a tag and its nested tags don't both get a lane.

### Estimated history

Vault Trail can only record what happens while it is running. On first start it offers to build **estimated history** from each note's creation and last-modified dates, so earlier days aren't empty. Estimated entries are drawn dashed, have no word or task counts, and sit below a "Tracking started" line. You can build it again later from Settings.

### Privacy mode

With privacy mode on, new events are recorded without file names or paths; cards show the lane and the kind of change only. A setting chooses whether turning it on also removes names from records you already have (this can't be undone).

### Export

Settings → Data → **Export JSON** or **Export CSV** saves every recorded and estimated entry to a new file in your vault, named like `Vault Trail export 2026-12-21.json`.

## Settings

![Settings](docs/screenshots/settings.png)

- **Look:** *composed* (the plugin's own colours and type, the default) or *Follow Obsidian theme* (your theme's colours and fonts). Light and dark always follow Obsidian.
- **Lanes:** lane source (tags or top-level folders); **Choose lanes** Auto, Mixed or Manual; **Most lanes** for Auto and Mixed; **Include nested tags**; and in Mixed or Manual mode the lane list: up to 12, drag to reorder, pick a preset or any hex colour.
- **Exclusions:** folders and tags whose notes are not recorded.
- **Recording:** the edit-session merge interval (default 10 minutes) and privacy mode.
- **Data:** build estimated history, export JSON / CSV, clear history.

## How activity is detected

Vault Trail keeps its own log from Obsidian's live file events. It does **not** read your notes' created or modified dates, except to build estimated history.

| Event | Source | Recorded |
| --- | --- | --- |
| Created | vault create event, after the vault has loaded | path, time |
| Edited | vault modify event on each save | word, task, link and tag changes against the plugin's last snapshot of that note |
| Deleted | vault delete event | path and the last snapshot's word count |
| Renamed / moved | vault rename event | old path → new path; a different folder counts as moved |
| Edit session | saves to one note closer together than the merge interval | one entry with a start and end time |
| Batch | 10 or more changes of one kind with no gap over 30 seconds, or 3 or more changes to notes not open in the editor (Sync or another app) | one group you can open |

Changes made while Obsidian was closed show up when it next opens, as one edit per note at the note's modified time. Links that Obsidian rewrites in other notes right after a rename are counted on the rename ("3 links updated") rather than as separate edits.

## Word counts

Created, edited and deleted events start their summary with git-style word counts: green **+N** for words added and red **−N** for words removed, on timeline cards, in Day view and in Day detail. A changed word counts as one removed and one added. Words are counted like Obsidian's word count, except that each Chinese, Japanese or Korean character counts as one word, so notes in those languages get useful numbers. A new note shows `+N −0`, a deleted one `+0 −N` (the words it had). Renames, moves and batches show none.

**These numbers are approximate, on purpose.** Telling words added from words removed needs the text from before the change. Vault Trail does not keep copies of your notes to get it:

- While a note is open (or was opened recently), Vault Trail holds its last text **in memory only**, for up to the 200 most recently opened notes, plus the text each note had when its current edit session started. That text is never written to disk and is gone when Obsidian closes.
- Saves that come within the merge interval of each other (10 minutes by default) form one edit session. On each save, the note is compared with how it was **when the session started**, and the session's two numbers are replaced, not added up. So a typo that was saved and then corrected cancels out, and only what is left at the end of the session counts. Changes further apart are separate sessions, each with its own numbers.
- When there is no earlier text in memory (the note was changed by Sync, by another app, while Obsidian was closed, or before it was opened in this session), only the change in the note's word count is known. That shows in grey as **net**, for example `+85 net` or `−40 net`.
- Estimated history shows no counts, since only file dates are known.

Getting exact counts for every change would mean storing a second copy of every note in the plugin's folder: about double the vault's size on disk, and an extra copy of private notes. Vault Trail doesn't do that, so treat the numbers as a quick sense of how much changed, not an exact audit.

## What is stored, and where

Everything stays in your vault. Vault Trail makes no network requests.

- `<vault>/.obsidian/plugins/vault-trail/activity-log.json`: the event records with their counts, plus per-note counts (words, tasks, links, tags) used to work out each change. Those counts are keyed by a hash of the path, so that part holds no file names. **Note text is never stored**; the text used for word counts lives only in memory (see [Word counts](#word-counts)).
- `<vault>/.obsidian/plugins/vault-trail/data.json`: your settings.

Clear history in Settings deletes the records. Privacy mode keeps names out of new records.

## Develop

```bash
npm install
npm run dev        # watch build to main.js
npm test           # unit and rendering tests (vitest + jsdom)
npm run lint
npm run build      # typecheck + production build
npm run harness    # bundles harness/ to view the screens in a browser with sample data
```

The screenshots in `docs/screenshots/` come from `harness/index.html` and `harness/settings.html`, which draw the real views with the sample records in `tests/fixtures.ts`.

Releases are automatic: when a commit on `main` carries a `manifest.json` version that has no release yet, the Release workflow builds the plugin, tags the commit `vX.Y.Z` and publishes a release with the three files (0.x versions are marked as pre-releases). To release, bump the version in the PR with `npm version <x.y.z> --no-git-tag-version` so `manifest.json` and `versions.json` follow.

## Changes

What changed in each version is in [CHANGELOG.md](CHANGELOG.md), and each [release](https://github.com/rhosiqs/obsidian-vault-trail/releases) carries its part as release notes.

## License

[GPL-3.0-only](LICENSE)
