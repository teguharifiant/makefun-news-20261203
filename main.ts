// THE WORLD TODAY — 3 December 2026
// A one-page newspaper front page drawn entirely by code.
// No network, no assets, no timestamps: the same input always
// produces the same PNG bytes.
//
// Run:  node main.ts [output-path]
// Default output: /output/entry.png

import * as fs from "node:fs";
import * as path from "node:path";
import * as zlib from "node:zlib";

// ------------------------------------------------------------------
// PNG encoding (CRC32 + zlib deflate, both deterministic)
// ------------------------------------------------------------------

const CRC_TABLE: number[] = (() => {
  const table: number[] = [];
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) {
      c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    table.push(c >>> 0);
  }
  return table;
})();

function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const typeBuf = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0);
  return Buffer.concat([len, typeBuf, data, crc]);
}

function encodePng(width: number, height: number, rgb: Buffer): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // colour type 2 = RGB
  ihdr[10] = 0; // compression
  ihdr[11] = 0; // filter
  ihdr[12] = 0; // interlace
  const raw = Buffer.alloc(height * (1 + width * 3));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + width * 3)] = 0; // filter type 0: none
    rgb.copy(raw, y * (1 + width * 3) + 1, y * width * 3, (y + 1) * width * 3);
  }
  const idat = zlib.deflateSync(raw, { level: 9 });
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  return Buffer.concat([
    sig,
    pngChunk("IHDR", ihdr),
    pngChunk("IDAT", idat),
    pngChunk("IEND", Buffer.alloc(0)),
  ]);
}

// ------------------------------------------------------------------
// Canvas: a plain RGB raster with a few drawing primitives
// ------------------------------------------------------------------

type RGB = [number, number, number];

const PAPER: RGB = [247, 242, 231];
const INK: RGB = [17, 17, 17];
const RED: RGB = [176, 32, 32];
const SKY: RGB = [191, 211, 224];
const SKY_DARK: RGB = [160, 186, 205];
const CREAM: RGB = [232, 220, 195];
const CREAM_DARK: RGB = [208, 192, 160];
const ROOF: RGB = [122, 74, 58];
const STONE: RGB = [90, 84, 74];
const SMOKE: RGB = [138, 138, 138];
const SMOKE_DARK: RGB = [104, 104, 104];
const GROUND: RGB = [74, 70, 62];
const GOLD: RGB = [176, 141, 58];

class Canvas {
  readonly w: number;
  readonly h: number;
  readonly data: Buffer;

  constructor(w: number, h: number, bg: RGB) {
    this.w = w;
    this.h = h;
    this.data = Buffer.alloc(w * h * 3);
    for (let i = 0; i < w * h; i++) {
      this.data[i * 3] = bg[0];
      this.data[i * 3 + 1] = bg[1];
      this.data[i * 3 + 2] = bg[2];
    }
  }

  set(x: number, y: number, c: RGB): void {
    if (x < 0 || y < 0 || x >= this.w || y >= this.h) return;
    const i = (y * this.w + x) * 3;
    this.data[i] = c[0];
    this.data[i + 1] = c[1];
    this.data[i + 2] = c[2];
  }

  fillRect(x: number, y: number, w: number, h: number, c: RGB): void {
    for (let j = y; j < y + h; j++) {
      for (let i = x; i < x + w; i++) this.set(i, j, c);
    }
  }

  // Hollow rectangle with a border of `t` pixels.
  rect(x: number, y: number, w: number, h: number, c: RGB, t = 1): void {
    this.fillRect(x, y, w, t, c);
    this.fillRect(x, y + h - t, w, t, c);
    this.fillRect(x, y, t, h, c);
    this.fillRect(x + w - t, y, t, h, c);
  }

  line(x0: number, y0: number, x1: number, y1: number, c: RGB): void {
    const dx = Math.abs(x1 - x0);
    const dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1;
    const sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let x = x0;
    let y = y0;
    for (;;) {
      this.set(x, y, c);
      if (x === x1 && y === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y += sy;
      }
    }
  }

