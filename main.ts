// The Grand Fantastic Image: "The Lantern Leviathan".
// A colossal sky-jellyfish drifts over a sea of clouds at twilight, beneath a ringed giant and an aurora.
// Every pixel is computed here (no dependencies); the PNG is encoded with node:zlib.
// Writes /output/entry.png (set OUTPUT_DIR to write elsewhere).

import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { deflateSync } from "node:zlib";

const W = 1024;
const H = 1024;
type RGB = [number, number, number];

// ---------- small maths ----------
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const smooth = (e0: number, e1: number, x: number): number => {
  const t = clamp((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
};
const mixC = (a: RGB, b: RGB, t: number): RGB => [mix(a[0], b[0], t), mix(a[1], b[1], t), mix(a[2], b[2], t)];
const addC = (a: RGB, b: RGB, k: number): RGB => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];

function hash(x: number, y: number): number {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
function noise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi);
  const b = hash(xi + 1, yi);
  const c = hash(xi, yi + 1);
  const d = hash(xi + 1, yi + 1);
  return mix(mix(a, b, u), mix(c, d, u), v);
}
function fbm(x: number, y: number, oct = 5): number {
  let s = 0;
  let amp = 0.5;
  for (let i = 0; i < oct; i++) {
    s += amp * noise(x, y);
    x = x * 2.03 + 17.1;
    y = y * 2.03 + 9.7;
    amp *= 0.5;
  }
  return s;
}

// ---------- scene constants (coordinates: x,y in [0,1], y down) ----------
const HORIZON = 0.66;
const SUN: [number, number] = [0.74, HORIZON - 0.005];
const PLANET = { x: 0.2, y: 0.2, r: 0.15 };
const JELLY = { x: 0.52, y: 0.33, rx: 0.17, ry: 0.13 };

function sky(x: number, y: number): RGB {
  const t = clamp(y / HORIZON);
  let c = mixC([8, 6, 34], [58, 22, 92], smooth(0.0, 0.7, t));
  c = mixC(c, [236, 110, 92], smooth(0.62, 1.0, t));
  c = mixC(c, [255, 196, 120], smooth(0.9, 1.0, t) * 0.8);
  // stars in the dark upper sky
  const sx = Math.floor(x * 700);
  const sy = Math.floor(y * 700);
  const h = hash(sx, sy);
  if (h > 0.9965) {
    const k = (1 - t) * (h - 0.9965) / 0.0035;
    c = addC(c, [255, 240, 230], k * 0.9);
  }
  // aurora curtains
  const band = Math.sin(x * 9 + fbm(x * 3, 1.3) * 4) * 0.05 + 0.17;
  const d = Math.abs(y - band);
  const curtain = Math.exp(-d * d * 900) * smooth(0.25, 0.7, fbm(x * 18, y * 2, 3));
  const fall = Math.exp(-Math.max(0, y - band) * 14) * (y > band ? 1 : 0) * 0.35;
  c = addC(c, [60, 255, 190], (curtain * 0.55 + fall * smooth(0.3, 0.8, fbm(x * 25, 2.2, 3))) * (1 - t * 0.6));
  // sun glow
  const dx = x - SUN[0];
  const dy = (y - SUN[1]) * 1.6;
  const r = Math.sqrt(dx * dx + dy * dy);
  c = addC(c, [255, 170, 110], Math.exp(-r * 7) * 0.9);
  c = addC(c, [255, 240, 210], Math.exp(-r * 60) * 1.2);
  return c;
}

