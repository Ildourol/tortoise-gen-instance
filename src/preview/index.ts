import { cmpQ, divQ, floorQ, subQ } from "../core/coords.ts";
import { HmdError } from "../core/errors.ts";
import { sha256 } from "../core/hash.ts";
import { transformBoxCorners } from "../geometry/index.ts";
import type {
  Ctx,
  Entity,
  Preview,
  PreviewLayer,
  PreviewSummary,
  Q,
  Review,
  Scene,
  V,
  View,
} from "../core/types.ts";
import { png } from "./png.ts";

const PALETTE_VERSION = "hmd-preview-palette-1";
const FRAME_ID = "map-canonical";
const MAX_DIMENSION = 16384;

type RGBA = readonly [number, number, number, number];
type Rect = { readonly x: number; readonly y: number; readonly width: number; readonly height: number };

const COL_BG: RGBA = [20, 24, 30, 255];
const COL_UNKNOWN: RGBA = [36, 40, 48, 255];
const COL_UNKNOWN_HATCH: RGBA = [54, 60, 72, 255];
const COL_WATER: RGBA = [44, 118, 204, 210];
const COL_WATER_STRIPE: RGBA = [92, 166, 238, 220];
const COL_LAVA: RGBA = [232, 92, 28, 225];
const COL_LAVA_STRIPE: RGBA = [255, 170, 56, 235];
const COL_SLIME: RGBA = [88, 198, 56, 220];
const COL_SLIME_STRIPE: RGBA = [164, 235, 92, 230];
const COL_CLEAR_RED: RGBA = [220, 52, 52, 180];
const COL_CLEAR_AMBER: RGBA = [236, 176, 36, 175];
const COL_CLEAR_TEAL: RGBA = [44, 190, 174, 130];
const COL_WMO_STROKE: RGBA = [235, 228, 208, 240];
const COL_WMO_FILL: RGBA = [120, 112, 98, 110];
const COL_WMO_DOOR: RGBA = [255, 215, 64, 255];
const COL_M2: RGBA = [212, 152, 240, 255];
const COL_PATROL: RGBA = [250, 236, 110, 220];
const COL_PULL_NOMINAL: RGBA = [255, 140, 60, 190];
const COL_PULL_EXT: RGBA = [255, 80, 80, 140];
const COL_MOB: RGBA = [236, 78, 78, 255];
const COL_BOSS: RGBA = [255, 204, 32, 255];
const COL_PORTAL: RGBA = [72, 232, 255, 255];
const COL_CHEST: RGBA = [255, 182, 48, 255];
const COL_GUTTER_BG: RGBA = [16, 19, 24, 255];
const COL_GUTTER_BORDER: RGBA = [72, 82, 98, 255];
const COL_TEXT: RGBA = [228, 234, 242, 255];
const COL_TEXT_DIM: RGBA = [156, 168, 186, 255];
const COL_TEXT_SYNTH: RGBA = [255, 206, 84, 255];

