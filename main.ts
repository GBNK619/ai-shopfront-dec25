// TEA TIME — a shop that is itself a giant teapot, 600x800 portrait.
// The building says what it sells before you read the sign: coral teapot
// body, spout with steam, handle, lid with a gold knob, round windows
// showing little teapots, arched door, number 7 plaque beside it.
// Deterministic pure-TypeScript rasterizer: own shape helpers, hand-drawn
// block-letter font, hand-rolled PNG encoder (CRC32 + node:zlib).
// Rendered at 2x and box-downsampled for clean edges. No external deps.
import { deflateSync } from "node:zlib";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OW = 600, OH = 800, S = 2;
const W = OW * S, H = OH * S;
const px = new Uint8Array(W * H * 3);
type C = readonly [number, number, number];
const rgb = (hex: number): C => [(hex >> 16) & 255, (hex >> 8) & 255, hex & 255];

// ---- palette ---------------------------------------------------------------
const SKY_T = rgb(0x7fd0f0), SKY_B = rgb(0xd9f4fc);
const SUN = rgb(0xffd23f), SUN_R = rgb(0xffb703);
const CLOUD = rgb(0xffffff);
const INK = rgb(0x40233a);          // deep plum outline
const POT = rgb(0xf0544f);          // coral-red teapot body
const POT_D = rgb(0xc93a3e), POT_L = rgb(0xff9a86);
const TEAL = rgb(0x0e7c7b), TEAL_D = rgb(0x095e5d), TEAL_L = rgb(0x3aa99e);
const CREAM = rgb(0xfff3d6), GOLD = rgb(0xffc53d);
const GLASS = rgb(0xbfeef5), GLASS_D = rgb(0x7fd1e0);
const PAVE = rgb(0xb8b3c9), PAVE_D = rgb(0x9791b0), CURB = rgb(0x8a84a3);
const LEAF = rgb(0x3d9d4e), LEAF_D = rgb(0x2b7a3a), LEAF_L = rgb(0x63bd6e);
const TRUNK = rgb(0x7a4a2b);
const PINK = rgb(0xff7bac), WHITE = rgb(0xffffff);

