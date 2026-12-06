// 缸里的其他生命与物质：浮游生物、食物、气泡、粒子
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});
  const { TAU, WHITE, clamp } = CT.Util;

  // 浮游生物与气泡发射器
  function create(sim, rnd) {
  for (let i = 0; i < 34; i++) {
    sim.plankton.push({ u: rnd(), v: rnd(), seed: rnd() * TAU, sp: 0.004 + rnd() * 0.008, s: 0.7 + rnd() * 0.8 });
  }
  sim.emitters = [{ u: 0.1, rate: 1.5, acc: 0 }, { u: 0.52, rate: 0.8, acc: 0 }, { u: 0.9, rate: 1.3, acc: 0 }];
  }

  function spawnBubble(sim, x, y, k, rnd) {
    if (sim.bubbles.length >= 60) return;
    const sc = sim.scale;
    sim.bubbles.push({
      x: x, y: y, r: (1.2 + rnd() * 3.4) * sc * k, vy: (16 + rnd() * 28) * sc,
      wf: 1.5 + rnd() * 2, wa: (4 + rnd() * 10) * sc, ph: rnd() * TAU, a: 0.3 + rnd() * 0.4,
    });
  }

  // 投喂：鱼食落在水面或缸里。鱼食种类决定颗粒大小、下沉快慢与营养
  function feed(sim, x, y, rnd) {
    const sc = sim.scale, R = sim.rect;
    const def = sim.foodDef || { key: 'flake', size: 1, sink: 1, nutrition: 1, life: 26, color: [1, 0.78, 0.46] };
    const px = clamp(x, R.x + 8 * sc, R.x + R.w - 8 * sc);
    const py = clamp(y, sim.top + 2 * sc, sim.ground - 4 * sc);
    const above = y < sim.top; // 从水面上方投下：先落水，鱼看得见才来吃
    const n = 10 + Math.floor(rnd() * 5);
    for (let i = 0; i < n; i++) {
      if (sim.food.length >= 48) break;
      sim.food.push({
        x: px + (rnd() - 0.5) * 120 * sc,
        y: above ? py + (rnd() - 0.5) * 10 * sc : py + (rnd() - 0.5) * 20 * sc,
        vy: 0, age: 0, life: def.life + rnd() * 10, seed: rnd() * TAU,
        r: (2.2 + rnd() * 1.3) * def.size, // 半径按 CSS 像素算
        shade: 0.82 + rnd() * 0.24, // 每颗深浅略有不同
        air: above,
        type: def.key,
        nutrition: def.nutrition,
        sink: def.sink,
        color: def.color,
      });
    }
    if (above) {
      sim.ripples.push({ x: px, y: sim.top, r: 3 * sc, life: 0.7, max: 0.7 });
    }
  };

  // 食物下沉、粒子、涟漪、气泡上升
  function update(ctx) {
    const { sim, dt, t, sc, rnd, left, right, top, ground } = ctx;
    const R = sim.rect;
    for (let i = sim.food.length - 1; i >= 0; i--) {
      const p = sim.food[i];
      p.age += dt;
      const rest = ground - 2 * sc;
      if (p.air) {
        // 空中下落
        p.vy += 520 * sc * dt;
        p.x += Math.sin(t * 2.1 + p.seed) * 6 * sc * dt;
        p.y += p.vy * dt;
        if (p.y >= sim.top) {
          p.air = false;
          p.y = sim.top;
          p.vy = 0;
          sim.bursts.push({ x: p.x, y: sim.top, r: 1.5 * sc, life: 0.28 });
          for (let k = 0; k < 2; k++) {
            sim.sparks.push({
              x: p.x, y: sim.top,
              vx: (rnd() - 0.5) * 50 * sc, vy: -(30 + rnd() * 40) * sc, life: 0.26,
            });
          }
        }
      } else {
        if (p.y < rest) {
          // 下沉速度由鱼食种类决定：薄片飘得慢，颗粒沉得快
          p.vy += (17 * sc * (p.sink || 1) - p.vy) * (1 - Math.exp(-dt * 2.5));
          p.x += Math.sin(t * 2.1 + p.seed) * 7 * sc * dt;
          p.y += p.vy * dt;
          if (p.y >= rest) { p.y = rest; p.vy = 0; }
        }
      }
      if (p.age > p.life) {
        sim.food.splice(i, 1);
        // 沉到缸底的鱼食烂掉后变成残渣：虾会来吃，水也会因此变浑
        if (!p.air && p.y >= rest - 1) {
          const n = 2 + Math.floor(rnd() * 2);
          for (let k = 0; k < n; k++) {
            sim.detritus.push({
              u: clamp((p.x + (rnd() - 0.5) * 6 * sc - R.x) / R.w, 0, 1),
              r: (0.7 + rnd() * 0.9) * sc,
              age: 0, life: 150 + rnd() * 150,
            });
          }
        }
      }
    }

    for (let i = sim.sparks.length - 1; i >= 0; i--) {
      const sp = sim.sparks[i];
      sp.x += sp.vx * dt;
      sp.y += sp.vy * dt;
      sp.vy += 120 * sc * dt;
      sp.life -= dt;
      if (sp.life <= 0) sim.sparks.splice(i, 1);
    }
    for (let i = sim.bursts.length - 1; i >= 0; i--) {
      const bu = sim.bursts[i];
      bu.r += 42 * sc * dt;
      bu.life -= dt;
      if (bu.life <= 0) sim.bursts.splice(i, 1);
    }

    for (let i = sim.ripples.length - 1; i >= 0; i--) {
      const rp = sim.ripples[i];
      rp.r += 34 * sc * dt;
      rp.life -= dt;
      if (rp.life <= 0) sim.ripples.splice(i, 1);
    }

    for (let i = sim.bubbles.length - 1; i >= 0; i--) {
      const b = sim.bubbles[i];
      b.y -= b.vy * dt;
      b.x += Math.sin(t * b.wf + b.ph) * b.wa * dt;
      if (b.y < top + b.r + 2 * sc) sim.bubbles.splice(i, 1);
    }
    for (const e of sim.emitters) {
      e.acc += e.rate * dt;
      while (e.acc >= 1) {
        e.acc -= 1;
        spawnBubble(sim, left + e.u * R.w + (rnd() - 0.5) * 10 * sc, ground - 3 * sc, 1, rnd);
      }
    }
  }

  // 浮游、气泡、鱼食、迸溅与碎屑
  function draw(rb, sim, th, bright, sc, t) {
    const R = sim.rect;
    const left = R.x, right = R.x + R.w, top = sim.top, ground = sim.ground;
    const waterH = ground - top;
    const night = sim.night || 0;
    // 浮游粒子：白天是微尘，夜里变成一两点夜光
    const glow = night > 0.05 ? th.accent : th.water;
    for (const p of sim.plankton) {
      let u = p.u + t * p.sp;
      u -= Math.floor(u);
      let v = p.v + Math.sin(t * 0.15 + p.seed) * 0.02;
      v -= Math.floor(v);
      const px = left + u * R.w, py = top + v * waterH;
      const a = (0.34 + 0.24 * Math.sin(t * 0.9 + p.seed)) * bright;
      if (night > 0.05) {
        const ga = a * (0.35 + night * 0.9);
        rb.disc(px, py, p.s * sc * (1.4 + night), glow, ga * 0.5, 8, 0.4);
        rb.dot(px, py, p.s * sc * (0.8 + night * 0.5), glow, ga);
      } else {
        rb.dot(px, py, p.s * sc, th.water, a);
      }
    }

    // 气泡
    const bcol = [(th.water[0] + 1) * 0.5, (th.water[1] + 1) * 0.5, (th.water[2] + 1) * 0.5];
    for (const b of sim.bubbles) {
      rb.circle(b.x, b.y, b.r, 0.9 * sc, bcol, Math.min(1, b.a * 1.5) * bright, 14);
      rb.dot(b.x - b.r * 0.35, b.y - b.r * 0.35, Math.max(0.6 * sc, b.r * 0.24), WHITE, 0.7 * b.a * bright);
    }

    // 食物：柔光晕 + 本体 + 高光，看起来像一粒粒饲料
    const dpr = sim.dpr;
    for (const p of sim.food) {
      const fade = clamp((p.life - p.age) / 2, 0, 1);
      const r = p.r * dpr;
      // 鱼食本色与主题色各占一半，看起来既对味又不跳色
      const c = p.color || th.food;
      const fc = [(c[0] * 0.78 + th.food[0] * 0.22) * p.shade,
        (c[1] * 0.78 + th.food[1] * 0.22) * p.shade,
        (c[2] * 0.78 + th.food[2] * 0.22) * p.shade];
      rb.disc(p.x, p.y, r, fc, 0.16 * fade * bright);                              // 淡淡内芯
      rb.circle(p.x, p.y, r, 0.9 * sc, fc, 0.85 * fade * bright, 14);             // 与气泡同款的圆环
      rb.dot(p.x - r * 0.35, p.y - r * 0.35, Math.max(0.6 * sc, r * 0.22), WHITE, 0.8 * fade * bright); // 高光
    }
    // 进食时的迸溅与碎屑
    for (const bu of sim.bursts) {
      rb.circle(bu.x, bu.y, bu.r, 0.9 * sc, th.food, clamp(bu.life / 0.45, 0, 1) * 0.7 * bright, 12);
    }
    for (const sp of sim.sparks) {
      rb.disc(sp.x, sp.y, 1.7 * sc, th.food, clamp(sp.life / 0.32, 0, 1) * 0.95 * bright, 6);
    }
    for (const rp of sim.ripples) {
      rb.circle(rp.x, rp.y, rp.r, 0.8 * sc, th.accent, (rp.life / rp.max) * 0.8 * bright, 20);
    }
  }

  CT.Env = { create, spawnBubble, feed, update, draw };
})(window);