// Original 5x7 uppercase bitmap glyphs (each row is a 5-bit mask, MSB = leftmost pixel).
const FONT_5X7: Readonly<Record<string, readonly number[]>> = {
  " ": [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00],
  A: [0x0e, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  B: [0x1e, 0x11, 0x11, 0x1e, 0x11, 0x11, 0x1e],
  C: [0x0e, 0x11, 0x10, 0x10, 0x10, 0x11, 0x0e],
  D: [0x1c, 0x12, 0x11, 0x11, 0x11, 0x12, 0x1c],
  E: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x1f],
  F: [0x1f, 0x10, 0x10, 0x1e, 0x10, 0x10, 0x10],
  G: [0x0e, 0x11, 0x10, 0x17, 0x11, 0x11, 0x0f],
  H: [0x11, 0x11, 0x11, 0x1f, 0x11, 0x11, 0x11],
  I: [0x0e, 0x04, 0x04, 0x04, 0x04, 0x04, 0x0e],
  J: [0x07, 0x02, 0x02, 0x02, 0x12, 0x12, 0x0c],
  K: [0x11, 0x12, 0x14, 0x18, 0x14, 0x12, 0x11],
  L: [0x10, 0x10, 0x10, 0x10, 0x10, 0x10, 0x1f],
  M: [0x11, 0x1b, 0x15, 0x15, 0x11, 0x11, 0x11],
  N: [0x11, 0x19, 0x15, 0x13, 0x11, 0x11, 0x11],
  O: [0x0e, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  P: [0x1e, 0x11, 0x11, 0x1e, 0x10, 0x10, 0x10],
  Q: [0x0e, 0x11, 0x11, 0x11, 0x15, 0x12, 0x0d],
  R: [0x1e, 0x11, 0x11, 0x1e, 0x14, 0x12, 0x11],
  S: [0x0f, 0x10, 0x10, 0x0e, 0x01, 0x01, 0x1e],
  T: [0x1f, 0x04, 0x04, 0x04, 0x04, 0x04, 0x04],
  U: [0x11, 0x11, 0x11, 0x11, 0x11, 0x11, 0x0e],
  V: [0x11, 0x11, 0x11, 0x11, 0x11, 0x0a, 0x04],
  W: [0x11, 0x11, 0x11, 0x15, 0x15, 0x1b, 0x11],
  X: [0x11, 0x11, 0x0a, 0x04, 0x0a, 0x11, 0x11],
  Y: [0x11, 0x11, 0x0a, 0x04, 0x04, 0x04, 0x04],
  Z: [0x1f, 0x01, 0x02, 0x04, 0x08, 0x10, 0x1f],
  "0": [0x0e, 0x11, 0x13, 0x15, 0x19, 0x11, 0x0e],
  "1": [0x04, 0x0c, 0x04, 0x04, 0x04, 0x04, 0x0e],
  "2": [0x0e, 0x11, 0x01, 0x02, 0x04, 0x08, 0x1f],
  "3": [0x1e, 0x01, 0x01, 0x0e, 0x01, 0x01, 0x1e],
  "4": [0x02, 0x06, 0x0a, 0x12, 0x1f, 0x02, 0x02],
  "5": [0x1f, 0x10, 0x1e, 0x01, 0x01, 0x11, 0x0e],
  "6": [0x06, 0x08, 0x10, 0x1e, 0x11, 0x11, 0x0e],
  "7": [0x1f, 0x01, 0x02, 0x04, 0x08, 0x08, 0x08],
  "8": [0x0e, 0x11, 0x11, 0x0e, 0x11, 0x11, 0x0e],
  "9": [0x0e, 0x11, 0x11, 0x0f, 0x01, 0x02, 0x0c],
  "-": [0x00, 0x00, 0x00, 0x1f, 0x00, 0x00, 0x00],
  ".": [0x00, 0x00, 0x00, 0x00, 0x00, 0x0c, 0x0c],
  ":": [0x00, 0x0c, 0x0c, 0x00, 0x0c, 0x0c, 0x00],
  "/": [0x01, 0x02, 0x02, 0x04, 0x08, 0x08, 0x10],
  "(": [0x02, 0x04, 0x08, 0x08, 0x08, 0x04, 0x02],
  ")": [0x08, 0x04, 0x02, 0x02, 0x02, 0x04, 0x08],
  "+": [0x00, 0x04, 0x04, 0x1f, 0x04, 0x04, 0x00],
  "_": [0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x1f],
  "^": [0x04, 0x0a, 0x11, 0x00, 0x00, 0x00, 0x00],
  ",": [0x00, 0x00, 0x00, 0x00, 0x0c, 0x04, 0x08],
  "#": [0x0a, 0x0a, 0x1f, 0x0a, 0x1f, 0x0a, 0x0a],
  "<": [0x02, 0x04, 0x08, 0x10, 0x08, 0x04, 0x02],
  ">": [0x08, 0x04, 0x02, 0x01, 0x02, 0x04, 0x08],
};

function qToNumber(q: Q): number {
  return Number(q[0]) / Number(q[1]);
}

function roundHalfEven(x: number): number {
  const f = Math.floor(x);
  const diff = x - f;
  if (diff < 0.5) return f;
  if (diff > 0.5) return f + 1;
  return f % 2 === 0 ? f : f + 1;
}

function projectPixel(e: Q, n: Q, v: View, rect: Rect): readonly [number, number] {
  const px = Number(floorQ(divQ(subQ(e, v.originE), v.yardsPerPixel))) + rect.x;
  const py = Number(floorQ(divQ(subQ(v.originN, n), v.yardsPerPixel))) + rect.y;
  return [px, py];
}

function inRect(x: number, y: number, rect: Rect): boolean {
  return x >= rect.x && x < rect.x + rect.width && y >= rect.y && y < rect.y + rect.height;
}

function blendPixel(rgba: Uint8Array, width: number, x: number, y: number, col: RGBA): void {
  const idx = (y * width + x) * 4;
  const a = col[3];
  if (a <= 0) return;
  if (a >= 255) {
    rgba[idx] = col[0];
    rgba[idx + 1] = col[1];
    rgba[idx + 2] = col[2];
    rgba[idx + 3] = 255;
    return;
  }
  const inv = 255 - a;
  rgba[idx] = Math.floor((a * col[0] + inv * rgba[idx]! + 127) / 255);
  rgba[idx + 1] = Math.floor((a * col[1] + inv * rgba[idx + 1]! + 127) / 255);
  rgba[idx + 2] = Math.floor((a * col[2] + inv * rgba[idx + 2]! + 127) / 255);
  rgba[idx + 3] = 255;
}

function plotClipped(rgba: Uint8Array, width: number, rect: Rect, x: number, y: number, col: RGBA): void {
  if (inRect(x, y, rect)) {
    blendPixel(rgba, width, x, y, col);
  }
}

function drawLine(
  rgba: Uint8Array,
  width: number,
  rect: Rect,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: RGBA,
  dashPeriod = 0,
): void {
  let cx = Math.trunc(x0);
  let cy = Math.trunc(y0);
  const tx = Math.trunc(x1);
  const ty = Math.trunc(y1);
  const dx = Math.abs(tx - cx);
  const dy = Math.abs(ty - cy);
  const sx = cx < tx ? 1 : -1;
  const sy = cy < ty ? 1 : -1;
  let err = dx - dy;
  let step = 0;

  while (true) {
    if (dashPeriod === 0 || Math.floor(step / dashPeriod) % 2 === 0) {
      plotClipped(rgba, width, rect, cx, cy, col);
    }
    if (cx === tx && cy === ty) break;
    const e2 = err * 2;
    if (e2 > -dy) {
      err -= dy;
      cx += sx;
    }
    if (e2 < dx) {
      err += dx;
      cy += sy;
    }
    step++;
    if (step > MAX_DIMENSION * 4) break;
  }
}

function drawCircle(
  rgba: Uint8Array,
  width: number,
  rect: Rect,
  cx: number,
  cy: number,
  radius: number,
  col: RGBA,
  fill: boolean,
  dotted = false,
): void {
  const r = Math.max(0, Math.round(radius));
  if (fill) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        if (dx * dx + dy * dy <= r * r) {
          plotClipped(rgba, width, rect, cx + dx, cy + dy, col);
        }
      }
    }
    return;
  }
  let x = r;
  let y = 0;
  let err = 1 - x;
  let step = 0;
  while (x >= y) {
    if (!dotted || step % 3 === 0) {
      plotClipped(rgba, width, rect, cx + x, cy + y, col);
      plotClipped(rgba, width, rect, cx + y, cy + x, col);
      plotClipped(rgba, width, rect, cx - y, cy + x, col);
      plotClipped(rgba, width, rect, cx - x, cy + y, col);
      plotClipped(rgba, width, rect, cx - x, cy - y, col);
      plotClipped(rgba, width, rect, cx - y, cy - x, col);
      plotClipped(rgba, width, rect, cx + y, cy - x, col);
      plotClipped(rgba, width, rect, cx + x, cy - y, col);
    }
    y++;
    if (err < 0) {
      err += 2 * y + 1;
    } else {
      x--;
      err += 2 * (y - x) + 1;
    }
    step++;
  }
}

