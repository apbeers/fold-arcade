// The main menu's layout: boxes in game pixels and the shared positions and colours the pages, input and drawing
// use (a leaf module: nothing here reads the menu's state).

export const PER_COL = 8;                   // sliders down each of the two columns
export const SL = { x: [14, 164], w: 142, y: 57, h: 16.5 };

// ---------------------------------------------------------------- the pages
export const box = (x, y, w, h) => ({ x, y, w, h });
export const inside = (p, b) => p.x >= b.x && p.x < b.x + b.w && p.y >= b.y && p.y < b.y + b.h;
export const LIST = { x: 14, y: 58, w: 292, rowH: 22, rows: 5 };
export const ROW1 = 172, ROW2 = 191;

// ---------------------------------------------------------------- drawing
export const CANCEL = box(222, 209, 70, 13);
export const MODE_COLOR = { survival: '#c89a5a', peaceful: '#6ac27a', creative: '#6a9ae0' };
