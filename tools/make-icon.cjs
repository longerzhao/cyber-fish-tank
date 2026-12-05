'use strict';

// 生成应用图标 build/icon.png（1024x1024，RGBA）。
// 图案与托盘图标同源：一条霓虹线框鱼，纯代码绘制，不依赖任何图片素材。
// 用法：node tools/make-icon.cjs

const fs = require('node:fs');
const path = require('node:path');
const { encodePng } = require('../shell/png.cjs');

const SIZE = 1024;

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}
function smoothstep(a, b, x) {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
}
function sdRoundBox(px, py, cx, cy, hw, hh, r) {
  const qx = Math.abs(px - cx) - hw + r;
  const qy = Math.abs(py - cy) - hh + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

// Catmull-Rom 平滑，把手写的控制点变成圆润轮廓
function smooth(points, samplesPerSeg = 12, closed = true) {
  const out = [];
  const n = points.length;
  const at = (i) => {
    if (closed) return points[((i % n) + n) % n];
    return points[clamp(i, 0, n - 1)];
  };
  for (let i = 0; i < n; i++) {
    const p0 = at(i - 1);
    const p1 = at(i);
    const p2 = at(i + 1);
    const p3 = at(i + 2);
    for (let s = 0; s < samplesPerSeg; s++) {
      const t = s / samplesPerSeg;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push([
        0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3),
        0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3),
      ]);
    }
  }
  return out;
}

const CYAN = [0.13, 0.91, 1.0];
const MAGENTA = [1.0, 0.27, 0.78];
const WHITE = [0.85, 0.98, 1.0];

// 整体缩放平移，让鱼尾完整落在圆角方形内
const FX = 0.88, FY = 0.88, OX = 512, OY = 510, DX = 26;
function T(x, y) {
  return [(x - OX) * FX + OX + DX, (y - OY) * FY + OY];
}

// 每条笔画记录自己的颜色、芯宽、光晕半径
const strokes = [];

function addSegment(ax, ay, bx, by, color, core, glow) {
  const a = T(ax, ay), b = T(bx, by);
  strokes.push({ ax: a[0], ay: a[1], bx: b[0], by: b[1], color, core, glow });
}
function addPolyline(points, color, core, glow, closed) {
  const pts = smooth(points, 12, closed);
  const segs = closed ? pts.length : pts.length - 1;
  for (let i = 0; i < segs; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    addSegment(a[0], a[1], b[0], b[1], color, core, glow);
  }
}
function addDisc(cx, cy, r, color, core, glow) {
  const c = T(cx, cy);
  strokes.push({ disc: true, cx: c[0], cy: c[1], r: r * FX, color, core, glow });
}
function addRing(cx, cy, r, color, core, glow) {
  const c = T(cx, cy);
  strokes.push({ ring: true, cx: c[0], cy: c[1], r: r * FX, color, core, glow });
}

function buildStrokes() {
  // 鱼身轮廓
  addPolyline([
    [796, 520], [712, 400], [566, 368], [404, 388], [288, 460], [252, 520],
    [288, 580], [404, 652], [566, 672], [712, 640],
  ], CYAN, 12, 30, true);
  // 叉形尾鳍：三条直线
  addSegment(252, 520, 96, 404, MAGENTA, 11, 26);
  addSegment(96, 404, 188, 520, MAGENTA, 11, 26);
  addSegment(188, 520, 96, 636, MAGENTA, 11, 26);
  addSegment(96, 636, 252, 520, MAGENTA, 11, 26);
  // 背鳍与腹鳍
  addPolyline([[430, 386], [492, 268], [572, 376]], MAGENTA, 10, 22, false);
  addPolyline([[436, 652], [498, 730], [562, 646]], MAGENTA, 9, 20, false);
  // 眼睛与气泡
  addDisc(700, 486, 19, WHITE, 4, 22);
  addRing(842, 366, 30, CYAN, 6, 20);
  addRing(878, 278, 18, CYAN, 5, 16);
}