// ---- raster helpers (logical 600x800 coords) -------------------------------
function put(x: number, y: number, c: C): void {
  const ix = Math.round(x * S), iy = Math.round(y * S);
  if (ix < 0 || iy < 0 || ix >= W || iy >= H) return;
  const i = (iy * W + ix) * 3;
  px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
}
function box(x0: number, y0: number, x1: number, y1: number, c: C): void {
  for (let y = Math.floor(y0 * S); y < y1 * S; y++)
    for (let x = Math.floor(x0 * S); x < x1 * S; x++) {
      if (x < 0 || y < 0 || x >= W || y >= H) continue;
      const i = (y * W + x) * 3;
      px[i] = c[0]; px[i + 1] = c[1]; px[i + 2] = c[2];
    }
}
function rbox(x0: number, y0: number, x1: number, y1: number, r: number, c: C): void {
  box(x0 + r, y0, x1 - r, y1, c); box(x0, y0 + r, x1, y1 - r, c);
  for (const [cx, cy] of [[x0 + r, y0 + r], [x1 - r, y0 + r], [x0 + r, y1 - r], [x1 - r, y1 - r]] as const)
    disc(cx, cy, r, c);
}
function ellipse(cx: number, cy: number, rx: number, ry: number, c: C, rot = 0): void {
  const cos = Math.cos(rot), sin = Math.sin(rot), ext = Math.max(rx, ry) + 2;
  for (let y = cy - ext; y <= cy + ext; y += 1 / S)
    for (let x = cx - ext; x <= cx + ext; x += 1 / S) {
      const dx = x - cx, dy = y - cy;
      const u = (dx * cos + dy * sin) / rx, v = (-dx * sin + dy * cos) / ry;
      if (u * u + v * v <= 1) put(x, y, c);
    }
}
const disc = (cx: number, cy: number, r: number, c: C): void => ellipse(cx, cy, r, r, c);
function ring(cx: number, cy: number, rx: number, ry: number, wdt: number, c: C): void {
  const ext = Math.max(rx, ry) + wdt;
  for (let y = cy - ext; y <= cy + ext; y += 1 / S)
    for (let x = cx - ext; x <= cx + ext; x += 1 / S) {
      const u = (x - cx) / rx, v = (y - cy) / ry;
      if (Math.abs(Math.sqrt(u * u + v * v) - 1) * Math.min(rx, ry) <= wdt / 2) put(x, y, c);
    }
}
type Pt = readonly [number, number];
function polygon(pts: Pt[], c: C): void {
  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const [x, y] of pts) {
    minX = Math.min(minX, x); maxX = Math.max(maxX, x);
    minY = Math.min(minY, y); maxY = Math.max(maxY, y);
  }
  for (let y = minY; y <= maxY; y += 1 / S)
    for (let x = minX; x <= maxX; x += 1 / S) {
      let inside = false;
      for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
        const [xi, yi] = pts[i], [xj, yj] = pts[j];
        if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside;
      }
      if (inside) put(x, y, c);
    }
}
function stroke(x0: number, y0: number, x1: number, y1: number, wdt: number, c: C): void {
  const steps = Math.max(2, Math.ceil(Math.hypot(x1 - x0, y1 - y0) * S * 2));
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    disc(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, wdt / 2, c);
  }
}
function bezier(p0: Pt, p1: Pt, p2: Pt, p3: Pt, wdt: number, c: C): void {
  let prev: Pt = p0;
  for (let i = 1; i <= 120; i++) {
    const t = i / 120, u = 1 - t;
    const p: Pt = [
      u ** 3 * p0[0] + 3 * u * u * t * p1[0] + 3 * u * t * t * p2[0] + t ** 3 * p3[0],
      u ** 3 * p0[1] + 3 * u * u * t * p1[1] + 3 * u * t * t * p2[1] + t ** 3 * p3[1],
    ];
    stroke(prev[0], prev[1], p[0], p[1], wdt, c);
    prev = p;
  }
}

// ---- hand-drawn 5x7 block font ---------------------------------------------
const FONT: Record<string, string[]> = {
  T: ["11111", "00100", "00100", "00100", "00100", "00100", "00100"],
  E: ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
  A: ["01110", "10001", "10001", "11111", "10001", "10001", "10001"],
  I: ["11111", "00100", "00100", "00100", "00100", "00100", "11111"],
  M: ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
  O: ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
  P: ["11110", "10001", "10001", "11110", "10000", "10000", "10000"],
  N: ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
  F: ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
  R: ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
  S: ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
  H: ["10001", "10001", "10001", "11111", "10001", "10001", "10001"],
  "7": ["11111", "00001", "00010", "00100", "01000", "01000", "01000"],
  " ": ["00000", "00000", "00000", "00000", "00000", "00000", "00000"],
};
// text centred at (cx, cy); cell = pixel size of one font cell
function text(str: string, cx: number, cy: number, cell: number, c: C): void {
  const cw = 6 * cell, total = str.length * cw - cell;
  let x = cx - total / 2;
  const y0 = cy - 3.5 * cell;
  for (const ch of str) {
    const glyph = FONT[ch] ?? FONT[" "];
    for (let r = 0; r < 7; r++)
      for (let col = 0; col < 5; col++)
        if (glyph[r][col] === "1")
          box(x + col * cell, y0 + r * cell, x + (col + 1) * cell + 0.6, y0 + (r + 1) * cell + 0.6, c);
    x += cw;
  }
}