  fillCircle(cx: number, cy: number, r: number, c: RGB): void {
    for (let y = cy - r; y <= cy + r; y++) {
      const dy = y - cy;
      const half = Math.floor(Math.sqrt(Math.max(0, r * r - dy * dy)));
      for (let x = cx - half; x <= cx + half; x++) this.set(x, y, c);
    }
  }

  // Scanline fill for a simple polygon given as [x, y] pairs.
  fillPoly(points: Array<[number, number]>, c: RGB): void {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const [, y] of points) {
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    for (let y = Math.floor(minY); y <= Math.ceil(maxY); y++) {
      const xs: number[] = [];
      for (let i = 0; i < points.length; i++) {
        const [x0, y0] = points[i];
        const [x1, y1] = points[(i + 1) % points.length];
        if ((y0 <= y && y1 > y) || (y1 <= y && y0 > y)) {
          xs.push(x0 + ((y - y0) * (x1 - x0)) / (y1 - y0));
        }
      }
      xs.sort((a, b) => a - b);
      for (let k = 0; k + 1 < xs.length; k += 2) {
        for (let x = Math.ceil(xs[k]); x <= Math.floor(xs[k + 1]); x++) {
          this.set(x, y, c);
        }
      }
    }
  }
}

// ------------------------------------------------------------------
// Bitmap font: hand-drawn 5x7 glyphs, "#" = on, "." = off
// ------------------------------------------------------------------