function drawStar(rgba: Uint8Array, width: number, rect: Rect, cx: number, cy: number, r: number, col: RGBA): void {
  const arm = Math.max(2, Math.round(r));
  drawLine(rgba, width, rect, cx - arm, cy, cx + arm, cy, col);
  drawLine(rgba, width, rect, cx, cy - arm, cx, cy + arm, col);
  const diag = Math.max(1, Math.round(arm * 0.7));
  drawLine(rgba, width, rect, cx - diag, cy - diag, cx + diag, cy + diag, col);
  drawLine(rgba, width, rect, cx - diag, cy + diag, cx + diag, cy - diag, col);
  drawCircle(rgba, width, rect, cx, cy, Math.max(1, Math.floor(arm / 2)), col, true);
}

function drawDiamond(rgba: Uint8Array, width: number, rect: Rect, cx: number, cy: number, r: number, col: RGBA): void {
  const rad = Math.max(2, Math.round(r));
  for (let dy = -rad; dy <= rad; dy++) {
    const span = rad - Math.abs(dy);
    for (let dx = -span; dx <= span; dx++) {
      plotClipped(rgba, width, rect, cx + dx, cy + dy, col);
    }
  }
}

function drawSquare(rgba: Uint8Array, width: number, rect: Rect, cx: number, cy: number, r: number, col: RGBA): void {
  const rad = Math.max(2, Math.round(r));
  for (let dy = -rad; dy <= rad; dy++) {
    for (let dx = -rad; dx <= rad; dx++) {
      plotClipped(rgba, width, rect, cx + dx, cy + dy, col);
    }
  }
}

function drawCross(rgba: Uint8Array, width: number, rect: Rect, cx: number, cy: number, r: number, col: RGBA): void {
  const rad = Math.max(2, Math.round(r));
  drawLine(rgba, width, rect, cx - rad, cy - rad, cx + rad, cy + rad, col);
  drawLine(rgba, width, rect, cx - rad, cy + rad, cx + rad, cy - rad, col);
}

function drawRectStroke(
  rgba: Uint8Array,
  width: number,
  rect: Rect,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  col: RGBA,
  dashPeriod = 0,
): void {
  drawLine(rgba, width, rect, x0, y0, x1, y0, col, dashPeriod);
  drawLine(rgba, width, rect, x1, y0, x1, y1, col, dashPeriod);
  drawLine(rgba, width, rect, x1, y1, x0, y1, col, dashPeriod);
  drawLine(rgba, width, rect, x0, y1, x0, y0, col, dashPeriod);
}

function drawText(
  rgba: Uint8Array,
  width: number,
  rect: Rect,
  text: string,
  x: number,
  y: number,
  col: RGBA,
  scale = 1,
): void {
  const s = Math.max(1, Math.trunc(scale));
  const upper = text.toUpperCase();
  let cursorX = Math.trunc(x);
  for (let i = 0; i < upper.length; i++) {
    const ch = upper[i]!;
    const glyph = FONT_5X7[ch] ?? FONT_5X7[" "]!;
    for (let row = 0; row < 7; row++) {
      const bits = glyph[row]!;
      for (let bit = 0; bit < 5; bit++) {
        if ((bits & (1 << (4 - bit))) !== 0) {
          for (let sy = 0; sy < s; sy++) {
            for (let sx = 0; sx < s; sx++) {
              plotClipped(rgba, width, rect, cursorX + bit * s + sx, Math.trunc(y) + row * s + sy, col);
            }
          }
        }
      }
    }
    cursorX += 6 * s; // 5px glyph + 1px blank column
  }
}

function edgeFn(ax: number, ay: number, bx: number, by: number, px: number, py: number): number {
  return (bx - ax) * (py - ay) - (by - ay) * (px - ax);
}

function isTopLeftEdge(ax: number, ay: number, bx: number, by: number): boolean {
  const dy = by - ay;
  const dx = bx - ax;
  return dy < 0 || (dy === 0 && dx > 0);
}

function rasterTriangle(
  rgba: Uint8Array,
  width: number,
  rect: Rect,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  col: RGBA,
): void {
  const minX = Math.max(rect.x, Math.floor(Math.min(x0, x1, x2)));
  const maxX = Math.min(rect.x + rect.width - 1, Math.ceil(Math.max(x0, x1, x2)));
  const minY = Math.max(rect.y, Math.floor(Math.min(y0, y1, y2)));
  const maxY = Math.min(rect.y + rect.height - 1, Math.ceil(Math.max(y0, y1, y2)));
  if (minX > maxX || minY > maxY) return;

  const area = edgeFn(x0, y0, x1, y1, x2, y2);
  if (area === 0) return;

  // Ensure CCW winding for consistent top-left rule
  const ax = x0;
  const ay = y0;
  const bx = area > 0 ? x1 : x2;
  const by = area > 0 ? y1 : y2;
  const cx = area > 0 ? x2 : x1;
  const cy = area > 0 ? y2 : y1;

  const tl0 = isTopLeftEdge(bx, by, cx, cy);
  const tl1 = isTopLeftEdge(cx, cy, ax, ay);
  const tl2 = isTopLeftEdge(ax, ay, bx, by);

  for (let y = minY; y <= maxY; y++) {
    const py = y + 0.5;
    for (let x = minX; x <= maxX; x++) {
      const px = x + 0.5;
      const w0 = edgeFn(bx, by, cx, cy, px, py);
      const w1 = edgeFn(cx, cy, ax, ay, px, py);
      const w2 = edgeFn(ax, ay, bx, by, px, py);
      const inside =
        (w0 > 0 || (w0 === 0 && tl0)) &&
        (w1 > 0 || (w1 === 0 && tl1)) &&
        (w2 > 0 || (w2 === 0 && tl2));
      if (inside) {
        blendPixel(rgba, width, x, y, col);
      }
    }
  }
}