// ---- sky, sun, clouds, birds --------------------------------------------------
for (let y = 0; y < 672; y++) {
  const t = y / 672;
  box(0, y, OW, y + 1, [
    Math.round(SKY_T[0] + (SKY_B[0] - SKY_T[0]) * t),
    Math.round(SKY_T[1] + (SKY_B[1] - SKY_T[1]) * t),
    Math.round(SKY_T[2] + (SKY_B[2] - SKY_T[2]) * t),
  ]);
}
disc(70, 74, 40, SUN_R); disc(70, 74, 33, SUN); disc(58, 62, 9, CREAM);
for (const [cx, cy, s] of [[482, 66, 1], [138, 138, 0.65], [516, 158, 0.7]] as const) {
  ellipse(cx, cy, 52 * s, 20 * s, CLOUD);
  ellipse(cx - 30 * s, cy + 6 * s, 34 * s, 15 * s, CLOUD);
  ellipse(cx + 32 * s, cy + 6 * s, 36 * s, 16 * s, CLOUD);
  ellipse(cx + 2 * s, cy - 14 * s, 32 * s, 18 * s, CLOUD);
}
for (const [x, y] of [[196, 84], [404, 58]] as const) { // little birds
  bezier([x - 16, y], [x - 7, y - 9], [x - 2, y - 8], [x, y], 4, TEAL_D);
  bezier([x, y], [x + 2, y - 8], [x + 7, y - 9], [x + 16, y], 4, TEAL_D);
}

// ---- trees framing the shop (behind it) ---------------------------------------
function tree(cx: number): void {
  box(cx - 7, 560, cx + 7, 676, TRUNK);
  disc(cx, 512, 52, LEAF_D);
  disc(cx - 34, 540, 36, LEAF_D); disc(cx + 34, 540, 36, LEAF_D);
  disc(cx, 500, 46, LEAF);
  disc(cx - 30, 532, 30, LEAF); disc(cx + 30, 532, 30, LEAF);
  disc(cx - 16, 478, 20, LEAF_L); disc(cx + 22, 516, 15, LEAF_L);
  for (const [dx, dy] of [[-26, 512], [14, 486], [30, 540], [-8, 542]] as const)
    disc(cx + dx, dy, 6, PINK);
}
tree(86); tree(514); // canopies fully inside the frame, nothing cropped

// ---- pavement ------------------------------------------------------------------
box(0, 668, OW, OH, PAVE);
box(0, 668, OW, 682, CURB);
for (const x of [75, 190, 300, 410, 525]) stroke(x, 684, x - 14, 800, 4, PAVE_D);
stroke(0, 730, OW, 730, 4, PAVE_D);
ellipse(300, 690, 240, 19, rgb(0x9d97b5)); // building shadow
// welcome mat path to the door
polygon([[258, 682], [342, 682], [362, 762], [238, 762]], rgb(0xd96a5f));
polygon([[266, 690], [334, 690], [350, 754], [250, 754]], rgb(0xe88a72));

// ---- handle (behind body) -------------------------------------------------------
ring(480, 430, 64, 96, 36, INK);
ring(480, 430, 64, 96, 26, TEAL);
ring(480, 430, 64, 96, 11, TEAL_L);

// ---- spout (behind body edge) ---------------------------------------------------
polygon([[152, 330], [58, 260], [38, 292], [118, 422], [170, 440]], INK);
polygon([[154, 343], [68, 275], [53, 296], [124, 413], [168, 427]], POT);
polygon([[154, 343], [68, 275], [80, 268], [164, 330]], POT_L);
ellipse(57, 284, 17, 11, INK, -0.7);
ellipse(57, 284, 12, 7, POT_D, -0.7);
// steam curls rising from the spout
bezier([50, 256], [28, 226], [68, 206], [48, 172], 11, WHITE);
bezier([80, 260], [64, 230], [98, 214], [84, 184], 8, WHITE);