function planet(x: number, y: number, c: RGB): RGB {
  const dx = (x - PLANET.x) / PLANET.r;
  const dy = (y - PLANET.y) / PLANET.r;
  // ring: tilted ellipse in the planet's frame
  const rx = dx * 0.94 + dy * 0.34;
  const ry = (-dx * 0.34 + dy * 0.94) * 4.2;
  const rr = Math.sqrt(rx * rx + ry * ry);
  const ringBand = smooth(1.35, 1.42, rr) * (1 - smooth(2.15, 2.25, rr));
  const ringTex = 0.55 + 0.45 * Math.sin(rr * 46) * Math.sin(rr * 13 + 1);
  const gap = 1 - Math.exp(-((rr - 1.8) ** 2) * 900);
  const ringA = ringBand * gap * clamp(ringTex) * 0.85;
  const ringCol: RGB = [235, 200, 170];
  const d2 = dx * dx + dy * dy;
  const front = ry > 0; // lower half of the ring passes in front of the planet
  if (ringA > 0 && !front) c = mixC(c, ringCol, ringA * 0.8);
  if (d2 < 1) {
    const z = Math.sqrt(1 - d2);
    const lit = clamp(dx * 0.75 + z * 0.35 - dy * 0.1 + 0.15);
    const bands = fbm(dy * 3.2 + fbm(dx * 2, dy * 6, 3) * 0.6, 4.1, 4);
    let body = mixC([90, 60, 140], [230, 150, 120], bands);
    body = mixC(body, [255, 220, 170], smooth(0.55, 0.75, bands) * 0.5);
    let pc: RGB = [body[0] * lit, body[1] * lit, body[2] * lit];
    // shadow of the ring across the disc
    const sh = Math.abs(ry + 0.6) < 0.35 ? 0.55 : 1;
    pc = [pc[0] * sh, pc[1] * sh, pc[2] * sh];
    pc = addC(pc, [120, 90, 200], Math.pow(1 - z, 3) * 0.9); // atmosphere rim
    const edge = smooth(1, 0.985, Math.sqrt(d2));
    c = mixC(c, pc, edge);
  }
  if (ringA > 0 && front) c = mixC(c, ringCol, ringA);
  return c;
}

function islands(x: number, y: number, c: RGB): RGB {
  // distant floating islands just above the cloud sea, hazed by distance
  const isl = [
    [0.1, 0.585, 0.06],
    [0.31, 0.61, 0.035],
    [0.9, 0.57, 0.07],
  ];
  for (const [ix, iy, s] of isl) {
    const dx = (x - ix) / s;
    const dy = (y - iy) / s;
    const haze = clamp(0.5 + s * 4);
    // a crown of pointed trees along the island's top
    const top = -0.1 + fbm(dx * 2 + ix * 9, 1, 3) * 0.15;
    const tx = dx * 7 + ix * 31;
    const tree = (1 - Math.abs((tx - Math.floor(tx)) * 2 - 1)) * (0.25 + 0.35 * hash(Math.floor(tx), 5));
    const crown = top - tree * (Math.abs(dx) < 0.85 ? 1 : 0);
    // rock tapering to a hanging root-point
    const bottom = top + 0.12 + (1 - dx * dx) ** 1.5 * 1.25 * (0.85 + 0.25 * noise(dx * 8, ix * 3));
    if (Math.abs(dx) < 1 && dy > crown && dy < bottom) {
      const lit = clamp(0.35 + (dx - (dy - top) * 0.3) * 0.5); // the sun side is brighter
      let rock = mixC([52, 30, 78], [168, 96, 118], lit);
      rock = mixC(rock, [60, 40, 90], smooth(top, top + 0.5, dy) * 0.5);
      if (dy < top) rock = [38, 48, 70]; // trees in silhouette
      c = mixC(c, rock, haze);
      if (dy < top + 0.05 && dy > top - 0.02) c = mixC(c, [255, 196, 150], 0.4 * lit); // sunlit lip
    }
    // a waterfall pours off the lip and frays into mist
    const fx = (x - (ix + s * 0.35)) / s;
    const fall = dy > top + 0.05 ? Math.exp(-fx * fx * 600 / (1 + (dy - top) * 6)) : 0;
    if (fall > 0.01 && y < HORIZON + 0.02) c = mixC(c, [230, 225, 255], fall * 0.7 * (0.7 + 0.3 * noise(fx * 40, dy * 20)));
  }
  return c;
}