function transformedEntityAabb2D(
  e: Entity,
  ctx: Ctx,
): { readonly minE: Q; readonly maxE: Q; readonly minN: Q; readonly maxN: Q } {
  const corners = transformBoxCorners(e.bounds, e.pose, ctx);
  let minE = corners[0]![0];
  let maxE = corners[0]![0];
  let minN = corners[0]![1];
  let maxN = corners[0]![1];
  for (let i = 1; i < corners.length; i++) {
    const c = corners[i]!;
    if (cmpQ(c[0], minE) < 0) minE = c[0];
    if (cmpQ(c[0], maxE) > 0) maxE = c[0];
    if (cmpQ(c[1], minN) < 0) minN = c[1];
    if (cmpQ(c[1], maxN) > 0) maxN = c[1];
  }
  return { minE, maxE, minN, maxN };
}

function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
}

function chooseLabelPosition(
  anchorX: number,
  anchorY: number,
  labelLen: number,
  contentRect: Rect,
  placed: readonly Rect[],
): { readonly x: number; readonly y: number; readonly rect: Rect } {
  const w = labelLen * 6;
  const h = 7;
  const maxX = Math.max(contentRect.x, contentRect.x + contentRect.width - w - 1);
  const maxY = Math.max(contentRect.y, contentRect.y + contentRect.height - h - 1);
  const clampX = (x: number): number => Math.max(contentRect.x + 1, Math.min(maxX, Math.trunc(x)));
  const clampY = (y: number): number => Math.max(contentRect.y + 1, Math.min(maxY, Math.trunc(y)));

  const xCandidates = [
    anchorX + 5,
    anchorX - 5 - w,
    anchorX - Math.floor(w / 2),
  ];
  const yOffsets = [0, -10, 10, -20, 20, -30, 30, -40, 40];

  for (const dy of yOffsets) {
    for (const rawX of xCandidates) {
      const cx = clampX(rawX);
      const cy = clampY(anchorY - 3 + dy);
      const cand: Rect = { x: cx, y: cy, width: w, height: h };
      if (!placed.some((p) => rectsOverlap(cand, p))) {
        return { x: cx, y: cy, rect: cand };
      }
    }
  }
  const fallbackX = clampX(anchorX + 5);
  const fallbackY = clampY(anchorY - 3);
  return { x: fallbackX, y: fallbackY, rect: { x: fallbackX, y: fallbackY, width: w, height: h } };
}

function chooseScaleYards(maxBarPx: number, yardsPerPixel: number): readonly [number, number] {
  const maxYards = maxBarPx * yardsPerPixel;
  if (!(maxYards > 0) || !Number.isFinite(maxYards)) return [1, 1];
  const exponent = Math.floor(Math.log10(maxYards));
  const candidates = [5, 2, 1];
  for (let e = exponent + 1; e >= exponent - 3; e--) {
    const base = 10 ** e;
    for (const mult of candidates) {
      const yards = mult * base;
      const px = roundHalfEven(yards / yardsPerPixel);
      if (yards <= maxYards && px >= 1) {
        return [yards, px];
      }
    }
  }
  return [1, Math.max(1, roundHalfEven(1 / yardsPerPixel))];
}

function hillshadeColor(normH: number, nx: number, ny: number, nz: number): RGBA {
  // Northwest light (-1, 1, 2) normalized
  const invLight = 1 / Math.sqrt(6);
  const len = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
  const dot = Math.max(0, ((nx / len) * -1 + (ny / len) * 1 + (nz / len) * 2) * invLight);
  const shade = 0.35 + 0.65 * dot;

  // Brown-to-green ramp
  const t = Math.max(0, Math.min(1, normH));
  const baseR = 112 + (78 - 112) * t;
  const baseG = 92 + (146 - 92) * t;
  const baseB = 64 + (72 - 64) * t;
  return [
    Math.max(0, Math.min(255, Math.round(baseR * shade))),
    Math.max(0, Math.min(255, Math.round(baseG * shade))),
    Math.max(0, Math.min(255, Math.round(baseB * shade))),
    255,
  ];
}

function classifyEntity(e: Entity): "wmo" | "m2" | "portal" | "chest" | "boss" | "mob" {
  const k = e.kind.toLowerCase();
  if (k.includes("boss")) return "boss";
  if (k.includes("portal") || k.includes("landing") || k.includes("exit")) return "portal";
  if (k.includes("chest") || k.includes("loot") || k.includes("reward")) return "chest";
  if (k.includes("wmo") || k.includes("room") || k.includes("hall") || k.includes("door") || k.includes("building")) return "wmo";
  if (k.includes("m2") || k.includes("prop") || k.includes("doodad")) return "m2";
  if (k.includes("creature") || k.includes("spawn") || k.includes("mob") || k.includes("trash") || k.includes("npc")) return "mob";
  if (e.faces.length > 0) return "wmo";
  return "m2";
}

