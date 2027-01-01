# Changelog

All notable changes to Vault Trail. Each release on GitHub carries its section of this file as its release notes.

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [1.6.2] - 2027-01-02

### Changed

- The tags in the heatmap's cells are smaller and softer: their colour lets that of the cell through. Tags under one main tag still have the same colour, and the other views are as they were.

## [1.6.1] - 2027-01-02

### Changed

- In line with version 1.1.1 of the loam design system: the hours of Day view, the days of Week view and the heatmap's controls start 32 px below the bar, and the bar has its full shadow again. The heatmap's cells are as high as before.

## [1.6.0] - 2027-01-01

### Added

- **Tags are capsules in colour**, in every place they show: the timeline, the calendar, the heatmap, the summary, the filters and the excluded tags in Settings. Tags under one main tag (`#lab`, `#lab/mi`) have the same colour. A main tag keeps its colour from the first time it is seen. There are seven colours, none of them the red or green of word counts; with more main tags than that, colours are used again. Notes without a tag, and folders, stay plain words.

### Fixed

- **Nothing stands in the shadow of the bar any more.** The heatmap's title and controls start lower, and the hours of Day view and the days of Week view stay in view further down, with nothing showing between them and the bar. The bar's shadow is shorter. Jumping to a day in the timeline also stops clear of it. The heatmap still fits without scrolling; its cells are 2 to 3 px lower.

### Changed

- In line with version 1.1.0 of the loam design system: in the dark, neutral buttons on a popover are lighter; a button sinks in a little while it is pressed; menus open closer to their button; margins are wider from 1440 px, and so is the space beside the summary from 1280 px.

## [1.5.1] - 2027-01-01

### Changed

- The box over a day in the heatmap also has the number that gives the day its colour, such as `5 events`. In 1.5.0 a low cell could leave that number out, and the box didn't have it either.

## [1.5.0] - 2027-01-01

### Changed

- **The heatmap fits in the pane without scrolling.** The cells share the height that is left under the bar, in every span, and fit themselves again when the pane changes size. The title, the month arrows and the controls are on one row where there is room. In a pane too low for that (Month under about 400 px, or 480 px in a sidebar; Year in a sidebar under about 850 px) the page scrolls as before.
- In 7 days and Month, a cell that is too low for the whole day has the lines that matter most: the date, the words added and removed, the topic, then the number of files. Hovering over it shows the rest. Cells with room for everything are as they were.
- **The newest is at the top** in the events of a day, in an opened batch, in the files of Day view by their last change, and among the moves and deletions of a day.

## [1.4.1] - 2027-01-01

### Changed

- **The date stands out in the 7 days and Month cells of the heatmap.** The text below it is a softer tone of the cell's colour and no longer bold, and the date is bolder. The softer tone is set for each strength of the colour, in light and dark, so it stays readable on all of them.
- The steps of the heatmap's colour are a little further apart, in every span.

## [1.4.0] - 2027-01-01

### Changed

- **The heatmap says what each day was about in the cell itself** in the 7 days and Month spans: the topic, the files and tasks, and the words added and removed. Nothing is left to hover for there. Smaller cells (90 days, Year, YTD, a narrow pane) still show a summary when you hover.
- **30 days is now Month:** a calendar month from the 1st, with ‹ › for the months before and after. Days still to come are drawn as empty outlines.
- **Saturdays and Sundays are red in the heatmap** as in the timeline, both the weekday above the cells and the date in them. On a coloured cell the date stands on a light or dark patch, so the red stays readable on every strength of the colour.
- The dates in the 7 days and Month spans are larger, and 7 days says from which day to which.
- With the **Obsidian theme** look in dark mode, the text on the second strongest colour of the heatmap is easier to read.

### Fixed

- Hovering over a day in the heatmap showed two boxes, with Obsidian's black tooltip over the summary. There is one now. The same is fixed wherever else a second tooltip could show: the timeline, the calendar, the summary panel, the date picker and the menus. Screen readers still get every name.

## [1.3.0] - 2026-12-31

### Changed

