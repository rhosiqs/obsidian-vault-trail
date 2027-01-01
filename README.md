# Vault Trail

<p align="center">
  <a href="https://github.com/rhosiqs/obsidian-vault-trail/releases/latest"><img alt="version" src="https://img.shields.io/github/v/release/rhosiqs/obsidian-vault-trail?label=version&color=blue"></a>
  <a href="LICENSE"><img alt="license GPL-3.0-only" src="https://img.shields.io/badge/license-GPL--3.0--only-green"></a>
</p>

Vault Trail is an Obsidian desktop plugin that keeps a record of what happens in your vault (which notes you create, edit, delete, rename and move) and shows it as a timeline, a calendar (day, week, month) and a heatmap.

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

One card per day, newest first; Saturdays and Sundays have a red date. The heading says what the day was mostly about, taken from the tags (or folders) of the notes you wrote most in, and the line beside it sums the day up: `2 notes, 1 new, +820 −14 words, 2 tasks done`. Below are the files you changed, the largest change first:

- the note's name, with **New** when it was created that day,
- its tags, as coloured capsules, or its folder,
- a bar for the amount of change, on the same scale for every day,
- [word counts](#word-counts) as in a code diff: green for added, red for removed.

Moves, renames and deletions come after what was written, with a few words in place of the counts (`Renamed from Buffers`). Ten or more changes of one kind in a row are one line, such as `42 notes moved`. A day with more than six files shows the four largest; **Show … smaller changes** opens the rest. Older days load as you scroll.

A note that was later renamed or moved opens where it is now; one that is no longer in the vault is struck through. A note renamed within the merge interval after it was created (a new "Untitled" note given its name) shows as one new note under its final name.

![Timeline in the main pane, light](docs/screenshots/timeline-light.png)

### Summary panel

In a pane at least 900 px wide, Timeline and Day view have a panel on the right:

- **Total notes:** the Markdown notes in the vault right now.
- **Topics:** the **Tags / Folders** switch and how many files each tag or folder has. Press one to see only its files.
- **Events:** counts of Created, Edited, Deleted, Renamed or moved, and Batch.
- **Vault size:** the size of all files Obsidian sees in the vault (not its settings folder) in GB, with a bar and a row for each kind of file: Notes, Images, PDF, Audio, Video, Canvas and bases, and Other. 1 GB = 1,000,000,000 bytes.

Beside the timeline, topics and events follow the current search and filters; in Day view they cover that day. The **›** button folds the panel away, remembered per view.

### Calendar

**Day**, **Week** and **Month** show the same record by the clock and by the calendar. The button **Calendar** opens the one you used last.

**Day** has two forms. **Hours** puts each file on an hour axis with a bar for every stretch of work on it, so you can see when you did what. The axis covers the hours in which something happened, and fills the width until you [give the hours more space](#moving-around).

![Day view, hours](docs/screenshots/day-view.png)

**Detail** has the day's figures (events, files, words, tasks, links, tags, edit sessions and the current streak) and every event, newest first. Batches open a few files at a time.

![Day view, detail](docs/screenshots/day-detail.png)

**Week** has seven columns from Sunday to Saturday with a block for every stretch of work, and above them what each day was about and its word counts. Colours tell edited notes, new notes, and everything moved, deleted or changed in a batch apart. Files worked on at the same time stand side by side; where there is no room, one block holds several (`Lab meeting +2`). Estimated entries have no time of day, so they count in the heading only.

![Week view, dark](docs/screenshots/week-dark.png)

**Month** shows each day's word counts and its three largest changes. Hover over a block in either view for its times, topics and counts; click it to open the note, or click the day to open that day.

![Month view, light](docs/screenshots/month-light.png)

### Heatmap

One cell per day, as wide as the pane allows, with 7 days, Month, 90 days, Year, YTD and **Custom** spans (weeks start on Sunday; Custom asks for a From and a To day, up to five years apart) and six metrics: Total activity, Files touched, Words added, Edit sessions, Create / delete / rename and Tasks completed. Saturdays and Sundays are red, as in the timeline. Click a day to open it.

**7 days** and **Month** say in the cell what the day was about: its topic, its files and tasks, and the words added and removed. Month is a calendar month; **‹ ›** go to the months before and after.

The cells share the height of the pane, so the whole heatmap shows without scrolling. In a lower pane each cell keeps the lines that matter most (the date, the words, the topic, then the number of files), and hovering over it shows the rest.

![Heatmap, month, light](docs/screenshots/heatmap-month-light.png)

![Heatmap, 7 days, dark](docs/screenshots/heatmap-week-dark.png)

In the longer spans, and in a pane less than about 970 px wide, the cells are smaller. They carry the date where it fits, and hovering over one shows the summary. Only a very low pane, or a year in a short sidebar, still scrolls.

![Heatmap, year](docs/screenshots/heatmap-year.png)

![Heatmap, 90 days, light](docs/screenshots/heatmap-90-light.png)

### Jump to a day

The calendar marks each day with activity with a dot; a larger dot means more files changed.

![Jump to a day](docs/screenshots/jump-to-date.png)

### Sidebar

Everything also works in a narrow sidebar (from about 260 px). There the summary panel is left out and the controls fit on one row: the views, search and filters are icons, and **View options** (⋯) has the topics switch, zoom and settings.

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
  - Open day view, Open week view, Open month view
  - Open heatmap
  - Back to today
  - Jump to a day
  - Search note names
  - Zoom in, Zoom out, Reset zoom

You can give any of them a hotkey in Settings → Hotkeys. The view itself has no single-letter shortcuts.

### Moving around

- **Timeline / Calendar / Heatmap** switch views at the top left; in the calendar, **Day / Week / Month** are beside the date.
- Click a file to open the note (Ctrl/Cmd-click or Shift+Enter opens it in a new tab). Click a date to open that day.
- **Back to today** and **Jump to a day** move through the timeline; in the calendar, ‹ › go to the day, week or month before and after.
- **Space between hours:** in Day and Week view, drag the hour labels, turn the wheel over the hours with Ctrl (Cmd on a Mac) held, or use **− 1 hour +**. The finer the lines, the more room an hour gets, from 6 hours down to 5 minutes per line. Pressing the number in the middle goes back to the usual space. Each view remembers its own. When the hours of Day view no longer fit, drag the rows sideways to move along them, or use Shift + mouse wheel or a sideways swipe on a trackpad.
- **Zoom:** the **− 100% +** control at the top right zooms the Vault Trail view only, not the rest of Obsidian (50% to 200%). Ctrl + mouse wheel (Cmd + wheel on a Mac) or a trackpad pinch over the view, except over the hours of Day and Week view, does the same, and clicking the percentage goes back to 100%. The zoom is remembered.
- **Light or dark:** the moon or sun at the top right switches the Vault Trail view only, whatever Obsidian is set to, and is remembered. In a sidebar it is in **View options** (⋯). **Settings → Light or dark → Same as Obsidian** makes the view follow Obsidian again.
- Keyboard: ↑/↓ move between files, Enter opens; ←/→ change the day, week or month in the calendar, and Esc goes back from a day to where you opened it; arrows, Home/End and Enter in the heatmap.

### Search and filters

- **Search note names** narrows the timeline to matching notes, over the whole history.
- The **Tags**, **Folders** and **Events** menus filter by tag, top-level folder or kind of change, and can hide estimated entries. In a narrower pane they are together behind one button. Filters in use show above the timeline, with **Clear all**.
- Pressing a topic in the summary panel filters by it.

### Topics: tags or folders

What a day was about, and what the summary panel counts, comes from the tags of your notes or from their top-level folders. Switch in the summary panel, behind the filter button or **View options** in a narrower pane, or in Settings. Notes without a tag count as **No tag**, notes outside any folder as **Vault root**.

A tag is shown as a capsule without its `#`, in the colour of its main tag: `#lab`, `#lab/mi` and `#lab/mi/2026` all have the same one. There are seven colours. A main tag gets its colour the first time it is seen, the busiest ones first, and keeps it. From the eighth main tag on, colours are used again. In the heatmap the capsules are smaller and softer, so that the colour of the day stays the strongest. In a narrow heatmap cell a long nested tag is shortened to its end (`…/mi`).

**Include nested tags** in Settings is off by default: `#test`, `#test/test1` and `#test/test2` are then three separate tags. With it on, `#test` also stands for the other two, in topics and in filters.

### Estimated history

Vault Trail can only record what happens while it is running. On first start it offers to build **estimated history** from each note's creation and last-modified dates, so earlier days aren't empty. Estimated entries have no word or task counts. The timeline says from which day on they are estimated, and the heatmap draws those days dashed. You can build it again later from Settings.

### Privacy mode

With privacy mode on, new events are recorded without file names or paths; a change then shows only its top-level folder, its tags, the kind of change and its counts. A setting chooses whether turning it on also removes names from records you already have (this can't be undone).

### Export

Settings → Data → **Export JSON** or **Export CSV** saves every recorded and estimated entry to a new file in your vault, named like `Vault Trail export 2026-12-21.json`.

## Settings

![Settings](docs/screenshots/settings.png)

- **Look:** *Vault Trail* (the plugin's own colours and shapes, the default) or *Obsidian theme* (your theme's colours and fonts). The Vault Trail look is made for the fonts Google Sans Flex and Chiron GoRound TC. They are not part of the plugin; without them on your device it uses the system font.
- **Light or dark:** for the *Vault Trail* look, the same as Obsidian (the default), always light or always dark. The *Obsidian theme* look has the colours of your theme, so it always follows Obsidian.
- **Topics:** from tags or from top-level folders, and **Include nested tags**.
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

Changes made while Obsidian was closed show up when it next opens, as one edit per note at the note's modified time. Links that Obsidian rewrites in other notes right after a rename are counted on the rename ("3 links updated in other notes") rather than as separate edits.

## Word counts

Created and edited files have word counts as in a code diff: green **+N** for words added and red **−N** for words removed. A changed word counts as one removed and one added. Words are counted like Obsidian's word count, except that each Chinese, Japanese or Korean character counts as one word, so notes in those languages get useful numbers. Renames and moves have none, and a deleted note says how many words it had.

**These numbers are approximate, on purpose.** Telling words added from words removed needs the text from before the change. Vault Trail does not keep copies of your notes to get it:

- While a note is open (or was opened recently), Vault Trail holds its last text **in memory only**, for up to the 200 most recently opened notes, plus the text each note had when its current edit session started. That text is never written to disk and is gone when Obsidian closes.
- Saves that come within the merge interval of each other (10 minutes by default) form one edit session. On each save, the note is compared with how it was **when the session started**, and the session's two numbers are replaced, not added up. So a typo that was saved and then corrected cancels out, and only what is left at the end of the session counts. Changes further apart are separate sessions, each with its own numbers.
- When there is no earlier text in memory (the note was changed by Sync, by another app, while Obsidian was closed, or before it was opened in this session), only the change in the note's word count is known. That shows in grey as **net**, for example `+85 net` or `−40 net`.
- Estimated history shows no counts, since only file dates are known.

Getting exact counts for every change would mean storing a second copy of every note in the plugin's folder: about double the vault's size on disk, and an extra copy of private notes. Vault Trail doesn't do that, so treat the numbers as a quick sense of how much changed, not an exact audit.

## What is stored, and where

Everything stays in your vault. Vault Trail makes no network requests.

- `<vault>/.obsidian/plugins/vault-trail/activity-log.json`: the event records with their counts, plus per-note counts (words, tasks, links, tags) used to work out each change. Those counts are keyed by a hash of the path, so that part holds no file names. **Note text is never stored**; the text used for word counts lives only in memory (see [Word counts](#word-counts)).
- `<vault>/.obsidian/plugins/vault-trail/data.json`: your settings, and which colour each main tag has.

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
