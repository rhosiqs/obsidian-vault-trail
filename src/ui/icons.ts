/** Icon paths on a 16-unit grid, drawn for this plugin. */
export const I = {
  app: "M2.5 3.5v9M2.5 5h4M2.5 8h7M2.5 11h5M8.5 5h0M11.5 8h0M9.5 11h0",
  timeline: "M5.5 4h8M5.5 8h8M5.5 12h8M2.5 4h0M2.5 8h0M2.5 12h0",
  day: "M2.5 3.5h11v10h-11zM2.5 6.5h11M5 9h3M5 11h5",
  heatmap: "M2.5 2.5h4v4h-4zM9.5 2.5h4v4h-4zM2.5 9.5h4v4h-4zM9.5 9.5h4v4h-4z",
  today: "M3 3h10M8 13V6M4.5 9.5L8 6l3.5 3.5",
  calendar: "M2.5 3.5h11v10h-11zM2.5 6.5h11M5.5 2v3M10.5 2v3",
  left: "M10 4L6 8l4 4",
  right: "M6 4l4 4-4 4",
  back: "M13 8H3M7 4L3 8l4 4",
  down: "M4 6l4 4 4-4",
  up: "M4 10l4-4 4 4",
  filter: "M2.5 3.5h11l-4.2 5v4l-2.6 1.2V8.5z",
  sliders: "M2.5 4.5h11M2.5 11.5h11M5.5 3v3M10.5 10v3",
  search: "M7 12A5 5 0 1 0 7 2a5 5 0 0 0 0 10zM10.6 10.6L14 14",
  check: "M3.5 8.2l2.8 2.8 6-6.4",
  close: "M4 4l8 8M12 4l-8 8",
  gear: "M8 10.2A2.2 2.2 0 1 0 8 5.8a2.2 2.2 0 0 0 0 4.4zM8 1.8v1.6M8 12.6v1.6M1.8 8h1.6M12.6 8h1.6M3.6 3.6l1.1 1.1M11.3 11.3l1.1 1.1M3.6 12.4l1.1-1.1M11.3 4.7l1.1-1.1",
  spinner: "M8 2a6 6 0 1 0 6 6",
  plus: "M8 3v10M3 8h10",
  minus: "M3 8h10",
  grip: "M6 4h0M10 4h0M6 8h0M10 8h0M6 12h0M10 12h0",
  download: "M8 2.5v8M4.5 7L8 10.5 11.5 7M3 13.5h10",
  trash: "M2.5 4.5h11M6 4.5V2.5h4v2M4 4.5l.8 9h6.4l.8-9",
  info: "M8 14A6 6 0 1 0 8 2a6 6 0 0 0 0 12zM8 7.5V11M8 5h0",
  // card event icons
  created: "M8 3v10M3 8h10",
  edited: "M10.5 2.5l3 3L6 13H3v-3z",
  deleted: "M2.5 4.5h11M6 4.5V2.5h4v2M4 4.5l.8 9h6.4l.8-9",
  renamed: "M2.5 8h10M9 4.5L12.5 8 9 11.5",
  moved: "M2.5 8h10M9 4.5L12.5 8 9 11.5",
  batch: "M8 2l6 3.2-6 3.2-6-3.2zM2 8.5l6 3.2 6-3.2M2 11.6l6 3.2 6-3.2",
} as const;

/** Event marks on a 20-unit grid. */
export const MARK = {
  round: "M2 10a8 8 0 1 0 16 0a8 8 0 1 0 -16 0Z",
  del: "M3 3h14v14H3zM6.5 6.5l7 7M13.5 6.5l-7 7",
  arrow: "M3.5 3L17.5 10L3.5 17Z",
} as const;