- **The timeline is now a list of days instead of lanes.** Each day is one card: what the day was mostly about, one line with its notes, words and finished tasks, and every file you changed with its tags, a bar and its word counts. The largest change comes first. A day with more than six files shows the four largest until you ask for the rest.
- **Day view** has the same files on an hour axis, one row per file, with a bar for each stretch of work. A switch at the top goes from **Hours** to **Detail** (the eight figures and every event), and days open the way you used last. It is now under **Calendar**, with Week and Month beside it.
- **The heatmap fills the width of the pane** in every span. Larger cells carry the date, and in the 7 and 30 day spans also the count. 7 days are one row.
- Every day is written like **Monday Dec. 28, 2026**, with the weekday in a softer grey.
- Times and dates from one to another are written with **~**: `09:40~10:05`, `Dec. 7 ~ Dec. 12, 2026`.
- Saturdays and Sundays have a red date; other days no longer take on a colour from your Obsidian theme.
- Words added are green and words removed red everywhere, in two columns that line up, like a code diff.
- New default look, **Vault Trail**, in light and dark, with larger text: nothing in the view is smaller than 15 px. The look that follows your Obsidian theme is still there.
- Search and filters now cover the whole history at once, not only the days loaded so far.
- Menus and the calendar stay open when a note is saved in the background, and a word typed with an input method (Zhuyin, Pinyin, Kana) is no longer cut off in the search field.
- In a sidebar, **View options** (⋯) holds the topics switch, zoom, light or dark, and settings.
- The filter **Edited** also finds notes that were created and then edited on the same day.
- Commands are now called **Jump to a day** and **Search note names**. Hotkeys you set for them stay.

### Added

- **Topics:** what a day was about comes from the tags of its notes or from their top-level folders. Switch between them in the summary panel; press a topic there to see only its files.
- **Week and Month** in the calendar. A week shows when each file was worked on, day by day; a month shows each day's word counts and its three largest changes.
- **Adjustable space between hours** in Day and Week view: drag the hour labels, use Ctrl (Cmd) and the wheel over the hours, or press − and +. The view remembers it. When the hours of a day no longer fit, drag the rows sideways to move along them.
- **Light or dark at a press:** the moon or sun in the bar switches the view on its own, whatever Obsidian is set to. **Same as Obsidian** in Settings makes it follow again.
- Commands **Open week view** and **Open month view**.

### Removed

- Lanes, with everything that belonged to them: violins, the lane header, the legend, lane colours, Auto, Mixed and Manual lanes, and Most lanes. Lane lists and colours you had set are dropped the first time settings are saved. Your recorded history is not touched.

## [1.2.0] - 2026-12-22

### Added

- **Vault size** section in the summary panel: the total in GB with a bar and a row per kind of file (Notes, Images, PDF, Audio, Video, Canvas and bases, Other), each with its size and share.
- **Mixed** lane mode: the lanes you pin always show, and Auto picks the rest up to Most lanes.
- **Custom** heatmap range with a From and a To day.

### Changed

- The date in the timeline is centred and stays at the top while you scroll through a long day.
- The bar charts above the lanes are half as tall.
- Neutral grey is kept for the No tag lane; tag lanes never get it, and a thirteenth colour takes its place.
- A Day view hour with many cards grows to fit them, so the lanes run as far as the cards.
- A note renamed within the merge interval after it was created shows as one new note under its final name.
- A card for a note that was later renamed or moved opens it where it is now; a card for a note no longer in the vault is struck through.
- Cards no longer show a tooltip that covers the card below.

### Fixed

- The lane colour field showed "Use 3 or 6 hex digits" for a valid colour when the field was empty and the example looked filled in. The field now starts with the lane's colour and also takes colours typed without #, with spaces or with "Hex" in front.
- Menus in Settings close when you click anywhere outside them.
- The privacy mode options line up with the rest of the setting.
- The circles in the date picker sit centred behind the day numbers.

## [1.1.2] - 2026-12-22

### Removed

- The one-time copy of history and settings from the old Activity Timeline plugin folder, and its section in the README. Nothing changes for an existing Vault Trail install.

## [1.1.1] - 2026-12-22

### Fixed

- Word counts no longer count a typo twice. Within an edit session, each save is now compared with the note as it was when the session started, instead of with the previous save, so a typo that was saved and then corrected cancels out. Changes more than the merge interval apart (10 minutes by default) are still separate sessions with their own counts. The starting text is kept in memory only, like before, and never written to disk.

## [1.1.0] - 2026-12-22

### Added