function clouds(x: number, y: number): RGB {
  const depth = clamp((y - HORIZON) / (1 - HORIZON) + 0.02, 0.02, 1);
  const z = 1 / depth;
  const u = (x - 0.5) * z * 1.1;
  const v = z * 0.9;
  // billowing puffs: ridged noise, lit from the setting sun (toward -v, +x)
  const n = fbm(u * 1.6, v * 2.2, 6);
  const puff = 1 - Math.abs(n * 2 - 1);
  const toward = fbm(u * 1.6 + 0.05 * z, v * 2.2 - 0.12, 4);
  const shade = clamp(0.5 + (n - toward) * 3.2);
  const sunLight = Math.exp(-Math.abs(x - SUN[0]) * 2.6) * (1 - depth * 0.5);
  let c = mixC([34, 18, 64], [150, 84, 140], clamp(puff * 1.1));
  c = mixC(c, [250, 170, 150], shade * 0.55 * (0.4 + sunLight));
  c = addC(c, [255, 210, 160], smooth(0.75, 1, puff) * shade * sunLight * 0.9); // sunlit crowns
  // the leviathan's glow pools on the clouds beneath it
  const gx = (x - JELLY.x - 0.04) / 0.16;
  const gy = (y - 0.78) / 0.07;
  c = addC(c, [90, 200, 230], Math.exp(-(gx * gx + gy * gy)) * puff * 0.55);
  // a road of sunlight on the cloud sea
  const road = Math.exp(-Math.abs(x - SUN[0]) * 18 / (0.3 + depth)) * (1 - depth) ** 2;
  c = addC(c, [255, 200, 140], road * shade * 0.8);
  // haze near the horizon
  c = mixC(c, [236, 130, 118], Math.pow(1 - depth, 7) * 0.95);
  return c;
}

// a bank of great cloud domes rising out of the sea, rim-lit by the sun; `haze` fades the far banks
function cloudBank(x: number, y: number, c: RGB, base: number, height: number, freq: number, haze: number): RGB {
  // many wide, overlapping billows, each a flattened dome, with a cauliflower edge
  const seed = Math.floor(base * 100);
  let top = base + height * 0.3;
  for (let k = 0; k < 15; k++) {
    const cx = (k + hash(k, seed)) / 13 - 0.08;
    const r = height * (0.9 + 1.1 * hash(k + 9, seed)) * 1.6;
    const d = (x - cx) / r;
    if (Math.abs(d) < 1) top = Math.min(top, base + height * 0.3 - r * 0.45 * Math.sqrt(1 - d * d));
  }
  top -= (fbm(x * freq * 7, base * 10, 4) - 0.5) * height * 0.35;
  if (y < top) return c;
  const into = (y - top) / (height * 1.6);
  const n = fbm(x * freq * 5, y * freq * 5, 5);
  const sun = clamp(0.35 + (x - 0.35) * 0.9);
  let cc = mixC([200, 120, 150], [60, 34, 86], smooth(0, 1, into + (0.5 - n) * 0.6));
  cc = addC(cc, [255, 205, 160], Math.exp(-into * 9) * sun * 0.9); // rim light
  cc = addC(cc, [90, 200, 230], Math.exp(-((x - JELLY.x) ** 2) * 40) * Math.exp(-into * 4) * 0.35);
  cc = mixC(cc, [236, 130, 118], haze * 0.6);
  return mixC(c, cc, smooth(0, 0.004, y - top));
}