const FONT: Record<string, string[]> = {
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  B: ["11110", "10001", "10001", "11110", "10001", "10001", "11110"],
  C: ["01110", "10001", "10000", "10000", "10000", "10001", "01110"],
  D: ["11110", "10001", "10001", "10001", "10001", "10001", "11110"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  G: ["01110", "10001", "10000", "10111", "10001", "10001", "01111"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
  J: ["00111", "00010", "00010", "00010", "00010", "10010", "01100"],
  K: ["10001", "10010", "10100", "11000", "10100", "10010", "10001"],
  L: ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  Q: ["01110", "10001", "10001", "10001", "10101", "10010", "01101"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  U: ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
  V: ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
  W: ["10001", "10001", "10001", "10101", "10101", "11011", "10001"],
  X: ["10001", "10001", "01010", "00100", "01010", "10001", "10001"],
  Y: ["10001", "10001", "01010", "00100", "00100", "00100", "00100"],
  Z: ["11111", "00001", "00010", "00100", "01000", "10000", "11111"],
  "0": ["01110", "10001", "10011", "10101", "11001", "10001", "01110"],
  "1": ["00100", "01100", "00100", "00100", "00100", "00100", "01110"],
  "2": ["01110", "10001", "00001", "00110", "01000", "10000", "11111"],
  "3": ["11110", "00001", "00001", "01110", "00001", "00001", "11110"],
  "4": ["00010", "00110", "01010", "10010", "11111", "00010", "00010"],
  "5": ["11111", "10000", "11110", "00001", "00001", "10001", "01110"],
  "6": ["00110", "01000", "10000", "11110", "10001", "10001", "01110"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  "8": ["01110", "10001", "10001", "01110", "10001", "10001", "01110"],
  "9": ["01110", "10001", "10001", "01111", "00001", "00010", "01100"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
  ".": ["00000", "00000", "00000", "00000", "00000", "01100", "01100"],
  ",": ["00000", "00000", "00000", "00000", "01100", "00100", "01000"],
  ":": ["00000", "01100", "01100", "00000", "01100", "01100", "00000"],
  ";": ["00000", "01100", "01100", "00000", "01100", "00100", "01000"],
  "!": ["00100", "00100", "00100", "00100", "00100", "00000", "00100"],
  "?": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
  "'": ["00100", "00100", "01000", "00000", "00000", "00000", "00000"],
  '"': ["01010", "01010", "00000", "00000", "00000", "00000", "00000"],
  "-": ["00000", "00000", "00000", "01110", "00000", "00000", "00000"],
  "(": ["00010", "00100", "01000", "01000", "01000", "00100", "00010"],
  ")": ["01000", "00100", "00010", "00010", "00010", "00100", "01000"],
  "/": ["00001", "00010", "00010", "00100", "01000", "01000", "10000"],
  "&": ["01100", "10010", "10100", "01000", "10101", "10010", "01101"],
  "%": ["11001", "11010", "00010", "00100", "01000", "01011", "10011"],
  $: ["00100", "01111", "10100", "01110", "00101", "11110", "00100"],
  "+": ["00000", "00100", "00100", "11111", "00100", "00100", "00000"],
  "=": ["00000", "00000", "11111", "00000", "11111", "00000", "00000"],
  "*": ["00000", "10101", "01110", "11111", "01110", "10101", "00000"],
  "#": ["01010", "01010", "11111", "01010", "11111", "01010", "01010"],
  _: ["00000", "00000", "00000", "00000", "00000", "00000", "11111"],
  "[": ["01110", "01000", "01000", "01000", "01000", "01000", "01110"],
  "]": ["01110", "00010", "00010", "00010", "00010", "00010", "01110"],
  "\u2022": ["00000", "00000", "01100", "01100", "01100", "00000", "00000"],
  "?2": ["01110", "10001", "00001", "00110", "00100", "00000", "00100"],
};

function drawChar(cv: Canvas, x: number, y: number, ch: string, s: number, c: RGB): void {
  const glyph = FONT[ch] ?? FONT["?"];
  for (let row = 0; row < 7; row++) {
    for (let col = 0; col < 5; col++) {
      if (glyph[row][col] === "1") {
        cv.fillRect(x + col * s, y + row * s, s, s, c);
      }
    }
  }
}

// Every glyph is 5 units wide plus 1 unit of spacing.
function textWidth(text: string, s: number): number {
  if (text.length === 0) return 0;
  return text.length * 6 * s - s;
}

function drawText(cv: Canvas, x: number, y: number, text: string, s: number, c: RGB): number {
  let cx = x;
  for (const ch of text.toUpperCase()) {
    if (ch === " ") {
      cx += 6 * s;
      continue;
    }
    drawChar(cv, cx, y, ch, s, c);
    cx += 6 * s;
  }
  return cx;
}

function drawTextCentered(cv: Canvas, cx: number, y: number, text: string, s: number, c: RGB): void {
  drawText(cv, cx - Math.floor(textWidth(text, s) / 2), y, text, s, c);
}

// Greedy word wrap; returns lines that fit within maxW pixels.
function wrapText(text: string, s: number, maxW: number): string[] {
  const words = text.toUpperCase().split(/\s+/).filter((w) => w.length > 0);
  const lines: string[] = [];
  let cur = "";
  for (const word of words) {
    const trial = cur === "" ? word : cur + " " + word;
    if (textWidth(trial, s) <= maxW || cur === "") {
      cur = trial;
    } else {
      lines.push(cur);
      cur = word;
    }
  }
  if (cur !== "") lines.push(cur);
  return lines;
}

function drawParagraph(cv: Canvas, x: number, y: number, text: string, s: number, maxW: number, c: RGB, leading: number): number {
  const lines = wrapText(text, s, maxW);
  let cy = y;
  for (const line of lines) {
    drawText(cv, x, cy, line, s, c);
    cy += leading;
  }
  return cy;
}

// ------------------------------------------------------------------
// Lead illustration: the Taras Shevchenko National Opera in Kyiv,
// drawn from simple shapes — facade, columns, pediment, dome,
// drifting smoke and two drones in a grey sky.
// ------------------------------------------------------------------

function drawOpera(cv: Canvas, bx: number, by: number, bw: number, bh: number): void {
  // Sky
  cv.fillRect(bx, by, bw, bh, SKY);
  // A few flat clouds
  cv.fillRect(bx + 60, by + 26, 150, 14, SKY_DARK);
  cv.fillRect(bx + 90, by + 40, 90, 10, SKY_DARK);
  cv.fillRect(bx + bw - 260, by + 18, 170, 12, SKY_DARK);
  cv.fillRect(bx + bw - 220, by + 30, 100, 10, SKY_DARK);

  const groundY = by + bh - 26;
  // Ground
  cv.fillRect(bx, groundY, bw, 26, GROUND);
  cv.fillRect(bx, groundY, bw, 3, STONE);

  // Building footprint, centred
  const bLeft = bx + Math.floor(bw * 0.24);
  const bRight = bx + Math.floor(bw * 0.76);
  const bTop = by + Math.floor(bh * 0.44);
  const bWidth = bRight - bLeft;

  // Main facade
  cv.fillRect(bLeft, bTop, bWidth, groundY - bTop, CREAM);
  cv.rect(bLeft, bTop, bWidth, groundY - bTop, STONE, 2);

  // Dome behind the pediment (drawn first, so only its cap shows)
  const peakX = Math.floor((bLeft + bRight) / 2);
  const peakY = by + Math.floor(bh * 0.26);
  cv.fillCircle(peakX, peakY - 6, 30, ROOF);
  cv.fillRect(peakX - 30, peakY - 6, 60, 8, ROOF);
  cv.line(peakX, peakY - 40, peakX, peakY - 52, STONE);
  cv.fillCircle(peakX, peakY - 54, 4, GOLD);

  // Pediment (triangle) above the facade
  const peakX2 = peakX;
  cv.fillPoly(
    [
      [bLeft - 14, bTop],
      [bRight + 14, bTop],
      [peakX2, peakY],
    ],
    CREAM_DARK,
  );
  cv.line(bLeft - 14, bTop, peakX2, peakY, STONE);
  cv.line(bRight + 14, bTop, peakX2, peakY, STONE);
  // Small round window in the pediment
  cv.fillCircle(peakX, bTop - 18, 9, ROOF);
  cv.fillCircle(peakX, bTop - 18, 5, GOLD);

  // Cornice line
  cv.fillRect(bLeft - 8, bTop - 6, bWidth + 16, 6, STONE);

  // Columns: six, evenly spaced
  const colW = 16;
  const colTop = bTop + 26;
  const colBottom = groundY - 34;
  const innerLeft = bLeft + 26;
  const innerRight = bRight - 26;
  const gap = (innerRight - innerLeft - 6 * colW) / 5;
  for (let i = 0; i < 6; i++) {
    const cx = Math.floor(innerLeft + i * (colW + gap));
    cv.fillRect(cx, colTop, colW, colBottom - colTop, CREAM_DARK);
    cv.rect(cx, colTop, colW, colBottom - colTop, STONE, 1);
    // Capital and base
    cv.fillRect(cx - 3, colTop - 5, colW + 6, 5, STONE);
    cv.fillRect(cx - 3, colBottom, colW + 6, 5, STONE);
  }

  // Arched windows between the outer columns
  for (let i = 0; i < 2; i++) {
    const wx = i === 0 ? bLeft + 34 : bRight - 34 - 26;
    cv.fillRect(wx, colTop + 8, 26, 44, STONE);
    cv.fillCircle(wx + 13, colTop + 8, 13, STONE);
  }

  // Central door
  const doorW = 44;
  const doorX = peakX - Math.floor(doorW / 2);
  cv.fillRect(doorX, groundY - 56, doorW, 56, STONE);
  cv.fillCircle(doorX + Math.floor(doorW / 2), groundY - 56, Math.floor(doorW / 2), STONE);
  cv.line(doorX + Math.floor(doorW / 2), groundY - 56, doorX + Math.floor(doorW / 2), groundY, GOLD);

  // Steps
  cv.fillRect(bLeft - 30, groundY - 8, bWidth + 60, 8, STONE);

  // Smoke: grey puffs rising from the left roof and the right wing
  const puffs: Array<[number, number, number, RGB]> = [
    [bLeft - 40, bTop - 30, 26, SMOKE],
    [bLeft - 70, bTop - 62, 32, SMOKE_DARK],
    [bLeft - 96, bTop - 96, 38, SMOKE],
    [bLeft - 116, bTop - 134, 30, SMOKE_DARK],
    [bRight + 46, bTop - 18, 20, SMOKE],
    [bRight + 72, bTop - 44, 26, SMOKE_DARK],
    [bRight + 92, bTop - 74, 22, SMOKE],
  ];
  for (const [px, py, pr, pc] of puffs) cv.fillCircle(px, py, pr, pc);

  // Two drones in the sky, upper right
  for (const [dx, dy] of [
    [bx + bw - 180, by + 78],
    [bx + bw - 120, by + 108],
  ] as Array<[number, number]>) {
    cv.fillRect(dx - 10, dy - 3, 20, 6, INK);
    cv.line(dx - 16, dy - 8, dx + 16, dy - 8, INK);
    cv.line(dx - 16, dy + 8, dx + 16, dy + 8, INK);
    cv.fillCircle(dx - 16, dy - 8, 2, INK);
    cv.fillCircle(dx + 16, dy - 8, 2, INK);
    cv.fillCircle(dx - 16, dy + 8, 2, INK);
    cv.fillCircle(dx + 16, dy + 8, 2, INK);
  }

  // A small red flag on the left wing, half-mast
  cv.line(bLeft + 8, bTop - 34, bLeft + 8, bTop - 2, INK);
  cv.fillRect(bLeft + 8, bTop - 34, 26, 12, RED);
}

// ------------------------------------------------------------------
// Page layout — 1024 x 1024 newspaper front page
// ------------------------------------------------------------------

const W = 1024;
const H = 1024;
const M = 28; // margin
const CW = W - 2 * M; // content width = 968

const LEAD_BODY =
  "A RUSSIAN DRONE STRIKE DAMAGED UKRAINE'S NATIONAL OPERA BUILDING IN CENTRAL " +
  "KYIV ON WEDNESDAY, KILLING OLEKSANDR MELNYK, AN 80-YEAR-OLD DOUBLE BASSIST " +
  "AND HONOURED ARTIST OF UKRAINE, AND INJURING SEVERAL COLLEAGUES. THE THEATRE " +
  "SUSPENDED PERFORMANCES. OFFICIALS SAID 10 PEOPLE WERE KILLED IN KYIV AND 21 " +
  "ACROSS UKRAINE. THE GERMAN EMBASSY NEARBY WAS ALSO DAMAGED.";

const CAPTION =
  "SMOKE RISES OVER THE TARAS SHEVCHENKO NATIONAL OPERA IN CENTRAL KYIV AFTER " +
  "A DAYTIME DRONE ATTACK SHATTERED ITS WINDOWS AND SET CARS ALIGHT NEARBY.";

interface Story {
  head: string;
  body: string;
}

const STORIES: Story[] = [
  {
    head: "EPSTEIN BILL HEADS TO TRUMP",
    body: "THE SENATE UNANIMOUSLY PASSED A BILL LETTING SURVIVORS AND STATES SUE FOR MORE EPSTEIN FILES.",
  },
  {
    head: "KIM ENDS FIRST STATE VISIT",
    body: "KIM JONG UN TOURED TIANJIN AND HEADED HOME AFTER THE FIRST STATE VISIT TO CHINA IN 44 YEARS.",
  },
  {
    head: "BRENT TOPS $96 A BARREL",
    body: "OIL ROSE AFTER IRAN SAID TWO MORE TANKERS HIT MINES IN THE STRAIT OF HORMUZ. BRENT HIT $96.20.",
  },
  {
    head: "122 BODIES IN CAPE TOWN PROBE",
    body: "POLICE CONFIRMED 122 BODIES IN A FUNERAL-PARLOUR FRAUD INQUIRY. THIRTY HAVE BEEN IDENTIFIED SO FAR.",
  },
  {
    head: "INDIA VOTES ON BIGGER HOUSE",
    body: "INDIA'S RAJYA SABHA WAS SET TO VOTE THURSDAY ON EXPANDING THE LOK SABHA AND A WOMEN'S QUOTA.",
  },
  {
    head: "EU BOARDS SHADOW-FLEET TANKER",
    body: "EU FORCES BOARDED THE SANCTIONED TANKER SOUFIA 1 IN THE ARABIAN SEA, THE FIRST CHECK OF ITS KIND.",
  },
];

function drawPage(cv: Canvas): void {
  // Top double rule
  cv.fillRect(M, 26, CW, 3, INK);
  cv.fillRect(M, 32, CW, 1, INK);

  // Masthead
  drawTextCentered(cv, W / 2, 44, "THE WORLD TODAY", 8, INK);
  drawText(cv, M, 112, "VOL. I", 2, INK);
  const noW = textWidth("NO. 337", 2);
  drawText(cv, W - M - noW, 112, "NO. 337", 2, INK);
  drawTextCentered(cv, W / 2, 108, "THURSDAY 3 DECEMBER 2026", 3, INK);

  // Rules under the masthead
  cv.fillRect(M, 138, CW, 4, INK);
  cv.fillRect(M, 146, CW, 1, INK);

  // Kicker + lead headline
  drawTextCentered(cv, W / 2, 158, "RUSSIA'S WAR IN UKRAINE - KYIV", 2, RED);
  drawTextCentered(cv, W / 2, 182, "DRONE STRIKE HITS", 5, INK);
  drawTextCentered(cv, W / 2, 220, "KYIV OPERA HOUSE", 5, INK);
  drawTextCentered(
    cv,
    W / 2,
    262,
    "ORCHESTRA MUSICIAN KILLED AS THEATRE SUSPENDS SHOWS",
    2,
    INK,
  );

  // Lead illustration
  const illY = 286;
  const illH = 270;
  drawOpera(cv, M, illY, CW, illH);
  cv.rect(M, illY, CW, illH, INK, 3);

  // Caption
  drawParagraph(cv, M, 566, CAPTION, 2, CW, INK, 16);

  // Lead body
  drawParagraph(cv, M, 604, LEAD_BODY, 2, CW, INK, 16);

  // Section rule + header
  cv.fillRect(M, 688, CW, 2, INK);
  drawTextCentered(cv, W / 2, 698, "ALSO IN THE NEWS", 3, INK);

  // Supporting stories: 2 columns x 3 rows
  const cellW = 476;
  const cellH = 82;
  const gapX = 16;
  const gapY = 6;
  const gridY = 724;
  for (let i = 0; i < STORIES.length; i++) {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const cx = M + col * (cellW + gapX);
    const cy = gridY + row * (cellH + gapY);
    cv.fillRect(cx, cy, cellW, 2, INK);
    drawText(cv, cx, cy + 8, STORIES[i].head, 2, INK);
    drawParagraph(cv, cx, cy + 26, STORIES[i].body, 2, cellW, INK, 14);
  }

  // Footer
  cv.fillRect(M, 986, CW, 1, INK);
  drawTextCentered(
    cv,
    W / 2,
    994,
    "SOURCES: REUTERS - BBC - AP - CNN - THE WALL STREET JOURNAL",
    2,
    INK,
  );
}

function main(): void {
  const outArg = process.argv[2];
  const outPath = outArg ? path.resolve(outArg) : "/output/entry.png";
  const cv = new Canvas(W, H, PAPER);
  drawPage(cv);
  const png = encodePng(W, H, cv.data);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, png);
}

main();
