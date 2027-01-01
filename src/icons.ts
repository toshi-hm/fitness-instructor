const CIRCLE = "M12 3a9 9 0 1 0 0 18 9 9 0 1 0 0-18z";
const FACE = `${CIRCLE}M9 10h.01M15 10h.01`;

/** アイコンの線。24 × 24 の枠に、太さ 2 で描く（ui.tsx の Icon） */
export const ICON = {
  // 画面
  today: "M5 5h14v15H5zM5 10h14M9 3v4M15 3v4",
  records: "M4 20h16M7 20v-6M12 20V5M17 20v-9",
  howto: "M12 6c-2-2-5-2-8-2v14c3 0 6 0 8 2 2-2 5-2 8-2V4c-3 0-6 0-8 2zM12 6v14",
  settings:
    "M4 7h9M17 7h3M4 17h3M11 17h9M13 7a2 2 0 1 0 4 0 2 2 0 1 0-4 0M7 17a2 2 0 1 0 4 0 2 2 0 1 0-4 0",
  // 操作
  menu: "M4 7h16M4 12h16M4 17h10",
  close: "M6 6l12 12M18 6L6 18",
  left: "M15 6l-6 6 6 6",
  right: "M9 6l6 6-6 6",
  expand: "M6 9l6 6 6-6",
  add: "M12 5v14M5 12h14",
  minus: "M5 12h14",
  check: "M5 13l4 4L19 7",
  play: "M8 5l11 7-11 7z",
  pause: "M9 5v14M15 5v14",
  slow: "M4 16a8 8 0 1 1 16 0M12 16l-4-4",
  stop: "M7 7h10v10H7z",
  skip: "M6 5l8 7-8 7zM18 5v14",
  undo: "M8 5L4 9l4 4M4 9h10a5 5 0 0 1 0 10H9",
  more: "M4 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M11 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0M18 12a1 1 0 1 0 2 0 1 1 0 1 0-2 0",
  edit: "M4 20v-4L16 4l4 4L8 20zM13 7l4 4",
  remove: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13",
  save: "M7 4h10v16l-5-4-5 4z",
  star: "M12 3l2.9 5.9 6.5.9-4.7 4.6 1.1 6.5L12 17.8 6.2 20.9l1.1-6.5L2.6 9.8l6.5-.9z",
  rotate: "M4 12a8 8 0 1 1 2 5M4 17v-5h5",
  copy: "M9 9h11v11H9zM5 15H4V4h11v1",
  search: "M11 4a7 7 0 1 0 0 14 7 7 0 1 0 0-14zM16 16l4 4",
  table: "M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14",
  logout: "M14 4H5v16h9M10 12h10M17 8l4 4-4 4",
  chat: "M4 5h16v11h-8l-5 4v-4H4z",
  video: "M3 6h18v12H3zM10 9.5v5l4-2.5z",
  // 増減
  up: "M12 19V5M6 11l6-6 6 6",
  down: "M12 5v14M6 13l6 6 6-6",
  same: "M6 9h12M6 15h12",
  // 測るもの
  time: `${CIRCLE}M12 7v5l3 2`,
  burn: "M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-4 2-5 0 2 1 3 2 3 2-2 1-6 2-9z",
  exercise: "M7 7v10M17 7v10M3 10v4M21 10v4M7 12h10",
  repeat: "M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3",
  weight:
    "M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM8 12a4 4 0 0 1 8 0z",
  sleep: "M20 14A8 8 0 1 1 10 4a6.5 6.5 0 0 0 10 10z",
  steps: "M3 7v11h18v-2c0-2-1-3-3-3l-3-1-5-5-2 2C6 9 4 8 3 7zM3 14h18",
  meal: "M7 3v18M4 3v5a3 3 0 0 0 6 0V3M17 21v-7h-3V8c0-3 1-5 3-5z",
  protein: "M12 3c4 0 7 6 7 10a7 7 0 0 1-14 0c0-4 3-10 7-10z",
  best: "M8 4h8v6a4 4 0 0 1-8 0zM12 14v5M8 20h8M8 6H4c0 3 1 5 4 5M16 6h4c0 3-1 5-4 5",
  goal: "M6 21V4h12l-3 4 3 4H6",
  health: "M12 20C7 16 3 13 3 9a4.5 4.5 0 0 1 9-1 4.5 4.5 0 0 1 9 1c0 4-4 7-9 11z",
  warning: "M12 4l9 16H3zM12 10v4M12 17h.01",
  person: "M12 4a4 4 0 1 0 0 8 4 4 0 1 0 0-8zM4 20c1-4 4-5 8-5s7 1 8 5",
} as const;

/** 体調の顔。並びは記録の値（1 悪い〜5 最高） */
export const FACES = [
  `${FACE}M8 16.5c2-3 6-3 8 0`,
  `${FACE}M9 16c2-1.5 4-1.5 6 0`,
  `${FACE}M9 15.5h6`,
  `${FACE}M8.5 14.5c2 2 5 2 7 0`,
  `${FACE}M8 14h8a4 4 0 0 1-8 0z`,
] as const;