// ---------- the leviathan ----------
function bell(x: number, y: number, J: typeof JELLY): { a: number; col: RGB; glow: number } {
  const dx = (x - J.x) / J.rx;
  const dy = (y - J.y) / J.ry;
  // dome: upper half ellipse, scalloped lower edge
  const scallop = 0.18 + 0.06 * Math.cos(Math.atan2(dy, dx) * 14);
  const r = Math.sqrt(dx * dx + dy * dy);
  const glowR = Math.exp(-Math.max(0, r - 0.9) * 6);
  if (r > 1 || dy > scallop) return { a: 0, col: [0, 0, 0], glow: glowR };
  const rim = smooth(0.7, 1.0, r);
  const ribs = 0.5 + 0.5 * Math.cos(Math.atan2(dy + 0.4, dx) * 22);
  const veins = smooth(0.55, 0.8, fbm(dx * 6, dy * 6, 4));
  let col: RGB = mixC([120, 60, 200], [80, 230, 255], clamp(0.5 - dy * 0.6));
  col = mixC(col, [255, 140, 220], ribs * 0.25 + veins * 0.25);
  col = addC(col, [255, 255, 255], rim * 0.45);
  // the lantern: a tiny island with one glowing tree, carried inside the bell
  const cx = dx;
  const cy = dy + 0.3;
  const core = Math.exp(-(cx * cx + cy * cy) * 6) * 0.55;
  col = addC(col, [255, 200, 130], core);
  const mq = dx * dx * 2.2 + (dy - 0.06) * (dy - 0.06) * 30;
  if (dy > -0.02 && mq < 0.09) {
    // a mossy mound, lit from the tree above, glowing roots beneath
    const moss = mixC([70, 150, 120], [40, 60, 80], clamp((dy + 0.02) * 9));
    col = mixC(col, addC(moss, [255, 200, 120], (1 - mq / 0.09) * 0.25), 0.85);
  }
  const trunk = Math.abs(dx + Math.sin(dy * 9) * 0.02) < 0.018 - dy * 0.02 && dy > -0.35 && dy < 0.0;
  if (trunk) col = mixC(col, [70, 40, 50], 0.9);
  const canopy = fbm(dx * 7 + 3, dy * 7, 4);
  const cd = Math.sqrt(dx * dx * 1.3 + (dy + 0.42) * (dy + 0.42) * 2.2);
  if (cd < 0.22 + (canopy - 0.5) * 0.18) {
    const leaf = mixC([255, 170, 90], [255, 240, 170], smooth(0.4, 0.7, canopy));
    col = mixC(col, leaf, 0.9);
  }
  // glowing seeds drifting inside the bell
  const sx = Math.floor(dx * 9 + 9);
  const sy = Math.floor(dy * 9 + 9);
  const h = hash(sx + 41, sy + 77);
  if (h > 0.78) {
    const ox = dx * 9 + 9 - sx - 0.5;
    const oy = dy * 9 + 9 - sy - 0.5;
    col = addC(col, [255, 240, 170], Math.exp(-(ox * ox + oy * oy) * 40) * 1.2);
  }
  const a = clamp(0.55 + rim * 0.4 + core * 0.3) * smooth(scallop, scallop - 0.05, dy);
  return { a, col, glow: glowR };
}

function tentacles(x: number, y: number, J: typeof JELLY, n: number, len: number): { a: number; col: RGB } {
  const top = J.y + J.ry * 0.15;
  if (y < top || y > top + len) return { a: 0, col: [0, 0, 0] };
  const t = (y - top) / len; // 0 at the bell, 1 at the tip
  let a = 0;
  for (let i = 0; i < n; i++) {
    const base = J.x + (i / (n - 1) - 0.5) * J.rx * 1.6;
    const sway = Math.sin(t * 7 + i * 1.7) * 0.025 * t + Math.sin(t * 3 + i) * 0.04 * t * t;
    const drift = t * t * 0.12; // the wind trails them to the right
    const w = (0.0045 + 0.004 * (i % 3 === 0 ? 1 : 0)) * J.rx / 0.17 * (1 - t * 0.7);
    const d = Math.abs(x - (base + sway + drift));
    a = Math.max(a, smooth(w, w * 0.2, d) * (1 - t) ** 1.3);
  }
  // four ruffled oral arms, wide and frilled, hanging from the centre
  for (let k = 0; k < 4; k++) {
    const ax = J.x + (k - 1.5) * J.rx * 0.22 + Math.sin(t * 5 + k * 2) * 0.02 * t + t * t * 0.06;
    const half = J.rx * (0.09 - t * 0.06) * (1 + 0.35 * Math.sin(t * 40 + k * 3));
    const d = Math.abs(x - ax);
    if (t < 0.55) a = Math.max(a, smooth(half, half * 0.6, d) * 0.75 * (1 - t / 0.55));
  }
  const col = mixC([140, 255, 240], [255, 120, 220], t);
  return { a: clamp(a), col };
}

function leviathan(x: number, y: number, c: RGB, J: typeof JELLY, haze: number): RGB {
  const tn = tentacles(x, y, J, 13, 0.5 * J.rx / 0.17);
  c = addC(c, tn.col, tn.a * 0.9 * (1 - haze));
  const b = bell(x, y, J);
  c = addC(c, [150, 120, 255], b.glow * 0.25 * (1 - haze)); // soft halo
  if (b.a > 0) c = mixC(c, mixC(b.col, c, haze), b.a);
  return c;
}