function sortById<T extends { readonly id: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

function formatScaleLabel(yards: number): string {
  if (yards >= 1) {
    return Number.isInteger(yards) ? `${yards}YD` : `${yards.toFixed(1)}YD`;
  }
  return `${yards.toFixed(2)}YD`;
}

function validateView(v: View, pixelCap: number): { widthPx: number; heightPx: number; contentRect: Rect } {
  if (
    !Number.isSafeInteger(v.width) ||
    !Number.isSafeInteger(v.height) ||
    !Number.isSafeInteger(v.gutter) ||
    v.width < 1 ||
    v.height < 1 ||
    v.gutter < 0
  ) {
    throw new HmdError({
      exit: 2,
      code: "PREVIEW_INVALID_VIEW",
      stage: "preview",
      message: "Preview view width/height must be positive integers and gutter non-negative.",
      path: null,
      span: null,
      profile: null,
      expected: "width>=1,height>=1,gutter>=0",
      observed: `${v.width}x${v.height}+${v.gutter}`,
      retryable: false,
    });
  }
  const ypp = qToNumber(v.yardsPerPixel);
  if (!(ypp > 0) || !Number.isFinite(ypp)) {
    throw new HmdError({
      exit: 2,
      code: "PREVIEW_INVALID_SCALE",
      stage: "preview",
      message: "Preview yardsPerPixel must be a positive finite rational.",
      path: null,
      span: null,
      profile: null,
      expected: "> 0",
      observed: ypp,
      retryable: false,
    });
  }
  const widthPx = v.width + v.gutter;
  const heightPx = v.height;
  if (widthPx > MAX_DIMENSION || heightPx > MAX_DIMENSION || widthPx * heightPx > pixelCap) {
    throw new HmdError({
      exit: 2,
      code: "PREVIEW_SIZE_LIMIT",
      stage: "preview",
      message: "Preview dimensions exceed configured pixel or dimension limits.",
      path: null,
      span: null,
      profile: null,
      expected: pixelCap,
      observed: widthPx * heightPx,
      retryable: false,
    });
  }
  return {
    widthPx,
    heightPx,
    contentRect: { x: 0, y: 0, width: v.width, height: v.height },
  };
}

function pointToScreenFloat(pt: V, v: View, rect: Rect): readonly [number, number] {
  const ox = qToNumber(v.originE);
  const on = qToNumber(v.originN);
  const q = qToNumber(v.yardsPerPixel);
  return [(qToNumber(pt[0]) - ox) / q + rect.x, (on - qToNumber(pt[1])) / q + rect.y];
}

/**
 * Pure-TS multi-layer top-down review renderer.
 * Draws the 8 layers in Pass 2 paint order onto an opaque RGBA8 buffer and encodes as PNG.
 */
export function render(s: Scene, r: Review, v: View): Preview {
  const limits = s.input.ctx.limits;
  const { widthPx, heightPx, contentRect } = validateView(v, limits.pixels);
  const rgba = new Uint8Array(widthPx * heightPx * 4);

  // Base fill
  for (let y = 0; y < heightPx; y++) {
    for (let x = 0; x < widthPx; x++) {
      const idx = (y * widthPx + x) * 4;
      if (inRect(x, y, contentRect)) {
        rgba[idx] = COL_BG[0];
        rgba[idx + 1] = COL_BG[1];
        rgba[idx + 2] = COL_BG[2];
        rgba[idx + 3] = COL_BG[3];
      } else {
        rgba[idx] = COL_GUTTER_BG[0];
        rgba[idx + 1] = COL_GUTTER_BG[1];
        rgba[idx + 2] = COL_GUTTER_BG[2];
        rgba[idx + 3] = COL_GUTTER_BG[3];
      }
    }
  }

  const layers: PreviewLayer[] = [];

  // Layer 1: heightmap
  let minZ = Number.POSITIVE_INFINITY;
  let maxZ = Number.NEGATIVE_INFINITY;
  const floorFaces = s.faces.filter((f) => f.floor === v.floor && f.support);
  for (const f of floorFaces) {
    for (const vert of f.vertices) {
      const z = qToNumber(vert[2]);
      if (z < minZ) minZ = z;
      if (z > maxZ) maxZ = z;
    }
  }
  const hasTerrainHeights = s.terrain.length > 0;
  if (hasTerrainHeights) {
    for (const tile of s.terrain) {
      for (const chunk of tile.chunks) {
        for (const h of chunk.heights) {
          const z = qToNumber(h);
          if (z < minZ) minZ = z;
          if (z > maxZ) maxZ = z;
        }
      }
    }
  }

  let heightmapStatus: PreviewLayer["status"] = "empty";
  if (floorFaces.length > 0 || hasTerrainHeights) {
    heightmapStatus = "rendered";
    // Hatch unknown background inside contentRect first
    for (let y = contentRect.y; y < contentRect.y + contentRect.height; y++) {
      for (let x = contentRect.x; x < contentRect.x + contentRect.width; x++) {
        blendPixel(rgba, widthPx, x, y, (x + y) % 6 === 0 ? COL_UNKNOWN_HATCH : COL_UNKNOWN);
      }
    }

    const span = maxZ > minZ ? maxZ - minZ : 0;
    const sortedFaces = [...floorFaces].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
    for (const f of sortedFaces) {
      const [v0, v1, v2] = f.vertices;
      const p0 = pointToScreenFloat(v0, v, contentRect);
      const p1 = pointToScreenFloat(v1, v, contentRect);
      const p2 = pointToScreenFloat(v2, v, contentRect);

      const e1x = qToNumber(v1[0]) - qToNumber(v0[0]);
      const e1y = qToNumber(v1[1]) - qToNumber(v0[1]);
      const e1z = qToNumber(v1[2]) - qToNumber(v0[2]);
      const e2x = qToNumber(v2[0]) - qToNumber(v0[0]);
      const e2y = qToNumber(v2[1]) - qToNumber(v0[1]);
      const e2z = qToNumber(v2[2]) - qToNumber(v0[2]);
      let nx = e1y * e2z - e1z * e2y;
      let ny = e1z * e2x - e1x * e2z;
      let nz = e1x * e2y - e1y * e2x;
      if (nz < 0) {
        nx = -nx;
        ny = -ny;
        nz = -nz;
      }
      const avgZ = (qToNumber(v0[2]) + qToNumber(v1[2]) + qToNumber(v2[2])) / 3;
      const normH = span > 0 ? (avgZ - minZ) / span : 0.5;
      const col = hillshadeColor(normH, nx, ny, nz);
      rasterTriangle(rgba, widthPx, contentRect, p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], col);
    }

    // Terrain chunk sample dots/cells when present
    if (hasTerrainHeights) {
      const tileYards = 1600 / 3;
      const chunkYards = tileYards / 16;
      const cellYards = chunkYards / 8;
      const ox = qToNumber(v.originE);
      const on = qToNumber(v.originN);
      const ypp = qToNumber(v.yardsPerPixel);
      for (const tile of s.terrain) {
        const [tx, ty] = tile.tile;
        const tileBaseE = tx * tileYards - 51200 / 3;
        const tileBaseN = 51200 / 3 - ty * tileYards;
        for (let ci = 0; ci < tile.chunks.length; ci++) {
          const chunk = tile.chunks[ci]!;
          const cx = ci % 16;
          const cy = Math.floor(ci / 16);
          const chBaseE = tileBaseE + cx * chunkYards;
          const chBaseN = tileBaseN - cy * chunkYards;
          const samples = chunk.heights;
          const meanZ =
            samples.length > 0
              ? samples.reduce((acc, q) => acc + qToNumber(q), 0) / samples.length
              : 0;
          const normH = span > 0 ? (meanZ - minZ) / span : 0.5;
          const col = hillshadeColor(normH, 0, 0, 1);
          const x0 = Math.floor((chBaseE - ox) / ypp) + contentRect.x;
          const y0 = Math.floor((on - chBaseN) / ypp) + contentRect.y;
          const x1 = Math.floor((chBaseE + chunkYards - ox) / ypp) + contentRect.x;
          const y1 = Math.floor((on - (chBaseN - chunkYards)) / ypp) + contentRect.y;
          const rx0 = Math.max(contentRect.x, x0);
          const rx1 = Math.min(contentRect.x + contentRect.width - 1, Math.max(x0, x1 - 1));
          const ry0 = Math.max(contentRect.y, y0);
          const ry1 = Math.min(contentRect.y + contentRect.height - 1, Math.max(y0, y1 - 1));
          for (let py = ry0; py <= ry1; py++) {
            for (let px = rx0; px <= rx1; px++) {
              blendPixel(rgba, widthPx, px, py, col);
            }
          }
          void cellYards;
        }
      }
    }
  }
  layers.push({ name: "heightmap", status: heightmapStatus });

  // Layer 2: water-mask
  let waterCount = 0;
  if (s.terrain.length > 0) {
    const tileYards = 1600 / 3;
    const chunkYards = tileYards / 16;
    const cellYards = chunkYards / 8;
    const ox = qToNumber(v.originE);
    const on = qToNumber(v.originN);
    const ypp = qToNumber(v.yardsPerPixel);
    for (const tile of s.terrain) {
      const [tx, ty] = tile.tile;
      const tileBaseE = tx * tileYards - 51200 / 3;
      const tileBaseN = 51200 / 3 - ty * tileYards;
      for (let ci = 0; ci < tile.chunks.length; ci++) {
        const chunk = tile.chunks[ci]!;
        if (chunk.fluids.length === 0) continue;
        const cx = ci % 16;
        const cy = Math.floor(ci / 16);
        const chBaseE = tileBaseE + cx * chunkYards;
        const chBaseN = tileBaseN - cy * chunkYards;
        for (const fluid of chunk.fluids) {
          for (let ly = 0; ly < 8; ly++) {
            for (let lx = 0; lx < 8; lx++) {
              const cellVal = fluid.cells[ly * 8 + lx] ?? 0x0f;
              if ((cellVal & 0x0f) === 0x0f) continue;
              waterCount++;
              const cellE = chBaseE + lx * cellYards;
              const cellN = chBaseN - ly * cellYards;
              const x0 = Math.floor((cellE - ox) / ypp) + contentRect.x;
              const y0 = Math.floor((on - cellN) / ypp) + contentRect.y;
              const x1 = Math.max(x0, Math.floor((cellE + cellYards - ox) / ypp) + contentRect.x - 1);
              const y1 = Math.max(y0, Math.floor((on - (cellN - cellYards)) / ypp) + contentRect.y - 1);
              for (let py = y0; py <= y1; py++) {
                for (let px = x0; px <= x1; px++) {
                  if (!inRect(px, py, contentRect)) continue;
                  let col: RGBA;
                  if (fluid.kind === "magma") {
                    col = (px + py) % 4 === 0 ? COL_LAVA_STRIPE : COL_LAVA;
                  } else if (fluid.kind === "slime") {
                    col = (px - py + 1024) % 4 === 0 ? COL_SLIME_STRIPE : COL_SLIME;
                  } else {
                    col = py % 3 === 0 ? COL_WATER_STRIPE : COL_WATER;
                  }
                  blendPixel(rgba, widthPx, px, py, col);
                }
              }
            }
          }
        }
      }
    }
  }
  layers.push({ name: "water-mask", status: waterCount > 0 ? "rendered" : "empty" });

  // Layer 3: corridor-diagnostics
  let diagCount = 0;
  for (const w of r.witnesses) {
    const loc = w.finding.location;
    if (!loc) continue;
    diagCount++;
    const eQ: Q = [BigInt(Math.round(loc.x * 4096)), 4096n];
    const nQ: Q = [BigInt(Math.round(loc.y * 4096)), 4096n];
    const [px, py] = projectPixel(eQ, nQ, v, contentRect);
    const slack = qToNumber(w.actual) - qToNumber(w.limit);
    const col = slack < 0 ? COL_CLEAR_RED : slack <= 0.25 ? COL_CLEAR_AMBER : COL_CLEAR_TEAL;
    drawCircle(rgba, widthPx, contentRect, px, py, 3, col, true);
  }
  layers.push({ name: "corridor-diagnostics", status: diagCount > 0 ? "rendered" : "empty" });

  // Sort entities once by ascending ID for deterministic tie-breaking
  const entities = sortById(s.entities.filter((e) => e.floor === v.floor));

  // Layer 4: wmo-footprints
  let wmoCount = 0;
  for (const e of entities) {
    if (classifyEntity(e) !== "wmo") continue;
    wmoCount++;
    if (e.faces.length > 0) {
      for (const f of e.faces) {
        const p0 = pointToScreenFloat(f.vertices[0], v, contentRect);
        const p1 = pointToScreenFloat(f.vertices[1], v, contentRect);
        const p2 = pointToScreenFloat(f.vertices[2], v, contentRect);
        rasterTriangle(rgba, widthPx, contentRect, p0[0], p0[1], p1[0], p1[1], p2[0], p2[1], COL_WMO_FILL);
        drawLine(rgba, widthPx, contentRect, p0[0], p0[1], p1[0], p1[1], COL_WMO_STROKE);
        drawLine(rgba, widthPx, contentRect, p1[0], p1[1], p2[0], p2[1], COL_WMO_STROKE);
        drawLine(rgba, widthPx, contentRect, p2[0], p2[1], p0[0], p0[1], COL_WMO_STROKE);
      }
    } else {
      const box = transformedEntityAabb2D(e, s.input.ctx);
      const [x0, y0] = projectPixel(box.minE, box.maxN, v, contentRect);
      const [x1, y1] = projectPixel(box.maxE, box.minN, v, contentRect);
      const isDoor = e.kind.toLowerCase().includes("door");
      drawRectStroke(rgba, widthPx, contentRect, x0, y0, x1, y1, isDoor ? COL_WMO_DOOR : COL_WMO_STROKE, isDoor ? 0 : 2);
    }
  }
  layers.push({ name: "wmo-footprints", status: wmoCount > 0 ? "rendered" : "empty" });

  // Layer 5: m2-markers
  let m2Count = 0;
  for (const e of entities) {
    if (classifyEntity(e) !== "m2") continue;
    m2Count++;
    const [px, py] = projectPixel(e.pose.anchor[0], e.pose.anchor[1], v, contentRect);
    drawCross(rgba, widthPx, contentRect, px, py, 3, COL_M2);
    const box = transformedEntityAabb2D(e, s.input.ctx);
    const [bx0, by0] = projectPixel(box.minE, box.maxN, v, contentRect);
    const [bx1, by1] = projectPixel(box.maxE, box.minN, v, contentRect);
    if (bx1 !== bx0 || by1 !== by0) {
      drawRectStroke(rgba, widthPx, contentRect, bx0, by0, bx1, by1, [COL_M2[0], COL_M2[1], COL_M2[2], 140], 2);
    }
  }
  layers.push({ name: "m2-markers", status: m2Count > 0 ? "rendered" : "empty" });

  // Layer 6: spawns-patrols
  let spawnPatrolCount = 0;
  const routes = sortById(s.routes.filter((rt) => rt.floor === v.floor));
  const yppNum = qToNumber(v.yardsPerPixel);
  for (const rt of routes) {
    if (rt.points.length === 0) continue;
    spawnPatrolCount++;
    for (let i = 0; i < rt.points.length - 1; i++) {
      const pA = projectPixel(rt.points[i]![0], rt.points[i]![1], v, contentRect);
      const pB = projectPixel(rt.points[i + 1]![0], rt.points[i + 1]![1], v, contentRect);
      drawLine(rgba, widthPx, contentRect, pA[0], pA[1], pB[0], pB[1], COL_PATROL);
      // Simple arrow head at segment end
      const dx = pB[0] - pA[0];
      const dy = pB[1] - pA[1];
      const len = Math.hypot(dx, dy);
      if (len >= 4) {
        const ux = dx / len;
        const uy = dy / len;
        drawLine(rgba, widthPx, contentRect, pB[0], pB[1], pB[0] - ux * 3 - uy * 2, pB[1] - uy * 3 + ux * 2, COL_PATROL);
        drawLine(rgba, widthPx, contentRect, pB[0], pB[1], pB[0] - ux * 3 + uy * 2, pB[1] - uy * 3 - ux * 2, COL_PATROL);
      }
    }
    const nomYards = rt.radius !== null ? qToNumber(rt.radius) : 25;
    const extYards = nomYards + 3;
    const rNom = nomYards / yppNum;
    const rExt = extYards / yppNum;
    for (const pt of rt.points) {
      const [px, py] = projectPixel(pt[0], pt[1], v, contentRect);
      drawCircle(rgba, widthPx, contentRect, px, py, rNom, COL_PULL_NOMINAL, false, true);
      drawCircle(rgba, widthPx, contentRect, px, py, rExt, COL_PULL_EXT, false, true);
    }
  }
  for (const e of entities) {
    const cls = classifyEntity(e);
    if (cls !== "mob" && cls !== "boss") continue;
    spawnPatrolCount++;
    const [px, py] = projectPixel(e.pose.anchor[0], e.pose.anchor[1], v, contentRect);
    if (cls === "boss") {
      drawStar(rgba, widthPx, contentRect, px, py, 4, COL_BOSS);
    } else {
      drawCircle(rgba, widthPx, contentRect, px, py, 2, COL_MOB, true);
    }
  }
  layers.push({ name: "spawns-patrols", status: spawnPatrolCount > 0 ? "rendered" : "empty" });

  // Layer 7: portal-chest-markers (with deterministic label de-overlapping)
  let markerCount = 0;
  const placedLabels: Rect[] = [];
  for (const e of entities) {
    const cls = classifyEntity(e);
    if (cls !== "portal" && cls !== "chest") continue;
    markerCount++;
    const [px, py] = projectPixel(e.pose.anchor[0], e.pose.anchor[1], v, contentRect);
    if (cls === "portal") {
      drawDiamond(rgba, widthPx, contentRect, px, py, 3, COL_PORTAL);
    } else {
      drawSquare(rgba, widthPx, contentRect, px, py, 2, COL_CHEST);
    }
    if (contentRect.width >= 64 && contentRect.height >= 32) {
      const maxChars = Math.min(12, Math.max(4, Math.floor((contentRect.width - 8) / 6)));
      const label = e.id.length > maxChars ? e.id.slice(0, maxChars) : e.id;
      const pos = chooseLabelPosition(px, py, label.length, contentRect, placedLabels);
      placedLabels.push(pos.rect);
      drawText(rgba, widthPx, contentRect, label, pos.x, pos.y, cls === "portal" ? COL_PORTAL : COL_CHEST, 1);
    }
  }
  layers.push({ name: "portal-chest-markers", status: markerCount > 0 ? "rendered" : "empty" });

  // Layer 8: legend
  let legendStatus: PreviewLayer["status"] = "not-requested";
  if (v.gutter > 0) {
    legendStatus = "rendered";
    const gutterRect: Rect = { x: v.width, y: 0, width: v.gutter, height: heightPx };
    drawLine(rgba, widthPx, gutterRect, v.width, 0, v.width, heightPx - 1, COL_GUTTER_BORDER);

    let ty = 6;
    const tx = v.width + 6;
    const evidence = s.input.ctx.target.evidenceMode.toUpperCase();
    drawText(rgba, widthPx, gutterRect, "^ NORTH", tx, ty, COL_TEXT, 1);
    ty += 10;
    drawText(rgba, widthPx, gutterRect, `FLOOR:${v.floor}`, tx, ty, COL_TEXT_DIM, 1);
    ty += 10;
    drawText(rgba, widthPx, gutterRect, evidence, tx, ty, evidence === "SYNTHETIC" ? COL_TEXT_SYNTH : COL_TEXT, 1);
    ty += 10;
    drawText(rgba, widthPx, gutterRect, "UNITS:YARDS", tx, ty, COL_TEXT_DIM, 1);
    ty += 12;

    const keys: readonly { readonly label: string; readonly color: RGBA; readonly shape: "sq" | "ci" | "st" | "di" | "cr" }[] = [
      { label: "WATER", color: COL_WATER, shape: "sq" },
      { label: "LAVA", color: COL_LAVA, shape: "sq" },
      { label: "SLIME", color: COL_SLIME, shape: "sq" },
      { label: "WMO", color: COL_WMO_STROKE, shape: "sq" },
      { label: "M2", color: COL_M2, shape: "cr" },
      { label: "MOB", color: COL_MOB, shape: "ci" },
      { label: "BOSS", color: COL_BOSS, shape: "st" },
      { label: "PORTAL", color: COL_PORTAL, shape: "di" },
      { label: "CHEST", color: COL_CHEST, shape: "sq" },
    ];
    for (const k of keys) {
      if (ty + 10 > heightPx - 24) break;
      const sx = tx + 3;
      const sy = ty + 3;
      if (k.shape === "ci") drawCircle(rgba, widthPx, gutterRect, sx, sy, 2, k.color, true);
      else if (k.shape === "st") drawStar(rgba, widthPx, gutterRect, sx, sy, 3, k.color);
      else if (k.shape === "di") drawDiamond(rgba, widthPx, gutterRect, sx, sy, 3, k.color);
      else if (k.shape === "cr") drawCross(rgba, widthPx, gutterRect, sx, sy, 2, k.color);
      else drawSquare(rgba, widthPx, gutterRect, sx, sy, 2, k.color);
      drawText(rgba, widthPx, gutterRect, k.label, tx + 10, ty, COL_TEXT, 1);
      ty += 10;
    }

    // Scale bar: largest 1, 2, or 5 * 10^k fitting <= min(contentRect.width / 4, gutterWidth - 12) pixels
    const maxBarPx = Math.max(4, Math.min(Math.floor(contentRect.width / 4), gutterRect.width - 12));
    const [scaleYards, barPx] = chooseScaleYards(maxBarPx, yppNum);
    const barY = Math.max(ty + 4, heightPx - 18);
    if (barY + 12 <= heightPx) {
      drawText(rgba, widthPx, gutterRect, formatScaleLabel(scaleYards), tx, barY, COL_TEXT, 1);
      const clampedPx = Math.max(1, Math.min(gutterRect.width - 12, barPx));
      drawLine(rgba, widthPx, gutterRect, tx, barY + 9, tx + clampedPx, barY + 9, COL_TEXT);
      drawLine(rgba, widthPx, gutterRect, tx, barY + 7, tx, barY + 11, COL_TEXT);
      drawLine(rgba, widthPx, gutterRect, tx + clampedPx, barY + 7, tx + clampedPx, barY + 11, COL_TEXT);
    }
  }
  layers.push({ name: "legend", status: legendStatus });

  const pixelSha256 = sha256(rgba);
  const encoded = png({ width: widthPx, height: heightPx, rgba }, limits);

  const hasElevBounds = Number.isFinite(minZ) && Number.isFinite(maxZ);
  const summary: PreviewSummary = hasElevBounds
    ? {
        widthPx,
        heightPx,
        contentRect,
        originE: qToNumber(v.originE),
        originN: qToNumber(v.originN),
        yardsPerPixel: qToNumber(v.yardsPerPixel),
        elevationMinYards: minZ,
        elevationMaxYards: maxZ,
        frameId: FRAME_ID,
        paletteVersion: PALETTE_VERSION,
        layers,
      }
    : {
        widthPx,
        heightPx,
        contentRect,
        originE: qToNumber(v.originE),
        originN: qToNumber(v.originN),
        yardsPerPixel: qToNumber(v.yardsPerPixel),
        frameId: FRAME_ID,
        paletteVersion: PALETTE_VERSION,
        layers,
      };

  return {
    png: encoded,
    pixelSha256,
    summary,
  };
}
