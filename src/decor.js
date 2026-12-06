// 缸景：边框、泥床、水草、礁石、珊瑚、海星
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});
  const { TAU, clamp, roundRectInto } = CT.Util;

  const SOIL_N = 72;        // 泥面起伏的采样点数
  const SURF_N = 64;        // 水面线的采样点数

  // 复用的临时缓冲，避免每帧分配
  const plantPts = new Float32Array(40);
  const plantW = new Float32Array(40);
  const plantA = new Float32Array(40);
  const surfPts = new Float32Array(SURF_N * 2);
  const rockPts = new Float32Array(16);
  const framePts = new Float32Array(56);
  const bracketPts = new Float32Array(18);
  const soilPts = new Float32Array(SOIL_N * 2);
  const beamPts = new Float32Array(24);
  const beamW = new Float32Array(12);
  const beamA = new Float32Array(12);
  const grainCol = [0, 0, 0];

  // 水草、礁石、卵石、泥面起伏
  function createScenery(sim, rnd) {
  const nPlants = 12;
  for (let i = 0; i < nPlants; i++) {
    const u = (i + 0.5) / nPlants + (rnd() - 0.5) * 0.06;
    const edge = Math.abs(u - 0.5) * 2;
    sim.plants.push({
      u: u, h: 0.16 + rnd() * 0.28 + edge * 0.22, segs: 10 + Math.floor(rnd() * 7),
      sway: 0.05 + rnd() * 0.08, speed: 0.5 + rnd() * 0.7, phase: rnd() * TAU,
      ci: rnd() < 0.5 ? 0 : 1, width: 1.6 + rnd() * 1.2, leaf: 0.6 + rnd() * 0.7,
    });
  }

  [[0.22, 0.045], [0.63, 0.06], [0.79, 0.034]].forEach(function (def) {
    const pts = [];
    for (let k = 0; k <= 6; k++) {
      const ang = Math.PI - (k / 6) * Math.PI;
      pts.push(Math.cos(ang) * (0.85 + rnd() * 0.3), Math.sin(ang) * (0.65 + rnd() * 0.5));
    }
    sim.rocks.push({ u: def[0], size: def[1], pts: new Float32Array(pts) });
  });

  for (let i = 0; i < 30; i++) sim.pebbles.push({ u: rnd(), d: rnd(), r: 0.8 + rnd() * 1.4 });

  // 水草泥：泥面的起伏（固定下来，每帧不变）
  sim.soilTop = new Float32Array(SOIL_N);
  for (let i = 0; i < SOIL_N; i++) sim.soilTop[i] = (rnd() - 0.5) * 2;

  }

  // 珊瑚与海星
  function createReefs(sim, rnd) {
  for (let i = 0; i < 4; i++) {
    const branches = [];
    const nb = 2 + Math.floor(rnd() * 2);
    for (let k = 0; k < nb; k++) {
      branches.push({
        t: 0.35 + rnd() * 0.5,
        len: 0.5 + rnd() * 0.7,
        angle: (rnd() < 0.5 ? -1 : 1) * (0.7 + rnd() * 0.6),
      });
    }
    sim.corals.push({
      u: 0.05 + rnd() * 0.9, h: 0.09 + rnd() * 0.11, width: 1.4 + rnd() * 0.9,
      sway: 0.06 + rnd() * 0.06, speed: 0.4 + rnd() * 0.5, phase: rnd() * TAU, branches,
    });
  }
  for (let i = 0; i < 4; i++) {
    sim.stars.push({ u: 0.08 + rnd() * 0.84, r: 7 + rnd() * 6, phase: rnd() * TAU });
  }
  }

  // 泥面采样点：随窗口尺寸重算，update 与 build 共用
  function buildSoil(sim) {
    const r = sim.rect, sc = sim.scale;
    for (let i = 0; i < SOIL_N; i++) {
      const u = i / (SOIL_N - 1);
      sim.soilPts[i * 2] = r.x + u * r.w;
      sim.soilPts[i * 2 + 1] = sim.ground + sim.soilTop[i] * 2.4 * sc;
    }
  }
  function soilY(sim, x) {
    const pts = sim.soilPts, r = sim.rect;
    const fi = clamp((x - r.x) / r.w, 0, 1) * (SOIL_N - 1);
    const i = Math.min(SOIL_N - 2, fi | 0);
    const k = fi - i;
    return pts[i * 2 + 1] + (pts[i * 2 + 3] - pts[i * 2 + 1]) * k;
  };

  function plantH(sim, p) {
    return p.h * (sim.ground - sim.top);
  };
  function plantPoint(sim, p, tt, t) {
    const r = sim.rect, sc = sim.scale;
    const H = plantH(sim, p);
    const bx = r.x + p.u * r.w;
    const sway = p.sway * H * tt * tt * Math.sin(t * p.speed + p.phase + tt * 2.4)
      + 3 * sc * tt * Math.sin(t * 0.8 + p.phase * 1.7);
    return { x: bx + sway, y: soilY(sim, bx) + 2 * sc - tt * H };
  };

  // 缸体、泥床、礁石、水草、珊瑚、海星、水面
  function drawBack(rb, sim, th, bright, sc, t) {
    const R = sim.rect;
    const left = R.x, right = R.x + R.w, top = sim.top, ground = sim.ground;
    const waterH = ground - top;
    const soilBot = R.y + R.h - 4 * sc;
    const soilAt = function (x) { return soilY(sim, x); };
    // 圆角边框与四角角标
    const fn = roundRectInto(framePts, R.x, R.y, R.w, R.h, sim.radius, 6);
    rb.strip(framePts, fn, 1.0 * sc, th.frame, 0.6 * bright, true, null);
    for (let k = 0; k < 4; k++) {
      const sx = k < 2 ? 1 : -1;
      const sy = k === 0 || k === 3 ? -1 : 1;
      const cx = sx > 0 ? R.x + R.w - sim.radius : R.x + sim.radius;
      const cy = sy > 0 ? R.y + R.h - sim.radius : R.y + sim.radius;
      const a0 = -Math.PI / 2 + k * (Math.PI / 2);
      const a1 = a0 + Math.PI / 2;
      const ext = 20 * sc;
      for (let i = 0; i <= 6; i++) {
        const a = a0 + (i / 6) * (Math.PI / 2);
        bracketPts[(i + 1) * 2] = cx + Math.cos(a) * sim.radius;
        bracketPts[(i + 1) * 2 + 1] = cy + Math.sin(a) * sim.radius;
      }
      bracketPts[0] = bracketPts[2] + Math.sin(a0) * ext;
      bracketPts[1] = bracketPts[3] - Math.cos(a0) * ext;
      bracketPts[16] = bracketPts[14] - Math.sin(a1) * ext;
      bracketPts[17] = bracketPts[15] + Math.cos(a1) * ext;
      rb.strip(bracketPts, 9, 1.7 * sc, th.frame, bright, false, null);
    }

    // 底边刻度
    const step = 26 * sc;
    let ti = 0;
    for (let x = left + sim.radius + 16 * sc; x <= right - sim.radius - 16 * sc; x += step, ti++) {
      const len = (ti % 5 === 0 ? 7 : 3.5) * sc;
      rb.line(x, R.y + R.h - 4 * sc, x, R.y + R.h - 4 * sc - len, 0.7 * sc, th.frame, 0.4 * bright);
    }

    // 泥床本体：每段两片三角形铺满整条泥层
    for (let i = 0; i < SOIL_N - 1; i++) {
      const ax = sim.soilPts[i * 2], ay = sim.soilPts[i * 2 + 1];
      const bx = sim.soilPts[i * 2 + 2], by = sim.soilPts[i * 2 + 3];
      rb.tri(ax, ay, ax, soilBot, bx, soilBot, th.soil, 0.13 * bright, 0.4);
      rb.tri(ax, ay, bx, soilBot, bx, by, th.soil, 0.13 * bright, 0.4);
    }

    // 礁石：下半截埋在泥里
    for (const r of sim.rocks) {
      const cx = left + r.u * R.w, sw = r.size * R.w, sh = r.size * R.w * 0.62;
      const rockBase = soilAt(cx) + 3 * sc;
      const n = r.pts.length / 2;
      for (let i = 0; i < n; i++) {
        rockPts[i * 2] = cx + r.pts[i * 2] * sw;
        rockPts[i * 2 + 1] = rockBase - r.pts[i * 2 + 1] * sh;
      }
      for (let i = 0; i < n - 1; i++) {
        rb.tri(cx, rockBase, rockPts[i * 2], rockPts[i * 2 + 1], rockPts[i * 2 + 2], rockPts[i * 2 + 3], th.water, 0.05 * bright);
      }
      rb.strip(rockPts, n, 1.0 * sc, th.frame, 0.45 * bright, true, null);
    }

    // 水草：根部埋进泥里
    for (const p of sim.plants) {
      const H = p.h * waterH;
      const col = th.plant[p.ci];
      const n = p.segs + 1;
      for (let i = 0; i < n; i++) {
        const tt = i / p.segs;
        const pt = sim.plantPoint(p, tt, t);
        plantPts[i * 2] = pt.x;
        plantPts[i * 2 + 1] = pt.y;
        plantW[i] = p.width * sc * (1 - 0.7 * tt);
        plantA[i] = 0.35 + 0.65 * tt;
      }
      rb.strip(plantPts, n, plantW, col, 0.95 * bright, false, plantA);
      for (let i = 2; i < n - 1; i++) {
        const side = i & 1 ? 1 : -1;
        const ll = p.leaf * 20 * sc * (1 - 0.45 * (i / p.segs));
        const ang = -Math.PI / 2 + side * (0.75 + 0.25 * Math.sin(t * 1.1 + p.phase + i));
        const x = plantPts[i * 2], y = plantPts[i * 2 + 1];
        rb.line(x, y, x + Math.cos(ang) * ll, y + Math.sin(ang) * ll, 0.9 * sc, col, 0.6 * bright * plantA[i]);
      }
    }

    // 珊瑚：根部埋进泥里
    for (const c of sim.corals) {
      const H = c.h * waterH;
      const bx = left + c.u * R.w;
      const coralBase = soilAt(bx) + 2 * sc;
      const point = function (tt) {
        return [bx + c.sway * H * tt * tt * Math.sin(t * c.speed + c.phase + tt * 1.6), coralBase - tt * H];
      };
      let prev = point(0);
      for (let i = 1; i <= 8; i++) {
        const cur = point(i / 8);
        rb.line(prev[0], prev[1], cur[0], cur[1], c.width * sc * (1 - 0.45 * (i / 8)), th.coral, (0.42 + 0.28 * (i / 8)) * bright);
        prev = cur;
      }
      for (const b of c.branches) {
        const p0 = point(b.t);
        const ang = b.angle + Math.sin(t * 0.7 + c.phase) * 0.12;
        const len = b.len * H * 0.5;
        const mid = [p0[0] + Math.cos(ang) * len * 0.55, p0[1] + Math.sin(ang) * len * 0.55];
        const tip = [mid[0] + Math.cos(ang + 0.35) * len * 0.55, mid[1] + Math.sin(ang + 0.35) * len * 0.55];
        rb.line(p0[0], p0[1], mid[0], mid[1], c.width * sc * 0.7, th.coral, 0.55 * bright);
        rb.line(mid[0], mid[1], tip[0], tip[1], c.width * sc * 0.5, th.coral, 0.45 * bright);
      }
    }

    // 海星
    for (const st of sim.stars) {
      const cx = left + st.u * R.w, cy = soilAt(cx) + st.r * sc * 0.1;
      for (let i = 0; i < 10; i++) {
        const a0 = (i / 10) * TAU - Math.PI / 2;
        const a1 = ((i + 1) / 10) * TAU - Math.PI / 2;
        const r0 = (i % 2 === 0 ? st.r : st.r * 0.45) * sc;
        const r1 = ((i + 1) % 2 === 0 ? st.r : st.r * 0.45) * sc;
        rb.line(cx + Math.cos(a0) * r0, cy + Math.sin(a0) * r0, cx + Math.cos(a1) * r1, cy + Math.sin(a1) * r1,
          1.1 * sc, th.coral, 0.75 * bright);
      }
    }

    // 水面
    for (let i = 0; i < SURF_N; i++) {
      const x = left + (i / (SURF_N - 1)) * R.w;
      const y = top + Math.sin((x / sc) * 0.018 + t * 1.2) * 2.6 * sc
        + Math.sin((x / sc) * 0.041 - t * 0.8 + 1.3) * 1.3 * sc;
      surfPts[i * 2] = x;
      surfPts[i * 2 + 1] = y;
    }
    rb.strip(surfPts, SURF_N, 1.0 * sc, th.water, 0.75 * bright, false, null);
    for (let i = 0; i < SURF_N; i++) surfPts[i * 2 + 1] += 5 * sc;
    rb.strip(surfPts, SURF_N, 0.6 * sc, th.water, 0.3 * bright, false, null);

    // 夜里的月光：水面下斜斜的一道光束，随着波纹轻轻晃动
    if (sim.night > 0.05) {
      const moon = [0.72, 0.84, 1.0];
      const mx = left + R.w * 0.72;
      const N = 12;
      for (let i = 0; i < N; i++) {
        const k = i / (N - 1);
        const y = top + 2 * sc + k * waterH * 0.52;
        const wob = 0.75 + 0.25 * Math.sin(t * 1.1 + i * 0.8);
        beamPts[i * 2] = mx + Math.sin(t * 0.6 + k * 2.4) * 7 * sc;
        beamPts[i * 2 + 1] = y;
        beamA[i] = (1 - k) * (1 - k) * wob * sim.night;
        beamW[i] = (30 - 20 * k) * sc;
      }
      rb.strip(beamPts, N, beamW, moon, 0.55 * bright, false, beamA);
      // 水面上被月光点亮的几道波纹
      for (let i = 0; i < 4; i++) {
        const yy = top + Math.sin((mx / sc) * 0.018 + t * 1.2) * 2.6 * sc + (i - 1) * 2.2 * sc;
        const ww = (16 + 10 * Math.sin(t * 0.9 + i)) * sc;
        rb.line(mx - ww, yy, mx + ww, yy, 0.8 * sc, moon, sim.night * 0.28 * bright);
      }
    }
  }

  // 泥面线、泥粒、小石子：最后画，盖住植物根部
  function drawFront(rb, sim, th, bright, sc, t) {
    const R = sim.rect;
    const left = R.x, right = R.x + R.w, ground = sim.ground;
    const soilBot = R.y + R.h - 4 * sc;
    const soilAt = function (x) { return soilY(sim, x); };
    // 泥面与泥粒：最后画，盖住植物根部，像真的插进泥里
    rb.strip(sim.soilPts, SOIL_N, 1.4 * sc, th.soil, 0.7 * bright, false, null);
    for (const g of sim.grains) {
      const gy = ground + (1.5 + g.d * 25) * sc;
      if (gy > soilBot - 2 * sc) continue;
      grainCol[0] = th.soil[0] * g.s;
      grainCol[1] = th.soil[1] * g.s;
      grainCol[2] = th.soil[2] * g.s;
      // 越深越暗，泥床才有厚度
      rb.dot(left + g.u * R.w, gy, g.r * sc, grainCol, (0.52 - 0.26 * g.d) * bright);
    }
    // 泥面上的小石子
    for (const p of sim.pebbles) {
      grainCol[0] = th.soil[0] * 1.7;
      grainCol[1] = th.soil[1] * 1.7;
      grainCol[2] = th.soil[2] * 1.7;
      rb.dot(left + p.u * R.w, soilAt(left + p.u * R.w) + (1 + p.d * 6) * sc, p.r * sc, grainCol, 0.42 * bright);
    }  }

  CT.Decor = {
    SOIL_N, SURF_N, createScenery, createReefs,
    buildSoil, soilY, plantH, plantPoint, drawBack, drawFront,
  };
})(window);
