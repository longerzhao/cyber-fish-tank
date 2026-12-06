// 鱼：品种表、群游行为、绘制
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});
  const { TAU, WHITE, wrap, clamp, byZ } = CT.Util;

  // 鱼身：沿脊柱的 11 个采样点，t 为离头部的距离比例，w 为相对半宽
  const PROFILE_T = [0, 0.05, 0.13, 0.24, 0.37, 0.5, 0.63, 0.75, 0.85, 0.93, 1.0];
  const PROFILE_W = [0, 0.4, 0.7, 0.92, 1.0, 0.95, 0.8, 0.6, 0.4, 0.24, 0.14];
  const SPINE_N = PROFILE_T.length;
  const OUTLINE_N = SPINE_N * 2 - 1;
  const TAIL_OFFS = [-1, -0.35, 0.35, 1];
  const TAIL_LENS = [1.0, 0.62, 0.62, 1.0];

  // len/wid/speed 等长度与速度单位以 900x560 的鱼缸为基准，随鱼缸尺寸缩放
  // name/count/max 是给人看的部分，以 species.js 为准（外壳层的托盘菜单读的是同一份）；
  // 这里写的只是没加载 species.js 时的兜底默认值
  const SPECIES = [
    { name: '中型灯鱼', count: 9, max: 20, diet: 'flake', len: 58, wid: 0.15, speed: 44, turn: 2.2, tailFreq: 6.5, tailAmp: 0.15, tailLen: 0.3, tailSpread: 0.5, dorsal: 0.55, color: 0, school: 1.0 },
    { name: '小型灯鱼', count: 12, max: 20, diet: 'flake', len: 36, wid: 0.19, speed: 64, turn: 3.4, tailFreq: 10, tailAmp: 0.19, tailLen: 0.34, tailSpread: 0.42, dorsal: 0.4, color: 1, school: 0.8 },
    { name: '细长鱼', count: 3, max: 10, diet: 'pellet', len: 84, wid: 0.075, speed: 28, turn: 1.3, tailFreq: 4.0, tailAmp: 0.1, tailLen: 0.2, tailSpread: 0.65, dorsal: 0.8, color: 2, school: 0.35 },
    { name: '迷你鱼', count: 12, max: 20, diet: 'worm', len: 25, wid: 0.24, speed: 82, turn: 4.4, tailFreq: 13, tailAmp: 0.22, tailLen: 0.38, tailSpread: 0.38, dorsal: 0.35, color: 1, school: 1.4 },
    { name: '圆肚鱼', count: 8, max: 20, diet: 'pellet', len: 27, wid: 0.24, speed: 54, turn: 3.0, tailFreq: 8, tailAmp: 0.18, tailLen: 0.32, tailSpread: 0.5, dorsal: 0.45, color: 2, school: 1.1 },
    { name: '大型细长鱼', count: 2, max: 8, diet: 'pellet', len: 92, wid: 0.085, speed: 22, turn: 1.1, tailFreq: 3.2, tailAmp: 0.08, tailLen: 0.18, tailSpread: 0.7, dorsal: 0.5, color: 0, school: 0.25 },
  ];
  // species.js 存在时以它为准，保证托盘菜单里显示的名字与数量和画面一致
  const SPECIES_DEF = CT.SPECIES_DEF;
  if (SPECIES_DEF && Array.isArray(SPECIES_DEF.fish)) {
    SPECIES.forEach(function (sp, i) {
      const d = SPECIES_DEF.fish[i];
      if (!d) return;
      if (d.name) sp.name = d.name;
      if (typeof d.count === 'number') sp.count = d.count;
      if (typeof d.max === 'number') sp.max = d.max;
      if (d.diet) sp.diet = d.diet;
    });
  }
  const MAX_FISH = SPECIES_DEF && SPECIES_DEF.maxFish ? SPECIES_DEF.maxFish : 90;

  // 复用的临时缓冲，避免每帧分配
  const spine = new Float32Array(SPINE_N * 2);
  const nrm = new Float32Array(SPINE_N * 2);
  const outline = new Float32Array(OUTLINE_N * 2);
  const fin = new Float32Array(8);
  const dors = new Float32Array(8);

  const order = [];

  function makeFish(sp, rnd, rect, top, ground) {
    const seed = rnd() * 100;
    return {
      sp: sp, x: rect.x + rnd() * rect.w, y: top + rnd() * (ground - top),
      a: rnd() * TAU, s: sp.speed * (0.6 + rnd() * 0.4), z: rnd(),
      phase: rnd() * TAU, panic: 0, bend: 0, seed: seed, eat: 0, flip: -1,
      // 初始饱食度 0.5 ~ 0.8：直接由已有的随机数派生，不额外消耗随机流
      full: 0.5 + (seed % 1) * 0.3,
    };
  }

  // 鱼的游动：分离、同类对齐聚合、避让缸壁、追食
  function update(ctx) {
    const { sim, fish, food, n, sc, t, dt, rnd, left, right, top, ground } = ctx;
    const nR = 120 * sc, nR2 = nR * nR, sepR = 42 * sc, m = 70 * sc;
    const padX = 12 * sc, padT = 8 * sc, padB = 10 * sc;

    for (let i = 0; i < n; i++) {
      const f = fish[i], sp = f.sp;
      const wa = Math.sin(t * 0.6 + f.seed) * 0.5 + Math.sin(t * 1.7 + f.seed * 2.3) * 0.25;
      let dx = Math.cos(f.a) * 0.55 + Math.cos(f.a + wa) * 0.5;
      let dy = Math.sin(f.a) * 0.55 + Math.sin(f.a + wa) * 0.5;

      // 分离、同类对齐、同类聚合
      let sepx = 0, sepy = 0, alx = 0, aly = 0, cx = 0, cy = 0, na = 0;
      for (let j = 0; j < n; j++) {
        if (j === i) continue;
        const o = fish[j];
        const ddx = o.x - f.x, ddy = o.y - f.y;
        const d2 = ddx * ddx + ddy * ddy;
        if (d2 > nR2) continue;
        const d = Math.sqrt(d2) || 0.001;
        if (d < sepR) {
          const k = 1 - d / sepR;
          sepx -= (ddx / d) * k;
          sepy -= (ddy / d) * k;
        }
        if (o.sp === sp) {
          alx += Math.cos(o.a);
          aly += Math.sin(o.a);
          cx += o.x;
          cy += o.y;
          na++;
        }
      }
      dx += sepx * 2.4;
      dy += sepy * 2.4;
      if (na) {
        dx += (alx / na) * 0.55 * sp.school;
        dy += (aly / na) * 0.55 * sp.school;
        dx += ((cx / na - f.x) / nR) * 0.8 * sp.school;
        dy += ((cy / na - f.y) / nR) * 0.8 * sp.school;
      }

      // 边界回避：以身体中点为准，鱼身才不会探出缸外
      const depth = 0.5 + 0.5 * Math.sin(t * 0.07 + f.seed * 3.1);
      f.z = depth;
      const L = sp.len * sc * (0.62 + 0.63 * depth);
      const hx = Math.cos(f.a), hy = Math.sin(f.a);
      const mx0 = f.x - hx * L * 0.5, my0 = f.y - hy * L * 0.5;
      const dL = mx0 - left, dR = right - mx0, dT = my0 - top, dB = ground - my0;
      if (dL < m) dx += (1 - dL / m) * 2.4;
      if (dR < m) dx -= (1 - dR / m) * 2.4;
      if (dT < m) dy += (1 - dT / m) * 2.4;
      if (dB < m) dy -= (1 - dB / m) * 2.4;

      // 追食物：吃饱了就不追，合口味的优先找
      let chase = 0;
      const hunger = clamp((0.62 - f.full) / 0.62, 0, 1);
      f.hunger = hunger;
      if (food.length && hunger > 0.03) {
        const range = (240 + 340 * hunger) * sc;
        let bestScore = Infinity, bestD2 = 0, target = null;
        for (let k = 0; k < food.length; k++) {
          const p = food[k];
          if (p.air) continue;
          const ddx = p.x - f.x, ddy = p.y - f.y;
          const d2 = ddx * ddx + ddy * ddy;
          if (d2 > range * range) continue;
          // 合口味的食物打分打折，所以鱼会优先去吃自己爱吃的
          const score = d2 * (p.type === sp.diet ? 0.5 : 1);
          if (score < bestScore) { bestScore = score; bestD2 = d2; target = p; }
        }
        if (target) {
          const d = Math.sqrt(bestD2) || 1;
          chase = 0.45 + 0.55 * hunger;
          dx += ((target.x - f.x) / d) * 3.0 * chase;
          dy += ((target.y - f.y) / d) * 3.0 * chase;
        }
      }

      const want = Math.atan2(dy, dx);
      const diff = wrap(want - f.a);
      const maxTurn = sp.turn * dt * (1 + 2 * f.panic);
      const turn = clamp(diff, -maxTurn, maxTurn);
      f.a = wrap(f.a + turn);
      const bendT = clamp((turn / Math.max(dt, 1e-3)) * 0.1, -0.6, 0.6);
      f.bend += (bendT - f.bend) * (1 - Math.exp(-dt * 5));

      const base = sp.speed * sc * (0.7 + 0.6 * depth);
      const targetS = base * (1 + 2.4 * f.panic) * (chase ? 1.35 : 1) * (f.eat > 0 ? 0.6 : 1);
      f.s += (targetS - f.s) * (1 - Math.exp(-dt * (chase ? 4 : 2.2)));
      const step = f.s * dt;
      const mcx = clamp(mx0 + hx * step, left + padX + L * 0.5, right - padX - L * 0.5);
      const mcy = clamp(my0 + hy * step, top + padT + L * 0.4, ground - padB - L * 0.4);
      f.x = mcx + hx * L * 0.5;
      f.y = mcy + hy * L * 0.5;

      f.phase += sp.tailFreq * (0.4 + f.s / (sp.speed * sc + 1e-3)) * dt;
      f.panic *= Math.exp(-dt * 1.3);
      if (f.eat > 0) f.eat -= dt;
      // 饱食度随时间下降，饿了就更积极地找吃的
      f.full = Math.max(0, f.full - dt * 0.014);
      if (rnd() < dt * 0.06) {
        ctx.spawnBubble(f.x - Math.cos(f.a) * sp.len * sc * 0.3, f.y - Math.sin(f.a) * sp.len * sc * 0.3, 0.6);
      }
    }

    for (let i = food.length - 1; i >= 0; i--) {
      const p = food[i];
      if (p.air) continue;
      for (let j = 0; j < n; j++) {
        const f = fish[j];
        const er = 7 * sc * (0.6 + 0.6 * f.z);
        const ddx = f.x - p.x, ddy = f.y - p.y;
        if (ddx * ddx + ddy * ddy < er * er) {
          // 吃饱了就挑食：不合口味的先放着
          const liked = p.type === f.sp.diet;
          if (!liked && f.full > 0.85) continue;
          food.splice(i, 1);
          f.full = clamp(f.full + (p.nutrition || 1) * 0.16, 0, 1);
          f.eat = 2.0 + rnd() * 1.6;
          f.panic *= 0.3;
          // 进食反馈：一个小环加几粒飞溅
          sim.bursts.push({ x: p.x, y: p.y, r: 2 * sc, life: 0.45 });
          for (let k = 0; k < 4; k++) {
            const a = rnd() * TAU;
            sim.sparks.push({
              x: p.x, y: p.y,
              vx: Math.cos(a) * (30 + rnd() * 30) * sc,
              vy: Math.sin(a) * (30 + rnd() * 30) * sc,
              life: 0.32,
            });
          }
          break;
        }
      }
    }
  }

  function draw(rb, f, th, bright, sc, sim) {
    const sp = f.sp;
    const L = sp.len * sc * (0.62 + 0.63 * f.z);
    // 吃得饱的鱼身略圆一点，饿久了就偏瘦
    const W = L * sp.wid * (0.86 + 0.14 * (f.full === undefined ? 0.6 : f.full));
    const col = th.fish[sp.color];
    const night = sim ? (sim.night || 0) : 0;
    const tur = sim ? (sim.turbidity || 0) : 0;
    const vis = (0.36 + 0.64 * f.z) * bright * (1 - 0.25 * tur);
    const fx = Math.cos(f.a), fy = Math.sin(f.a);
    const rx = -fy, ry = fx;
    const amp = sp.tailAmp * (1 + 1.1 * f.panic);

    for (let i = 0; i < SPINE_N; i++) {
      const tt = PROFILE_T[i];
      const wave = amp * (0.1 + 0.9 * tt * Math.sqrt(tt)) * Math.sin(f.phase - tt * 4.6) + f.bend * tt * tt;
      spine[i * 2] = f.x - fx * tt * L + rx * wave * L;
      spine[i * 2 + 1] = f.y - fy * tt * L + ry * wave * L;
    }

    // 沿弯曲后的脊柱取法线，轮廓才不会在摆尾时自相交
    for (let i = 0; i < SPINE_N; i++) {
      const i0 = i > 0 ? i - 1 : 0;
      const i1 = i < SPINE_N - 1 ? i + 1 : SPINE_N - 1;
      const tx = spine[i1 * 2] - spine[i0 * 2];
      const ty = spine[i1 * 2 + 1] - spine[i0 * 2 + 1];
      const l = Math.hypot(tx, ty) || 1;
      nrm[i * 2] = -ty / l;
      nrm[i * 2 + 1] = tx / l;
    }
    if (Math.abs(nrm[9]) > 0.25) f.flip = nrm[9] > 0 ? -1 : 1;

    const lw = (1.0 + 0.6 * f.z) * sc;
    for (let i = 0; i < SPINE_N; i++) {
      const hw = W * PROFILE_W[i];
      const ox = nrm[i * 2] * hw, oy = nrm[i * 2 + 1] * hw;
      outline[i * 2] = spine[i * 2] + ox;
      outline[i * 2 + 1] = spine[i * 2 + 1] + oy;
      if (i > 0) {
        const k = OUTLINE_N - i;
        outline[k * 2] = spine[i * 2] - ox;
        outline[k * 2 + 1] = spine[i * 2 + 1] - oy;
      }
    }

    // 鱼身淡填充
    const fa = 0.17 * vis;
    for (let i = 0; i < SPINE_N - 1; i++) {
      const t0 = i * 2, t1 = (i + 1) * 2;
      const b0 = i === 0 ? 0 : (OUTLINE_N - i) * 2;
      const b1 = (OUTLINE_N - i - 1) * 2;
      rb.tri(outline[t0], outline[t0 + 1], outline[t1], outline[t1 + 1], outline[b1], outline[b1 + 1], col, fa);
      rb.tri(outline[t0], outline[t0 + 1], outline[b1], outline[b1 + 1], outline[b0], outline[b0 + 1], col, fa);
    }
    rb.strip(outline, OUTLINE_N, lw, col, vis, true, null);

    // 尾鳍：四根鳍条加外缘，外侧两根更长形成叉尾
    const bi = (SPINE_N - 1) * 2, pi = (SPINE_N - 2) * 2;
    const bx = spine[bi], by = spine[bi + 1];
    let dx = bx - spine[pi], dy = by - spine[pi + 1];
    const dl = Math.hypot(dx, dy) || 1;
    dx /= dl;
    dy /= dl;
    const ta = amp * 1.5 * Math.sin(f.phase - 5.8);
    const tl = L * sp.tailLen;
    for (let k = 0; k < 4; k++) {
      const a = ta + TAIL_OFFS[k] * sp.tailSpread;
      const len = tl * TAIL_LENS[k];
      const tx = bx + (dx * Math.cos(a) - dy * Math.sin(a)) * len;
      const ty = by + (dx * Math.sin(a) + dy * Math.cos(a)) * len;
      rb.line(bx, by, tx, ty, lw * 0.8, col, 0.8 * vis);
      fin[k * 2] = tx;
      fin[k * 2 + 1] = ty;
    }
    rb.strip(fin, 4, lw * 0.7, col, 0.7 * vis, false, null);
    rb.tri(bx, by, fin[0], fin[1], fin[2], fin[3], col, 0.1 * vis);
    rb.tri(bx, by, fin[2], fin[3], fin[4], fin[5], col, 0.1 * vis);
    rb.tri(bx, by, fin[4], fin[5], fin[6], fin[7], col, 0.1 * vis);

    // 背鳍始终朝向屏幕上方
    const up = f.flip;
    const dh = W * sp.dorsal;
    for (let i = 0; i < 4; i++) {
      const si = 3 + i;
      const hw = W * PROFILE_W[si] + dh * Math.sin((i / 3) * Math.PI);
      dors[i * 2] = spine[si * 2] + nrm[si * 2] * up * hw;
      dors[i * 2 + 1] = spine[si * 2 + 1] + nrm[si * 2 + 1] * up * hw;
    }
    rb.strip(dors, 4, lw * 0.8, col, 0.8 * vis, false, null);

    // 腹鳍
    const px0 = spine[6] - nrm[6] * up * W * PROFILE_W[3] * 0.8;
    const py0 = spine[7] - nrm[7] * up * W * PROFILE_W[3] * 0.8;
    const ptx = spine[8] - nrm[8] * up * (W * PROFILE_W[4] + W * 0.45);
    const pty = spine[9] - nrm[9] * up * (W * PROFILE_W[4] + W * 0.45);
    rb.line(px0, py0, ptx, pty, lw * 0.7, col, 0.65 * vis);

    // 眼睛：一颗发光的眼珠——主题色实心珠 + 一点白色高光
    const et = 0.25; // 在 spine[2](t=0.13) 与 spine[3](t=0.24) 之间插值
    const ex = spine[4] + (spine[6] - spine[4]) * et;
    const ey = spine[5] + (spine[7] - spine[5]) * et;
    let enx = nrm[4] + (nrm[6] - nrm[4]) * et;
    let eny = nrm[5] + (nrm[7] - nrm[5]) * et;
    const enl = Math.hypot(enx, eny) || 1;
    enx /= enl;
    eny /= enl;
    const eo = W * 0.25;              // 从脊柱往背鳍一侧偏移，留出与轮廓的间隙
    const er = Math.max(2.6 * sc, W * 0.22);
    const eyeX = ex + enx * up * eo;
    const eyeY = ey + eny * up * eo;
    const ec = th.eye;
    // 夜里眼睛会反光：多一层更亮更大的光晕
    if (night > 0.05) {
      rb.disc(eyeX, eyeY, er * (1.5 + night * 1.4), ec, 0.16 * night * vis, 12, 0.4);
    }
    rb.disc(eyeX, eyeY, er * 0.95, ec, 0.32 * vis, 14, 0.4);                                 // 柔和外晕
    rb.disc(eyeX, eyeY, er * 0.58, ec, 0.62 * vis, 12, 0.4);                                // 眼珠
    rb.disc(eyeX - er * 0.14, eyeY - er * 0.14, Math.max(0.45 * sc, er * 0.16), WHITE, 0.55 * vis, 8, 0.4); // 高光
  }

  // 由远及近地画鱼
  function drawAll(rb, sim, th, bright, sc) {
    order.length = 0;
    for (let i = 0; i < sim.active; i++) order.push(sim.fish[i]);
    order.sort(byZ);
    for (let i = 0; i < order.length; i++) draw(rb, order[i], th, bright, sc, sim);
  }

  CT.Fish = { SPECIES, MAX_FISH, makeFish, update, draw, drawAll };
})(window);
