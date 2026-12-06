// 模拟层的骨架：缸的状态、尺寸变化、数量调整，以及每帧的调度。
// 具体的东西都在别的模块里：鱼 fish.js、虾 shrimp.js、缸景 decor.js、环境 env.js。
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});
  const { mulberry32, clamp, wrap } = CT.Util;
  const Fish = CT.Fish;
  const Shrimp = CT.Shrimp;
  const Decor = CT.Decor;
  const Env = CT.Env;
  const Ecology = CT.Ecology;

  CT.createSim = function () {
    const rnd = mulberry32(0x5eed1234);
    const sim = {
      rect: { x: 0, y: 0, w: 1, h: 1 },
      top: 0, ground: 1, scale: 1, dpr: 1, radius: 14, time: 0, ready: false, active: 0,
      fish: [], plants: [], rocks: [], pebbles: [], bubbles: [], food: [], ripples: [], plankton: [], emitters: [],
      corals: [], stars: [], bursts: [], sparks: [], grains: [], soilTop: null, shrimps: [],
      soilPts: new Float32Array(Decor.SOIL_N * 2),
      night: 0,        // 0 白天，1 深夜
      warm: 0,         // 日出日落的暖色强度
    };
    const fish = sim.fish;

    // 数量：鱼按鱼种、虾单独一项。托盘菜单改它，sim.setCounts 负责增删
    sim.counts = { fish: Fish.SPECIES.map(function (sp) { return sp.count; }), shrimp: Shrimp.DEFAULT_COUNT };
    sim.species = Fish.SPECIES;
    sim.shrimpName = Shrimp.NAME;
    sim.maxFish = Fish.MAX_FISH;

    // 造缸：顺序会影响随机数流，动了这一段，缸里的布置也会跟着变
    Fish.SPECIES.forEach(function (sp) {
      for (let i = 0; i < sp.count; i++) {
        fish.push(Fish.makeFish(sp, rnd, sim.rect, sim.top, sim.ground));
      }
    });
    Decor.createScenery(sim, rnd);
    for (let i = 0; i < Shrimp.DEFAULT_COUNT; i++) sim.shrimps.push(Shrimp.make(i, rnd));
    Env.create(sim, rnd);
    Decor.createReefs(sim, rnd);
    Ecology.create(sim, rnd);

    // 鱼食：种类来自 species.js，托盘菜单与渲染层共用一份
    const SPEC = CT.SPECIES_DEF;
    const FOODS = (SPEC && SPEC.foods) || [
      { key: 'flake', name: '薄片', color: [1.0, 0.78, 0.46], size: 1, sink: 1, nutrition: 1, life: 26 },
    ];
    sim.foods = FOODS;
    sim.foodType = (SPEC && SPEC.defaultFood) || FOODS[0].key;
    sim.foodDef = FOODS[0];
    sim.setFoodType = function (key) {
      const def = FOODS.find(function (f) { return f.key === key; });
      if (!def) return sim.foodType;
      sim.foodType = def.key;
      sim.foodDef = def;
      return sim.foodType;
    };
    sim.setFoodType(sim.foodType);
    // 换水：冲一遍浑水，浊度归零、残渣被冲走
    sim.changeWater = function () { return Ecology.changeWater(sim); };

    // 泥面采样点：随窗口尺寸重算，update 与 build 共用
    Decor.buildSoil(sim);
    sim.soilY = function (x) { return Decor.soilY(sim, x); };
    sim.plantH = function (p) { return Decor.plantH(sim, p); };
    sim.plantPoint = function (p, tt, t) { return Decor.plantPoint(sim, p, tt, t); };
    sim.shrimpPose = function (sp, t) { return Shrimp.pose(sp, t, sim); };

    // 实际参与更新与绘制的鱼数：小缸里按面积减少，大缸里全部画出来
    function updateActive() {
      const r = sim.rect, dpr = sim.dpr || 1;
      const k = Math.sqrt(((r.w / dpr) * (r.h / dpr)) / (900 * 560));
      sim.active = fish.length ? clamp(Math.round(fish.length * k), Math.min(12, fish.length), fish.length) : 0;
    }

    // 增减鱼群与虾群：c = { fish: [各鱼种数量], shrimp: 数量 }
    // 已有的鱼尽量保留（位置、游姿不跳），多了的补在缸里随机位置，少了的直接移除
    sim.setCounts = function (c) {
      if (!c) return sim.counts;
      const want = Fish.SPECIES.map(function (sp, i) {
        const v = c.fish ? Math.round(Number(c.fish[i]) || 0) : sp.count;
        return clamp(v, 0, sp.max);
      });
      // 合计超上限时，从数量最多的鱼种开始往下削
      let total = want.reduce(function (a, b) { return a + b; }, 0);
      while (total > Fish.MAX_FISH) {
        let k = 0;
        for (let i = 1; i < want.length; i++) if (want[i] > want[k]) k = i;
        want[k]--;
        total--;
      }
      const shrimpN = clamp(Math.round(Number(c.shrimp) || 0), 0, Shrimp.MAX);

      const buckets = Fish.SPECIES.map(function () { return []; });
      for (const f of fish) {
        const k = Fish.SPECIES.indexOf(f.sp);
        if (k >= 0) buckets[k].push(f);
      }
      fish.length = 0;
      // 交错排列：只画前 active 条时，各鱼种按比例出现，而不是整种被砍掉
      const maxN = Math.max.apply(null, want);
      for (let k = 0; k < maxN; k++) {
        for (let i = 0; i < Fish.SPECIES.length; i++) {
          if (k >= want[i]) continue;
          fish.push(buckets[i][k] || Fish.makeFish(Fish.SPECIES[i], rnd, sim.rect, sim.top, sim.ground));
        }
      }
      while (sim.shrimps.length > shrimpN) sim.shrimps.pop();
      while (sim.shrimps.length < shrimpN) sim.shrimps.push(Shrimp.make(sim.shrimps.length, rnd));
      sim.counts = { fish: want.slice(), shrimp: shrimpN };
      updateActive();
      return sim.counts;
    };

    sim.setRect = function (r, dpr) {
      const old = sim.rect;
      const first = !sim.ready;
      sim.rect = r;
      sim.dpr = dpr;
      sim.top = r.y + r.h * 0.075;
      sim.ground = r.y + r.h * 0.905;
      sim.radius = 14 * dpr;
      // 尺寸按 CSS 像素算：小窗口里鱼按比例变小，鱼的数量也随面积减少
      const cw = r.w / dpr, ch = r.h / dpr;
      sim.scale = clamp(Math.min(cw / 900, ch / 560), 0.55, 1.5) * dpr;
      updateActive();
      Decor.buildSoil(sim);
      // 泥粒：按缸底尺寸铺一层密集颗粒
      sim.grains.length = 0;
      const cell = 3;                              // 一颗泥粒占 3 个 CSS 像素
      const cols = Math.max(20, Math.round(cw / cell));
      const rows = Math.max(6, Math.round(30 / cell));
      for (let r2 = 0; r2 < rows; r2++) {
        for (let c = 0; c < cols; c++) {
          sim.grains.push({
            u: (c + rnd()) / cols,
            d: (r2 + rnd()) / rows,
            r: 0.55 + rnd() * 1.25,
            s: 0.4 + rnd() * 1.3,
          });
        }
      }
      if (first) {
        sim.ready = true;
        for (const f of fish) {
          f.x = r.x + rnd() * r.w;
          f.y = sim.top + rnd() * (sim.ground - sim.top);
        }
        return;
      }
      const sx = r.w / old.w, sy = r.h / old.h;
      const mx = function (x) { return clamp(r.x + (x - old.x) * sx, r.x + 4, r.x + r.w - 4); };
      const my = function (y) { return clamp(r.y + (y - old.y) * sy, sim.top, sim.ground); };
      for (const f of fish) { f.x = mx(f.x); f.y = my(f.y); }
      for (const b of sim.bubbles) { b.x = mx(b.x); b.y = my(b.y); }
      for (const p of sim.food) { p.x = mx(p.x); p.y = my(p.y); }
      for (const rp of sim.ripples) { rp.x = mx(rp.x); rp.y = my(rp.y); }
    };

    sim.feed = function (x, y) { Env.feed(sim, x, y, rnd); };
    sim.startle = function (x, y, radius, strength) {
      const r2 = radius * radius;
      for (const f of fish) {
        const dx = f.x - x, dy = f.y - y;
        if (dx * dx + dy * dy > r2) continue;
        f.panic = Math.max(f.panic, strength);
        const away = Math.atan2(dy, dx);
        f.a = wrap(f.a + clamp(wrap(away - f.a), -1.3, 1.3));
      }
    };

    sim.update = function (dt) {
      const t = (sim.time += dt);
      const R = sim.rect, sc = sim.scale;
      const left = R.x, right = R.x + R.w, top = sim.top, ground = sim.ground;

      Env.update({ sim, dt, t, sc, rnd, left, right, top, ground });
      Ecology.update({ sim, dt, t, sc, rnd, left, right, top, ground });
      Shrimp.update({ sim, dt, rnd, sc, R });
      Fish.update({ sim, fish, food: sim.food, n: sim.active, sc, t, dt, rnd, left, right, top, ground, spawnBubble: function (x, y, k) { Env.spawnBubble(sim, x, y, k, rnd); } });
    };

    sim.build = function (rb, th, bright) {
      const sc = sim.scale, t = sim.time;
      Decor.drawBack(rb, sim, th, bright, sc, t);
      Env.draw(rb, sim, th, bright, sc, t);
      Decor.drawFront(rb, sim, th, bright, sc, t);
      Ecology.draw(rb, sim, th, bright, sc, t);
      Shrimp.drawAll(rb, sim, th, bright, sc, t);
      Fish.drawAll(rb, sim, th, bright, sc);
    };

    return sim;
  };
})(window);