// ---- teapot body ------------------------------------------------------------------
ellipse(300, 452, 216, 208, INK);
ellipse(300, 452, 207, 199, POT);
ellipse(196, 430, 30, 74, POT_L);              // glossy highlight, left flank
box(96, 620, 504, 672, SKY_B);                 // flatten the base
box(0, 668, OW, 682, CURB);                    // restore curb line
ellipse(300, 690, 240, 19, rgb(0x9d97b5));
polygon([[258, 682], [342, 682], [362, 762], [238, 762]], rgb(0xd96a5f));
polygon([[266, 690], [334, 690], [350, 754], [250, 754]], rgb(0xe88a72));
// darker belly band following the curve
for (let x = 104; x <= 496; x += 4) {
  const dx = (x - 300) / 207;
  if (Math.abs(dx) < 1) {
    const yb = 452 + 199 * Math.sqrt(1 - dx * dx);
    box(x, Math.min(yb - 24, 618), x + 4, Math.min(yb, 620), POT_D);
  }
}
for (const [x, y] of [[140, 596], [462, 596], [196, 612], [406, 612]] as const)
  disc(x, y, 11, CREAM);
// plinth the pot stands on
rbox(164, 614, 436, 674, 10, INK);
rbox(172, 620, 428, 668, 8, TEAL);
for (let x = 196; x <= 404; x += 34) disc(x, 644, 7, GOLD);

// ---- lid + knob + steam -------------------------------------------------------------
ellipse(300, 264, 130, 43, INK);
ellipse(300, 259, 122, 37, TEAL);
ellipse(258, 247, 54, 14, TEAL_L);
box(282, 206, 318, 234, INK); box(287, 210, 313, 234, GOLD);
disc(300, 194, 28, INK); disc(300, 194, 22, GOLD); disc(292, 186, 7, CREAM);
bezier([248, 172], [228, 144], [264, 128], [246, 96], 10, WHITE);
bezier([352, 172], [372, 144], [336, 128], [354, 96], 10, WHITE);

// ---- sign banner: nothing crosses the letters ---------------------------------------
rbox(92, 290, 508, 398, 26, INK);
rbox(100, 298, 500, 390, 20, CREAM);
box(120, 298, 480, 308, GOLD);                 // thin gold rule above the text
box(120, 380, 480, 390, GOLD);                 // and below it
text("TEA TIME", 300, 333, 7.9, TEAL_D);        // 371px wide, inside the banner
text("FRESH TEA", 300, 372, 2.9, POT_D);
// string of bulbs under the sign
bezier([118, 404], [220, 428], [380, 428], [482, 404], 3, INK);
const bulbCols = [GOLD, PINK, TEAL_L, GOLD, PINK, TEAL_L, GOLD];
for (let i = 0; i < 7; i++) {
  const t = 0.07 + i * 0.143, u = 1 - t;
  const x = u ** 3 * 118 + 3 * u * u * t * 220 + 3 * u * t * t * 380 + t ** 3 * 482;
  const y = u ** 3 * 404 + 3 * u * u * t * 428 + 3 * u * t * t * 428 + t ** 3 * 404;
  disc(x, y + 9, 8, INK); disc(x, y + 9, 6, bulbCols[i]);
}

// ---- round windows with teaware inside ------------------------------------------------
function window_(cx: number, cy: number): void {
  disc(cx, cy, 58, INK); disc(cx, cy, 51, CREAM); disc(cx, cy, 44, GLASS);
  ellipse(cx, cy + 20, 44, 24, GLASS_D);
  ellipse(cx, cy + 14, 24, 18, TEAL_D);                       // little teapot
  polygon([[cx - 20, cy + 4], [cx - 38, cy - 10], [cx - 34, cy + 2], [cx - 18, cy + 16]], TEAL_D);
  ring(cx + 26, cy + 12, 10, 13, 6, TEAL_D);
  disc(cx, cy - 8, 7, GOLD);
  box(cx - 44, cy + 30, cx + 44, cy + 36, CREAM);             // sill
  stroke(cx - 27, cy - 31, cx - 9, cy - 9, 7, WHITE);         // glass shine
}
window_(170, 492);
window_(430, 492);

