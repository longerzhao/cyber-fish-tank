// 水质：浑浊度、缸底残渣、换水。
// 食物沉底烂掉会变成残渣，残渣与鱼的排泄让水变浑；水草会慢慢过滤，换水则一次换干净。
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});
  const { TAU, clamp } = CT.Util;

  // 悬浮微粒：水浑浊时才看得见
  function create(sim, rnd) {
    sim.turbidity = 0.05;
    sim.detritus = [];
    sim.crumbs = [];
    sim.flow = 0;          // 换水进度：0 静止，>0 正在换水
    sim.flowing = false;
    sim.motes = [];
    for (let i = 0; i < 56; i++) {
      sim.motes.push({
        u: rnd(), v: rnd(), s: 0.35 + rnd() * 0.75,
        sp: 0.003 + rnd() * 0.012, seed: rnd() * TAU,
      });
    }
  }

  // 换水：把水冲一遍，浊度归零，残渣被冲走
  function changeWater(sim) {
    if (sim.flowing) return false;
    sim.flowing = true;
    sim.flow = 0;
    return true;
  }

  function update(ctx) {
    const { sim, dt, rnd } = ctx;
    const R = sim.rect, sc = sim.scale;

    // 残渣慢慢分解
    for (let i = sim.detritus.length - 1; i >= 0; i--) {
      const d = sim.detritus[i];
      d.age += dt;
      if (d.age > d.life) sim.detritus.splice(i, 1);
    }

    // 虾夹碎屑时溅起的小渣
    for (let i = sim.crumbs.length - 1; i >= 0; i--) {
      const c = sim.crumbs[i];
      c.x += c.vx * dt;
      c.y += c.vy * dt;
      c.vy += 40 * sc * dt;
      c.life -= dt;
      if (c.life <= 0) sim.crumbs.splice(i, 1);
    }

    // 浊度：残渣、排泄、未吃的鱼食让水变浑；水草过滤会慢慢澄清
    const waste = Math.min(sim.detritus.length, 15) * 0.0010
      + sim.food.length * 0.00020
      + sim.fish.length * 0.000012;
    const filter = 0.0009 + sim.plants.length * 0.00007;
    if (sim.flowing) {
      sim.flow += dt / 3.2;
      sim.turbidity = Math.max(0, sim.turbidity - dt * 0.5);
      // 换水时把残渣一点点冲走
      while (sim.detritus.length && rnd() < dt * 6) sim.detritus.pop();
      if (sim.flow >= 1) { sim.flowing = false; sim.flow = 0; }
    } else {
      sim.turbidity = clamp(sim.turbidity + (waste - filter) * dt, 0, 1);
    }
  }

  function draw(rb, sim, th, bright, sc, t) {
    const R = sim.rect;
    const top = sim.top, ground = sim.ground;
    const waterH = ground - top;
    const tur = sim.turbidity;

    // 缸底残渣：沉在泥面上的碎屑，颜色比泥深一点但别太黑
    const dark = [th.food[0] * 0.42, th.food[1] * 0.34, th.food[2] * 0.26];
    for (const d of sim.detritus) {
      const x = R.x + d.u * R.w;
      const y = sim.soilY(x) + 1.4 * sc;
      const fade = clamp(1 - d.age / d.life, 0, 1);
      rb.dot(x, y, d.r * 1.35, dark, (0.45 + 0.35 * fade) * bright);
    }

    // 虾夹碎屑时溅起的小渣
    for (const c of sim.crumbs) {
      rb.dot(c.x, c.y, c.r, dark, clamp(c.life / 0.5, 0, 1) * 0.8 * bright);
    }

    // 悬浮微粒：越浑越明显
    if (tur > 0.02) {
      const n = Math.round(sim.motes.length * clamp(tur * 1.15, 0, 1));
      const moteCol = [th.water[0] * 0.5 + 0.5, th.water[1] * 0.5 + 0.5, th.water[2] * 0.5 + 0.5];
      for (let i = 0; i < n; i++) {
        const m = sim.motes[i];
        let u = m.u + t * m.sp;
        u -= Math.floor(u);
        let v = m.v + Math.sin(t * 0.13 + m.seed) * 0.015;
        v -= Math.floor(v);
        rb.dot(R.x + u * R.w, top + v * waterH, m.s * sc, moteCol, (0.1 + 0.22 * tur) * bright);
      }
    }

    // 换水时的水流：几道横向流动的亮痕
    if (sim.flowing) {
      const p = sim.flow;
      const cols = 3;
      for (let k = 0; k < cols; k++) {
        const ph = (t * 0.5 + k / cols) % 1;
        const x = R.x + (ph * 1.3 - 0.15) * R.w;
        const y = top + (0.25 + 0.25 * k) * waterH;
        const len = (30 + 60 * (1 - Math.abs(ph - 0.5) * 2)) * sc;
        rb.line(x, y, x + len, y + 3 * sc, 0.8 * sc, th.water, (1 - Math.abs(ph - 0.5) * 2) * 0.35 * bright);
      }
      // 水面泛起一圈圈涟漪
      rb.circle(R.x + R.w * 0.5, top, (0.1 + p * 0.9) * R.w * 0.5, 0.7 * sc, th.water, (1 - p) * 0.3 * bright, 24);
    }
  }

  CT.Ecology = { create, changeWater, update, draw };
})(window);