function main() {
  buildStrokes();

  const acc = new Float32Array(SIZE * SIZE * 3);

  for (const s of strokes) {
    const reach = s.glow * 2.6 + s.core + 4;
    let x0, x1, y0, y1;
    if (s.disc || s.ring) {
      x0 = Math.floor(s.cx - reach); x1 = Math.ceil(s.cx + reach);
      y0 = Math.floor(s.cy - reach); y1 = Math.ceil(s.cy + reach);
    } else {
      x0 = Math.floor(Math.min(s.ax, s.bx) - reach); x1 = Math.ceil(Math.max(s.ax, s.bx) + reach);
      y0 = Math.floor(Math.min(s.ay, s.by) - reach); y1 = Math.ceil(Math.max(s.ay, s.by) + reach);
    }
    x0 = Math.max(x0, 0); y0 = Math.max(y0, 0);
    x1 = Math.min(x1, SIZE - 1); y1 = Math.min(y1, SIZE - 1);
    const dx = s.bx - s.ax, dy = s.by - s.ay;
    const len2 = dx * dx + dy * dy || 1;
    for (let y = y0; y <= y1; y++) {
      for (let x = x0; x <= x1; x++) {
        let d;
        if (s.disc) {
          d = Math.hypot(x - s.cx, y - s.cy) - s.r;
        } else if (s.ring) {
          d = Math.abs(Math.hypot(x - s.cx, y - s.cy) - s.r);
        } else {
          let t = ((x - s.ax) * dx + (y - s.ay) * dy) / len2;
          t = clamp(t, 0, 1);
          d = Math.hypot(x - (s.ax + dx * t), y - (s.ay + dy * t));
        }
        const coreMask = 1 - smoothstep(s.core * 0.45, s.core, d);
        const glowMask = Math.exp(-(d / s.glow) * (d / s.glow));
        const total = coreMask * 0.9 + glowMask * 0.3;
        if (total <= 0.002) continue;
        const whiten = coreMask * 0.35;
        const o = (y * SIZE + x) * 3;
        for (let k = 0; k < 3; k++) {
          const base = s.color[k] * (1 - whiten) + whiten;
          acc[o + k] += base * total;
        }
      }
    }
  }

  const rgba = Buffer.alloc(SIZE * SIZE * 4);
  const half = 384;
  const center = SIZE / 2;
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const i = y * SIZE + x;
      const o = i * 4;
      const sd = sdRoundBox(x + 0.5, y + 0.5, center, center, half, half, 168);
      const mask = 1 - smoothstep(-1.5, 1.5, sd);
      if (mask <= 0) continue;

      const t = y / SIZE;
      let r = 0.05 + 0.03 * t;
      let g = 0.075 + 0.04 * t;
      let b = 0.135 + 0.07 * t;
      const halo = Math.exp(-Math.hypot(x - 500, y - 520) / 340) * 0.09;
      r += 0.05 * halo; g += 0.28 * halo; b += 0.38 * halo;

      const edge = smoothstep(-7, -1.5, sd) * (1 - smoothstep(-1.5, 1.5, sd));
      r += 0.08 * edge; g += 0.38 * edge; b += 0.48 * edge;

      const a = i * 3;
      r += acc[a];
      g += acc[a + 1];
      b += acc[a + 2];

      rgba[o] = Math.round(clamp(Math.sqrt(clamp(r, 0, 1)), 0, 1) * 255);
      rgba[o + 1] = Math.round(clamp(Math.sqrt(clamp(g, 0, 1)), 0, 1) * 255);
      rgba[o + 2] = Math.round(clamp(Math.sqrt(clamp(b, 0, 1)), 0, 1) * 255);
      rgba[o + 3] = Math.round(mask * 255);
    }
  }

  const out = path.join(__dirname, '..', 'build', 'icon.png');
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, encodePng(SIZE, SIZE, rgba));
  console.log('written ' + out);
}

main();