// ---- door, awning, number plaque ---------------------------------------------------------
// striped scalloped awning, clear of the windows
polygon([[232, 446], [368, 446], [380, 486], [220, 486]], INK);
for (let i = 0; i < 7; i++) {
  const x0 = 236 + i * 18.6;
  polygon([[x0, 450], [x0 + 18.6, 450], [x0 + 21, 482], [x0 - 2.4, 482]], i % 2 ? CREAM : POT);
}
for (let i = 0; i < 7; i++) disc(229 + i * 23.6, 486, 12, i % 2 ? CREAM : POT);
rbox(248, 484, 352, 668, 48, INK);
rbox(256, 492, 344, 668, 42, TEAL_D);
rbox(268, 506, 332, 598, 30, GLASS);
ellipse(300, 560, 32, 38, GLASS_D);
stroke(281, 522, 295, 545, 7, WHITE);
rbox(270, 550, 330, 578, 8, CREAM);            // OPEN sign on the glass
text("OPEN", 300, 564, 2.3, POT_D);
box(268, 606, 332, 614, GOLD);
disc(330, 628, 8, GOLD); disc(330, 628, 4, INK);
// number plaque beside the door — big, gold, unmissable
disc(400, 592, 35, INK); disc(400, 592, 29, GOLD);
text("7", 400, 592, 6.8, INK);

// ---- pavement dressing: planters + lamps ---------------------------------------------------
function planter(cx: number): void {
  polygon([[cx - 34, 708], [cx + 34, 708], [cx + 26, 750], [cx - 26, 750]], INK);
  polygon([[cx - 28, 712], [cx + 28, 712], [cx + 21, 746], [cx - 21, 746]], rgb(0xc25e3a));
  for (const [dx, dy, r] of [[-20, -8, 17], [0, -18, 20], [20, -8, 17], [-9, -26, 14], [11, -26, 14]] as const)
    disc(cx + dx, 708 + dy, r, LEAF);
  for (const [dx, dy] of [[-18, -16], [4, -30], [20, -14], [-2, -8]] as const) {
    disc(cx + dx, 708 + dy, 7, PINK); disc(cx + dx, 708 + dy, 3, GOLD);
  }
}
planter(112); planter(488);
function lamp(cx: number): void {
  box(cx - 4, 612, cx + 4, 712, INK);
  disc(cx, 596, 20, INK); disc(cx, 596, 15, GOLD); disc(cx - 5, 590, 5, CREAM);
  polygon([[cx - 16, 580], [cx + 16, 580], [cx, 562]], TEAL_D);
  rbox(cx - 13, 708, cx + 13, 720, 4, INK);
}
lamp(44); lamp(556);

// ---- downsample 2x -> 600x800 and encode PNG ------------------------------------------------
const raw = Buffer.alloc(OH * (OW * 3 + 1));
for (let y = 0; y < OH; y++) {
  const row = y * (OW * 3 + 1);
  raw[row] = 0;
  for (let x = 0; x < OW; x++)
    for (let ch = 0; ch < 3; ch++) {
      let sum = 0;
      for (let dy = 0; dy < S; dy++)
        for (let dx = 0; dx < S; dx++)
          sum += px[((y * S + dy) * W + x * S + dx) * 3 + ch];
      raw[row + 1 + x * 3 + ch] = Math.round(sum / (S * S));
    }
}
const CRC_TABLE = (() => {
  const t = new Int32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c;
  }
  return t;
})();
function crc32(buf: Buffer): number {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(OW, 0); ihdr.writeUInt32BE(OH, 4);
ihdr[8] = 8; ihdr[9] = 2; // 8-bit RGB
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk("IHDR", ihdr),
  chunk("IDAT", deflateSync(raw, { level: 9 })),
  chunk("IEND", Buffer.alloc(0)),
]);
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";
mkdirSync(outDir, { recursive: true });
const outPath = join(outDir, "entry.png");
writeFileSync(outPath, png);
console.log(`wrote ${outPath}: ${OW}x${OH}, ${png.length} bytes (limit 1048576)`);
if (png.length > 1024 * 1024) throw new Error("entry.png exceeds 1 MiB");
