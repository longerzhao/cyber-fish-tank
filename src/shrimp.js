// 黑壳虾：泥面爬行、爬水草、姿态与绘制
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});
  const { TAU, clamp } = CT.Util;

  const SHRIMP_LEN = 34;    // 虾身长度（CSS 像素）
  // 虾的骨架：局部坐标，x 向前、y 向下，长度以体长为单位
  const SHRIMP_SPINE = [
    [0.50, -0.02], [0.38, -0.06], [0.25, -0.08], [0.12, -0.05],
    [-0.02, 0.00], [-0.17, 0.06], [-0.32, 0.13], [-0.46, 0.19], [-0.56, 0.24],
  ];
  // 头胸甲略宽、腹部收窄
  const SHRIMP_W = [1.25, 1.2, 1.1, 0.95, 0.88, 0.82, 0.75, 0.62, 0.45];

  // 数量与名字以 species.js 为准（外壳层托盘菜单读的是同一份）
  let DEFAULT_COUNT = 2, MAX = 12, NAME = '黑壳虾';
  const def = global.CyberTankSpecies;
  if (def && def.shrimp) {
    if (typeof def.shrimp.count === 'number') DEFAULT_COUNT = def.shrimp.count;
    if (typeof def.shrimp.max === 'number') MAX = def.shrimp.max;
    if (def.shrimp.name) NAME = def.shrimp.name;
  }

  // 复用的临时缓冲，避免每帧分配
  const shPts = new Float32Array(16);
  const shPts2 = new Float32Array(16);
  const shW = new Float32Array(8);

  function make(i, rnd) {
    // 用黄金分割散开，多只虾不会挤在同一处
    return {
      u: 0.1 + ((i * 0.61803) % 1) * 0.8,
      dir: i % 2 ? -1 : 1,
      speed: 7 + rnd() * 6,        // CSS 像素/秒
      scale: 0.9 + rnd() * 0.25,
      phase: rnd() * TAU,
      pause: rnd() * 2,
      mode: 'walk',                // walk 泥面爬行 / seek 找水草 / up 上爬 / rest 停歇 / down 下爬
      plant: -1,                   // 攀着的水草编号
      lastPlant: -1,               // 上次爬过的那棵，避免重复
      tt: 0,                       // 沿水草的高度比例（0 = 根部，1 = 梢头）
      ttMax: 0,                    // 这趟打算爬到多高
      target: -1,                  // 正在吃的残渣编号
    };
  }

  // 多数时候贴着泥面爬，偶尔停下刮食、掉头；有时会爬到水草上
  function update(ctx) {
    const { sim, dt, rnd, sc, R } = ctx;
    // 黑壳虾：多数时候贴着泥面爬，偶尔停下刮食、掉头；有时会爬到水草上
    for (const sp of sim.shrimps) {
      if (sp.mode === 'walk') {
        if (sp.pause > 0) { sp.pause -= dt; continue; }
        sp.u += (sp.dir * sp.speed * sc / R.w) * dt;
        if (sp.u < 0.04) { sp.u = 0.04; sp.dir = 1; }
        else if (sp.u > 0.96) { sp.u = 0.96; sp.dir = -1; }
        if (rnd() < dt * 0.12) sp.pause = 2 + rnd() * 3;   // 停下来刮食
        if (rnd() < dt * 0.02) sp.dir = -sp.dir;           // 偶尔掉头
        // 泥面上有残渣就过去吃：黑壳虾是清道夫
        if (sim.detritus.length && rnd() < dt * 1.5) {
          let bi = -1, bd = 0.22;
          for (let i = 0; i < sim.detritus.length; i++) {
            const du = Math.abs(sim.detritus[i].u - sp.u);
            if (du < bd) { bd = du; bi = i; }
          }
          if (bi >= 0) { sp.mode = 'feed'; sp.target = bi; }
        }
        if (sp.mode !== 'walk') continue;                 // 找到残渣，这一趟先不爬草
        if (rnd() < dt * 0.05 && sim.plants.length) {     // 偶尔想爬到水草上
          // 挑一棵就近的草（避开刚爬过的那棵），太靠边的草不爬，免得半个身子出缸
          const cand = [];
          for (let i = 0; i < sim.plants.length; i++) {
            const pu = sim.plants[i].u;
            if (pu < 0.08 || pu > 0.92) continue;
            if (i === sp.lastPlant) continue;
            if (Math.abs(pu - sp.u) < 0.3) cand.push(i);
          }
          if (!cand.length) continue;   // 附近没有合适的草，这趟就不爬了
          const idx = cand[Math.floor(rnd() * cand.length)];
          sp.mode = 'seek';
          sp.plant = idx;
          sp.lastPlant = idx;
          sp.dir = sim.plants[idx].u > sp.u ? 1 : -1;
        }
      } else if (sp.mode === 'feed') {
        // 走向残渣
        const d = sim.detritus[sp.target];
        if (!d) { sp.mode = 'walk'; sp.pause = 0.4; }
        else {
          const du = d.u - sp.u;
          if (Math.abs(du) < 0.006) {
            sp.u = d.u;
            sp.mode = 'eat';
            sp.pause = 1.2 + rnd() * 1.6;
          } else {
            sp.u += (du > 0 ? 1 : -1) * sp.speed * sc / R.w * dt;
          }
        }
      } else if (sp.mode === 'eat') {
        // 用触须去夹碎屑
        sp.pause -= dt;
        if (rnd() < dt * 3) {
          const d = sim.detritus[sp.target];
          if (d) {
            const idx = sim.detritus.indexOf(d);
            if (idx >= 0) {
              sim.detritus.splice(idx, 1);
              const L = SHRIMP_LEN * sim.scale * sp.scale;
              for (let k = 0; k < 3; k++) {
                sim.crumbs.push({
                  x: R.x + sp.u * R.w + (rnd() - 0.5) * 6 * sc,
                  y: sim.soilY(R.x + sp.u * R.w) - L * 0.1,
                  vx: (rnd() - 0.5) * 40 * sc, vy: -(20 + rnd() * 40) * sc,
                  r: (0.5 + rnd() * 0.7) * sc, life: 0.4 + rnd() * 0.3,
                });
              }
            }
          }
        }
        if (sp.pause <= 0) { sp.mode = 'walk'; sp.pause = 0.3; }
      } else if (sp.mode === 'seek') {
        // 走向选中的水草
        const p = sim.plants[sp.plant];
        const du = p.u - sp.u;
        if (Math.abs(du) < 0.006) {
          sp.u = p.u;
          sp.mode = 'up';
          sp.tt = 0;
          sp.ttMax = 0.3 + rnd() * 0.5;
        } else {
          sp.u += (du > 0 ? 1 : -1) * sp.speed * sc / R.w * dt;
        }
      } else if (sp.mode === 'up') {
        // 顺着茎秆往上爬
        const p = sim.plants[sp.plant];
        sp.tt += (13 * sc / Math.max(1, sim.plantH(p))) * dt;
        if (sp.tt >= sp.ttMax) { sp.tt = sp.ttMax; sp.mode = 'rest'; sp.pause = 3 + rnd() * 5; }
      } else if (sp.mode === 'rest') {
        // 停在草上刮食
        sp.pause -= dt;
        if (sp.pause <= 0) sp.mode = 'down';
      } else {
        // 顺着茎秆爬回泥面
        sp.tt -= (15 * sc / Math.max(1, sim.plantH(sim.plants[sp.plant]))) * dt;
        if (sp.tt <= 0) {
          sp.tt = 0;
          sp.u = sim.plants[sp.plant].u;
          sp.mode = 'walk';
          sp.pause = 0.6 + rnd();
        }
      }
    }
  }

  // 虾的姿态：身体原点 + 朝向基向量。
  // dx/dy 是身体朝向（头指的方向），px/py 是"脚下"方向（步足伸展的一侧）
  function pose(sp, t, sim) {
    const L = SHRIMP_LEN * sim.scale * sp.scale;
    const R = sim.rect;
    const climbing = sp.mode === 'up' || sp.mode === 'rest' || sp.mode === 'down';
    let x0, y0, dx, dy, pvx, pvy;
    if (climbing) {
      const p = sim.plants[sp.plant];
      const pt = sim.plantPoint(p, sp.tt, t);
      const phi = -1.15;                       // 身体向上倾斜，贴着茎秆往上爬
      const c = Math.cos(phi), s = Math.sin(phi);
      if (sp.dir > 0) { dx = c; dy = s; pvx = -s; pvy = c; }
      else { dx = -c; dy = s; pvx = s; pvy = c; }
      const reach = L * 0.38;                  // 身子离茎秆的距离，让步足正好搭住草茎
      const blend = clamp(sp.tt / 0.1, 0, 1);  // 刚离地时平滑过渡到攀爬姿态
      const gx = R.x + sp.u * R.w;
      const gy = sim.soilY(gx) - L * 0.13;
      x0 = gx + (pt.x - pvx * reach - gx) * blend;
      y0 = gy + (pt.y - pvy * reach - gy) * blend;
    } else {
      x0 = R.x + sp.u * R.w;
      y0 = sim.soilY(x0) - L * 0.13;
      dx = sp.dir; dy = 0; pvx = 0; pvy = 1;
      if (sp.mode === 'eat') {
        // 低头吃碎屑：身子往前下方倾，触须指着泥面
        const ang = 0.5;
        const c = Math.cos(ang), s = Math.sin(ang);
        dx = sp.dir * c; dy = s;
        pvx = -s; pvy = Math.abs(c);
      }
    }
    return { x0: x0, y0: y0, dx: dx, dy: dy, pvx: pvx, pvy: pvy, L: L };
  }

  // 画一只黑壳虾：青绿半透明躯干 + 腹节横纹 + 超长触须 + 外张步足 + 展开尾扇
  function draw(rb, sp, th, bright, sc, t, sim) {
    const pz = pose(sp, t, sim);
    const L = pz.L;
    const x0 = pz.x0, y0 = pz.y0, dx = pz.dx, dy = pz.dy, pvx = pz.pvx, pvy = pz.pvy;
    const X = function (lx, ly) { return x0 + (lx * dx + ly * pvx) * L; };
    const Y = function (lx, ly) { return y0 + (lx * dy + ly * pvy) * L; };
    const moving = sp.mode === 'up' || sp.mode === 'down' ? true
      : sp.mode === 'rest' ? false : sp.pause <= 0;
    const gait = moving ? Math.sin(t * 9 + sp.phase) : 0;
    const col = th.shrimp;
    const pale = [col[0] * 0.8 + 0.12, col[1] * 0.8 + 0.12, col[2] * 0.8 + 0.12]; // 步足与触须：饱和的青
    const dark = [col[0] * 0.34, col[1] * 0.34, col[2] * 0.34];
    const band = [col[0] * 0.9 + 0.08, col[1] * 0.9 + 0.08, col[2] * 0.9 + 0.08]; // 腹节的浅色横带
    const n = SHRIMP_SPINE.length;

    // 躯干：细长、半透明，越往尾部越细
    for (let i = 0; i < n; i++) {
      const sp0 = SHRIMP_SPINE[i];
      const ly = sp0[1] + gait * 0.008 * i;
      shPts[i * 2] = X(sp0[0], ly);
      shPts[i * 2 + 1] = Y(sp0[0], ly);
      shW[i] = L * (0.085 - 0.04 * (i / (n - 1))) * SHRIMP_W[i];
    }
    rb.strip(shPts, n, shW, col, 0.3 * bright, false, null, 0.4);     // 身体：半透明的青绿壳
    // 腹节：每隔一段叠一条更亮的横带，形成虾腹的分节花纹
    for (let i = 2; i < n - 1; i += 2) {
      rb.strip(shPts.subarray((i - 1) * 2, (i + 1) * 2 + 2), 3, shW.subarray(i - 1, i + 1),
        band, 0.26 * bright, false, null, 0.4);
    }
    // 背侧一条浅色高光
    for (let i = 0; i < n; i++) {
      const i0 = Math.max(0, i - 1), i1 = Math.min(n - 1, i + 1);
      const dx2 = shPts[i1 * 2] - shPts[i0 * 2], dy2 = shPts[i1 * 2 + 1] - shPts[i0 * 2 + 1];
      const l = Math.hypot(dx2, dy2) || 1;
      shPts2[i * 2] = shPts[i * 2] + (dy2 / l) * shW[i] * 0.55;
      shPts2[i * 2 + 1] = shPts[i * 2 + 1] - (dx2 / l) * shW[i] * 0.55;
    }
    rb.strip(shPts2, n, L * 0.016, band, 0.22 * bright, false, null, 0.4);

    // 腹节横纹
    for (let i = 2; i < n; i++) {
      const i0 = i - 1, i1 = Math.min(n - 1, i + 1);
      const dx2 = shPts[i1 * 2] - shPts[i0 * 2], dy2 = shPts[i1 * 2 + 1] - shPts[i0 * 2 + 1];
      const l = Math.hypot(dx2, dy2) || 1;
      const nx = -dy2 / l, ny = dx2 / l;
      const w = shW[i] * 0.95;
      rb.line(shPts[i * 2] + nx * w, shPts[i * 2 + 1] + ny * w,
        shPts[i * 2] - nx * w, shPts[i * 2 + 1] - ny * w, 0.45 * sc, dark, 0.3 * bright, 0.4);
    }

    // 步足：外张的长腿（远侧更淡，制造一点纵深）
    for (let side = 0; side < 2; side++) {
      const far = side === 1;
      for (let i = 1; i <= 6; i++) {
        const sp0 = SHRIMP_SPINE[i];
        const bx = sp0[0] + (far ? 0.012 : 0);
        const by = sp0[1] + shW[i] / L * 0.7;
        const swing = moving ? Math.sin(t * 9 + sp.phase + i * 1.6 + (far ? 1.2 : 0)) * 0.28
          : Math.sin(t * 1.6 + i) * 0.05;
        const ang = -0.45 + i * 0.34 + swing;      // 由前上方向后下方散开
        const lenL = 0.42 - i * 0.022;
        const kx = bx + Math.cos(ang) * lenL * 0.55;
        const ky = by + Math.sin(ang) * lenL * 0.55;
        const ang2 = ang + 0.6 - swing * 0.6;
        const al = (far ? 0.14 : 0.3) * bright;
        rb.line(X(bx, by), Y(bx, by), X(kx, ky), Y(kx, ky), 0.4 * sc, pale, al, 0.4);
        rb.line(X(kx, ky), Y(kx, ky),
          X(kx + Math.cos(ang2) * lenL * 0.62, ky + Math.sin(ang2) * lenL * 0.62),
          Y(kx + Math.cos(ang2) * lenL * 0.62, ky + Math.sin(ang2) * lenL * 0.62),
          0.32 * sc, pale, al, 0.4);
      }
    }

    // 尾扇：尾节 + 两侧尾肢展开
    const ts = SHRIMP_SPINE[n - 1];
    for (let k = 0; k < 5; k++) {
      const ang = 2.62 + (k - 2) * 0.24;
      const lenL = 0.25 - Math.abs(k - 2) * 0.022;
      rb.line(X(ts[0], ts[1]), Y(ts[0], ts[1]),
        X(ts[0] + Math.cos(ang) * lenL, ts[1] + Math.sin(ang) * lenL),
        Y(ts[0] + Math.cos(ang) * lenL, ts[1] + Math.sin(ang) * lenL),
        0.45 * sc, pale, 0.3 * bright, 0.4);
    }

    // 触须：一对超长触须向前舒展；吃碎屑时会朝泥面快速扫动
    const eating = sp.mode === 'eat';
    const sweep = eating ? Math.sin(t * 7 + sp.phase) * 0.22 : 0;
    for (let k = 0; k < 2; k++) {
      const sway = Math.sin(t * 1.8 + sp.phase + k * 1.5) * 0.1;
      const a0 = -0.16 + k * 0.3 + sway + (eating ? 0.5 + sweep : 0);
      const a1 = -0.02 + k * 0.26 + sway * 1.4 + (eating ? 0.75 + sweep : 0);
      const mid = 0.47 + Math.cos(a1) * 1.25;
      const midy = -0.05 + Math.sin(a1) * 1.25;
      const reach = eating ? 1.5 + k * 0.2 : 2.6 + k * 0.35;
      const tip = 0.47 + Math.cos(a1 + 0.22) * reach;
      const tipy = -0.05 + Math.sin(a1 + 0.22) * reach + 0.12;
      rb.line(X(0.47, -0.05), Y(0.47, -0.05),
        X(0.47 + Math.cos(a0) * 0.6, -0.05 + Math.sin(a0) * 0.6),
        Y(0.47 + Math.cos(a0) * 0.6, -0.05 + Math.sin(a0) * 0.6), 0.3 * sc, pale, 0.26 * bright, 0.4);
      rb.line(X(0.47 + Math.cos(a0) * 0.6, -0.05 + Math.sin(a0) * 0.6),
        Y(0.47 + Math.cos(a0) * 0.6, -0.05 + Math.sin(a0) * 0.6),
        X(mid, midy), Y(mid, midy), 0.28 * sc, pale, 0.22 * bright, 0.4);
      rb.line(X(mid, midy), Y(mid, midy), X(tip, tipy), Y(tip, tipy), 0.24 * sc, pale, 0.18 * bright, 0.4);
    }
    // 短触须
    for (let k = 0; k < 2; k++) {
      const ang = -0.5 + k * 0.7 + Math.sin(t * 2.2 + sp.phase + k) * 0.12;
      const lenL = 0.9 + k * 0.2;
      rb.line(X(0.46, -0.03), Y(0.46, -0.03),
        X(0.46 + Math.cos(ang) * lenL, -0.03 + Math.sin(ang) * lenL),
        Y(0.46 + Math.cos(ang) * lenL, -0.03 + Math.sin(ang) * lenL),
        0.26 * sc, pale, 0.2 * bright, 0.4);
    }
    // 额剑
    rb.line(X(0.49, -0.03), Y(0.49, -0.03), X(0.72, -0.14), Y(0.72, -0.14), 0.5 * sc, col, 0.5 * bright, 0.4);
    // 眼
    rb.dot(X(0.43, -0.07), Y(0.43, -0.07), Math.max(0.45 * sc, L * 0.022), pale, 0.7 * bright);
  }

  function drawAll(rb, sim, th, bright, sc, t) {
    for (const sp of sim.shrimps) draw(rb, sp, th, bright, sc, t, sim);
  }

  CT.Shrimp = { LEN: SHRIMP_LEN, DEFAULT_COUNT, MAX, NAME, make, update, pose, draw, drawAll };
})(window);