- Vault size in GB beside **Total notes** in the summary panel, and in the folded panel strip.
- **Choose lanes: Auto / Manual** in Settings. Auto picks the tags or folders with the most changes in the last 90 days, then the ones on the most notes, and shows fewer lanes when the pane is narrow so they always fit. **Most lanes** sets Auto's maximum.
- Up to 12 lanes, with four more lane colours.
- **Include nested tags** option. Off (the default), `#test`, `#test/test1` and `#test/test2` are separate tags; on, a lane or filter for `#test` also takes its nested tags.
- Zoom for the Vault Trail view only: a **− 100% +** control, Ctrl/Cmd + mouse wheel or trackpad pinch, and **Zoom in**, **Zoom out** and **Reset zoom** commands. The zoom is remembered.
- Version and license badges at the top of the README.

### Changed

- A lane for a tag now counts only that exact tag unless **Include nested tags** is on. Before, it also counted nested tags.

### Fixed

- Settings: the lane list and the excluded folder and tag boxes use the full width, the privacy options sit under their heading, and the text under the lane list lines up.

## [1.0.0] - 2026-12-22

### Changed

- In the sidebar the controls fit on one row: icon buttons for Timeline, Day view and Heatmap; a search button that opens the search field; a filter button with a count of active filters that opens the Tags, Folders and Events menus, the lane switch and the legend; then back to today, jump to date and settings.
- Day view and the heatmap use two rows in the sidebar.
- The lane header starts folded in the sidebar, remembered apart from the wide view.
- First stable release.

## [0.4.0] - 2026-12-21

### Added

- Git-style word counts on created, edited and deleted events: green **+N** added and red **−N** removed, on timeline cards, Day view and Day detail. When the text before a change isn't known (Sync, another app, Obsidian closed, note not opened yet), the grey net change is shown instead, such as **+85 net**. Note text is kept in memory only.

## [0.3.1] - 2026-12-21

### Fixed

- The heatmap fits the pane width instead of scrolling sideways, and its hover tooltip is no longer cut off.

### Added

- README with screenshots, install steps (manual and BRAT), usage and settings.

## [0.3.0] - 2026-12-21

### Added

- **Total notes** at the top of the summary panel, with the legend moved into the panel.
- The summary panel folds into a narrow strip, and the lane header folds into a row of lane dots; both are remembered per view.
- Date picker circles sized by the number of notes changed that day.

### Changed

- Lane names stay on one line with the full name on hover.
- Every file card has a solid fill.
- Heatmap cells grow to fill the pane.

## [0.2.0] - 2026-12-21

### Changed

- Renamed to **Vault Trail** (plugin id `vault-trail`). On first start, history and settings are copied once from the old Activity Timeline folder; the old folder is left as it was.

### Added

- Ribbon button that opens Vault Trail or brings it to the front.
- Summary panel beside Timeline and Day view in the main pane: events by type with their own colours, and the lanes with the Tags / Folders switch and per-lane counts.

## [0.1.2] - 2026-12-21

### Fixed

- Day view "No activity" notes no longer overlap file cards.
- Lanes with only small or estimated activity now show their violin.
- Only days with changes get a date label.

### Added

- A triangle by the date folds a busy day into one row; days with more than 12 changes start folded.

## [0.1.1] - 2026-12-21

### Added

- **No tag** lane and Tags filter entry for notes without tags.

### Fixed

- Jump to date showed two focus outlines.
- Card and menu text is left-aligned.

## [0.1.0] - 2026-12-21

### Added

- First release as Activity Timeline: records create, edit, delete, rename and move events from Obsidian's live file events and shows them as a Timeline with lanes, a Day view, a Heatmap and Day detail, in the main pane and the sidebar, dark and light.
- Batches for many files changed at once, estimated history from file dates, privacy mode, JSON and CSV export, preset or hex lane colours, and command palette commands.

[1.2.0]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v1.2.0
[1.1.2]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v1.1.2
[1.1.1]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v1.1.1
[1.1.0]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v1.1.0
[1.0.0]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v1.0.0
[0.4.0]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v0.4.0
[0.3.1]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v0.3.1
[0.3.0]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v0.3.0
[0.2.0]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v0.2.0
[0.1.2]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v0.1.2
[0.1.1]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v0.1.1
[0.1.0]: https://github.com/rhosiqs/obsidian-vault-trail/releases/tag/v0.1.0
