# Vault Trail

An Obsidian desktop plugin that records what happens in your vault — which files you create, edit, delete, rename and move — and shows it as a timeline, a day view and a heatmap.

In Obsidian the plugin is called **Vault Trail** (plugin id `vault-trail`). It was first released as "Activity Timeline" (id `activity-timeline`); on first start Vault Trail copies its history and settings from that folder if it finds them there and has none of its own.

## What it shows

- **Timeline** — days from newest to oldest, a date column on the left and month separators. Up to 8 lanes, one per tag or per top-level folder (Vault root gets its own lane in folder mode). Each lane is drawn as a violin whose width follows that lane's activity, stronger in the last 70 days. Every file's activity on a day is a dot on each lane it belongs to: filled circle = created, ring = edited, crossed square = deleted, arrowhead = renamed or moved; dot size reflects the amount of change, scaled to your own vault. A card on the right gives the file name, event icon, change summary (for example `+320 words · 2 tasks done`) and tag dots (`+N` past the limit). Back to today, Jump to date (each day with activity shows a circle sized by how many notes changed), file-name search and Tags / Folders / Events filters sit on top. Older days load as you scroll.
- **Day view** — one day on an hour axis with the same lanes; quiet hours fold into one row and an edit session is drawn as a capsule as long as the session.
- **Summary panel** — in the main pane, Timeline and Day view get a panel on the right: the number of Markdown notes in the vault, events by type (Created, Edited, Deleted, Renamed / moved, Batch, each with its own colour and a bar), the lanes with the Tags / Folders switch and each lane's event count, and the legend. The timeline counts what the current search and filters show; Day view counts that day. The › button folds it into a narrow strip with the same numbers; the sidebar has no room for it and keeps the switch and legend in its toolbar. The lane header above the lanes can also fold into a row of coloured dots. Both choices are remembered per view.
- **Heatmap** — a year of days (weeks start on Sunday), with 7 / 30 / 90 days, Year and YTD spans and six metrics: Total activity, Files touched, Words added, Edit sessions, Create / delete / rename, Tasks completed. Hover for a summary; click to open the day.
- **Day detail** — every event of a day in time order with word, task, link and tag changes; batch operations (10 or more files in 30 seconds, or Sync bursts) fold into one group you can expand. Stat tiles and the current streak sit on top.
- **Settings** — look (the plugin's own "composed" look, or Follow Obsidian theme), lane source and lanes (order, colours with presets or any hex), excluded folders and tags, edit-session merge interval, privacy mode, estimated history, JSON / CSV export and clearing history.

Both the wide main pane and a narrow right sidebar (about 320–400 px) are supported, in dark and light.

## How activity is detected

The plugin keeps its own log from Obsidian's live file events. It does **not** use the files' created or last-modified dates, except to build estimated history.

| Event | Source | Recorded |
| --- | --- | --- |
| Created | Vault create event, after the vault has loaded | path, time |
| Edited | Vault modify event on each save | word, task, link and tag changes against the plugin's last snapshot of the file |
| Deleted | Vault delete event | path and the last snapshot's word count |
| Renamed / moved | Vault rename event | old path → new path; a different folder counts as moved |
| Edit session | saves to one file closer together than the merge interval (default 10 minutes) | one entry with a start and end time |
| Batch | 10 or more changes of one kind with no gap over 30 seconds, or 3 or more changes to files not open in the editor (Sync or another app) | one collapsed group |

Changes made while Obsidian was closed show up when it opens, as one edit per file at the file's modified time. Links that Obsidian rewrites in other notes right after a rename are counted on the rename ("3 links updated") rather than as separate edits.

Only counts are stored, never note text. Records live in `.obsidian/plugins/vault-trail/activity-log.json`; per-file counts are keyed by a hash of the path, so that part holds no file names. Privacy mode records new events without file names or paths, and can optionally remove names from existing records.

## Opening it

Click the trail icon in the left ribbon, or use the command palette:

Open timeline · Open day view · Open heatmap · Back to today · Jump to date · Search file names. Assign hotkeys in Settings → Hotkeys; the view has no single-letter shortcuts. Inside the view: ↑/↓ move between cards, Enter opens, Shift+Enter opens in a new tab, Esc leaves the list; ←/→ change day in Day view and Day detail; arrows, Home/End and Enter in the heatmap.

## Moving over from Activity Timeline

1. Turn off **Activity Timeline** in Settings → Community plugins (keep its folder for now).
2. Install Vault Trail into `.obsidian/plugins/vault-trail/` as below and turn it on.
3. On its first start Vault Trail copies `activity-log.json` and `data.json` from `.obsidian/plugins/activity-timeline/` and shows a notice. It never overwrites data it already has, and it only reads that folder when its manifest is this plugin's (author rhosiqs).
4. Once your history shows up, you can delete the old `activity-timeline` folder.

## Install (manual)

1. Download `main.js`, `manifest.json` and `styles.css` from a release (or build them, below).
2. Put them in `<your vault>/.obsidian/plugins/vault-trail/`.
3. In Obsidian, Settings → Community plugins → turn on **Vault Trail**.

Desktop only.

## Develop

```bash
npm install
npm run dev        # watch build to main.js
npm test           # unit and rendering tests (vitest + jsdom)
npm run lint
npm run build      # typecheck + production build
npm run harness    # bundles harness/ to view the screens in a browser with sample data
```

Releases are automatic: when a commit on `main` carries a `manifest.json` version that has no release yet, the Release workflow builds the plugin, tags the commit `vX.Y.Z` and publishes a release with the three files (0.x versions are marked as pre-releases). To release, bump the version in the PR with `npm version <x.y.z> --no-git-tag-version` so `manifest.json` and `versions.json` follow.

## Licence

GPL-3.0-only. See [LICENSE](LICENSE).