function pixel(x: number, y: number): RGB {
  let c = y < HORIZON + 0.004 ? sky(x, y) : clouds(x, y);
  if (y < HORIZON + 0.004) {
    c = planet(x, y, c);
    c = islands(x, y, c);
  }
  c = cloudBank(x, y, c, 0.79, 0.05, 2.5, 0.55);
  c = cloudBank(x, y, c, 0.9, 0.07, 1.6, 0.0);
  // a smaller, distant leviathan gives the scale
  c = leviathan(x, y, c, { x: 0.86, y: 0.43, rx: 0.045, ry: 0.034 }, 0.45);
  c = leviathan(x, y, c, JELLY, 0);
  // vignette
  const vx = x - 0.5;
  const vy = y - 0.5;
  const vig = 1 - (vx * vx + vy * vy) * 0.6;
  return [c[0] * vig, c[1] * vig, c[2] * vig];
}

// ---------- render with 2x2 supersampling, tone-map ----------
function render(): Uint8Array {
  const rgb = new Uint8Array(W * H * 3);
  const tone = (v: number): number => Math.round(255 * (1 - Math.exp(-v / 255 * 1.1)) / (1 - Math.exp(-1.1)));
  // pass 1: one sample per pixel centre
  const buf = new Float32Array(W * H * 3);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const p = pixel((i + 0.5) / W, (j + 0.5) / H);
      buf.set(p, (j * W + i) * 3);
    }
  }
  // pass 2: supersample only where the picture has an edge (anti-aliasing at a fraction of the cost)
  const edge = (o: number, q: number): number =>
    Math.abs(buf[o] - buf[q]) + Math.abs(buf[o + 1] - buf[q + 1]) + Math.abs(buf[o + 2] - buf[q + 2]);
  for (let j = 0; j < H; j++) {
    for (let i = 0; i < W; i++) {
      const o = (j * W + i) * 3;
      let r = buf[o];
      let g = buf[o + 1];
      let b = buf[o + 2];
      const right = i + 1 < W ? edge(o, o + 3) : 0;
      const down = j + 1 < H ? edge(o, o + W * 3) : 0;
      if (Math.max(right, down) > 36) {
        for (let s = 0; s < 4; s++) {
          const p = pixel((i + 0.25 + (s & 1) * 0.5) / W, (j + 0.25 + (s >> 1) * 0.5) / H);
          r += p[0];
          g += p[1];
          b += p[2];
        }
        r /= 5;
        g /= 5;
        b /= 5;
      }
      rgb[o] = clamp(tone(r), 0, 255);
      rgb[o + 1] = clamp(tone(g), 0, 255);
      rgb[o + 2] = clamp(tone(b), 0, 255);
    }
  }
  return rgb;
}

// ---------- PNG encoding ----------
const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf: Uint8Array): number {
  let c = -1;
  for (const b of buf) c = CRC[(c ^ b) & 255] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const dv = new DataView(out.buffer);
  dv.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i);
  out.set(data, 8);
  dv.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}
function png(rgb: Uint8Array): Uint8Array {
  const stride = W * 3;
  const raw = new Uint8Array((stride + 1) * H);
  for (let j = 0; j < H; j++) {
    raw[j * (stride + 1)] = 2; // "Up" filter
    for (let i = 0; i < stride; i++) {
      const cur = rgb[j * stride + i];
      const up = j > 0 ? rgb[(j - 1) * stride + i] : 0;
      raw[j * (stride + 1) + 1 + i] = (cur - up) & 255;
    }
  }
  const ihdr = new Uint8Array(13);
  const dv = new DataView(ihdr.buffer);
  dv.setUint32(0, W);
  dv.setUint32(4, H);
  ihdr.set([8, 2, 0, 0, 0], 8);
  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", deflateSync(raw, { level: 9 })),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) {
    out.set(p, o);
    o += p.length;
  }
  return out;
}

const outDir = process.env.OUTPUT_DIR || "/output";
mkdirSync(outDir, { recursive: true });
const file = png(render());
writeFileSync(join(outDir, "entry.png"), file);
console.log(`wrote ${file.length} bytes to ${join(outDir, "entry.png")}`);
