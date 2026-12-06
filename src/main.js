(function (global) {
  'use strict';
  const CT = global.CyberTank;
  const doc = global.document;
  const canvas = doc.getElementById('tank');
  const hud = doc.getElementById('hud');
  const fatal = doc.getElementById('fatal');
  const params = new URLSearchParams(global.location.search);

  let renderer;
  try {
    renderer = CT.createRenderer(canvas);
  } catch (err) {
    fatal.textContent = 'WebGL2 初始化失败：\n' + (err && err.message ? err.message : err);
    return;
  }
  const sim = CT.createSim();

  const state = {
    theme: CT.THEMES[params.get('theme')] ? params.get('theme') : 'cyber',
    paused: false,
    bloom: 1.0,
    bright: 1.0,
    dayMode: 'system',    // system 跟随系统时间 / bright 常亮 / cycle 缓慢呼吸
    backdrop: 0.5,
    scan: 1.0,
    fps: 60,
    counts: null,   // { fish: [...], shrimp: n }，由外壳层托盘菜单调整
    foodType: null, // 当前鱼食种类
  };
  const cursor = { x: 0, y: 0, inside: false };
  const tip = doc.getElementById('tip');
  const DAY_MODES = ['system', 'bright', 'cycle'];   // 跟随系统时间 / 常亮 / 缓慢呼吸
  let palette = CT.makePalette(CT.THEMES[state.theme]);
  const perf = { fps: 0, frames: 0, t0: 0 };
  let dpr = 1, W = 0, H = 0;
  let powerSave = false;
  let hidden = false;
  let hudOn = params.get('debug') === '1';
  let last = 0, acc = 0;
  // 调试用：?night=1 强制夜晚，方便截图与验收
  let forcedNight = params.get('night') === null ? null : Math.min(1, Math.max(0, parseFloat(params.get('night')) || 0));

  if (hudOn) hud.style.display = 'block';
  if (/Electron/.test(global.navigator.userAgent)) doc.body.classList.add('shell');
  // 预览用：?bg=%23123 之类给页面垫一个底色，方便在浏览器里看透明效果
  if (params.get('bg')) doc.documentElement.style.background = params.get('bg');

  function resize() {
    dpr = Math.min(global.devicePixelRatio || 1, 2);
    const w = Math.max(2, Math.round(canvas.clientWidth * dpr));
    const h = Math.max(2, Math.round(canvas.clientHeight * dpr));
    if (w === W && h === H) return;
    W = w;
    H = h;
    canvas.width = W;
    canvas.height = H;
    renderer.resize(W, H);
    const pad = Math.round(16 * dpr);
    sim.setRect({ x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 }, dpr);
  }

  function frame(now) {
    global.requestAnimationFrame(frame);
    if (!last) {
      last = now;
      perf.t0 = now;
    }
    acc += now - last;
    last = now;
    // 电池供电时不超过 30fps
    const interval = 1000 / (powerSave ? Math.min(state.fps, 30) : state.fps);
    if (acc < interval - 0.5) return;
    const dt = Math.min(acc, 100) / 1000;
    acc = 0;

    try {
      resize();
      if (!state.paused) sim.update(dt);
      if (hidden) return; // 窗口隐藏时不绘制
      // 昼夜：跟随系统时间（或常亮 / 缓慢呼吸），夜里缸内变暗、浮游变夜光
      const dn = CT.dayState(state.dayMode);
      sim.night = forcedNight === null ? dn.night : forcedNight;
      sim.warm = dn.warm;
      const nightDim = 1 - 0.45 * sim.night;
      // 主题切换走渐变，不硬切；夜色与浑浊也一起混进调色
      const base = CT.THEMES[state.theme];
      const target = CT.murkMix(CT.warmMix(CT.nightMix(base, sim.night), sim.warm), sim.turbidity);
      palette = CT.lerpPalette(palette, target, 1 - Math.exp(-dt * 7));
      renderer.draw({
        sim: sim,
        theme: palette,
        bright: state.bright * nightDim,
        bloom: state.bloom,
        backdrop: state.backdrop,
        scan: state.scan,
        time: sim.time,
        dpr: dpr,
      });
    } catch (err) {
      fatal.textContent = '渲染出错：\n' + (err && err.stack ? err.stack : err);
      throw err;
    }

    perf.frames++;
    if (now - perf.t0 >= 500) {
      perf.fps = Math.round((perf.frames * 1000) / (now - perf.t0));
      perf.frames = 0;
      perf.t0 = now;
      if (hudOn) {
        const s = renderer.stats();
        const hh = Math.floor(dn.hour);
        const mm = Math.floor((dn.hour - hh) * 60);
        hud.textContent =
          perf.fps + ' fps  ' + s.quads + ' quads  ' + W + 'x' + H + ' @' + dpr + 'x\n' +
          'fish ' + sim.active + '/' + sim.fish.length + '  shrimp ' + sim.shrimps.length +
          '  food ' + sim.food.length + '  bubbles ' + sim.bubbles.length + '\n' +
          'theme ' + state.theme + '  bloom ' + state.bloom + '  bright ' + state.bright.toFixed(2) + '\n' +
          'time ' + hh + ':' + (mm < 10 ? '0' : '') + mm + '  night ' + sim.night.toFixed(2) +
          '  turbidity ' + (sim.turbidity * 100).toFixed(0) + '%  food ' + sim.foodType;
      }
    }
  }

  function cssX(e) { return e.offsetX; }
  function cssY(e) { return e.offsetY; }

  canvas.addEventListener('mousemove', function (e) {
    cursor.x = cssX(e);
    cursor.y = cssY(e);
    cursor.inside = true;
  });
  canvas.addEventListener('mouseleave', function () {
    cursor.inside = false;
  });
  // 按住拖动 = 移动窗口；按下后没怎么动 = 投喂
  let pressPos = null;
  canvas.addEventListener('mousedown', function (e) {
    if (e.button !== 0 || !global.tankShell) return;
    pressPos = { x: cssX(e), y: cssY(e) };
    doc.body.classList.add('dragging');
    if (global.tankShell.dragStart) global.tankShell.dragStart();
  });
  canvas.addEventListener('mouseup', async function (e) {
    if (!pressPos) return;
    const pos = pressPos;
    pressPos = null;
    doc.body.classList.remove('dragging');
    const moved = global.tankShell && global.tankShell.dragEnd ? await global.tankShell.dragEnd() : false;
    if (moved && moved.moved) return;
    sim.feed(pos.x * dpr, pos.y * dpr);
    sim.startle(pos.x * dpr, pos.y * dpr, 70 * sim.scale, 0.6);
  });
  // 拖到窗口外时兜底收尾，避免收不到 mouseup 导致拖动一直挂着
  canvas.addEventListener('mouseleave', function () {
    if (!pressPos) return;
    pressPos = null;
    doc.body.classList.remove('dragging');
    if (global.tankShell && global.tankShell.dragEnd) global.tankShell.dragEnd();
  });
  canvas.addEventListener('dblclick', function (e) {
    sim.startle(cssX(e) * dpr, cssY(e) * dpr, 1e6, 1);
  });
  canvas.addEventListener('wheel', function (e) {
    e.preventDefault();
    if (global.tankShell && global.tankShell.zoom) global.tankShell.zoom(e.deltaY);
  }, { passive: false });
  canvas.addEventListener('contextmenu', function (e) {
    e.preventDefault();
    if (global.tankShell) global.tankShell.contextMenu();
  });

  doc.addEventListener('keydown', function (e) {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const k = e.key.toLowerCase();
    if (k >= '1' && k <= '4') api.setTheme(CT.THEME_ORDER[+k - 1]);
    else if (k === ' ') { api.setPaused(!state.paused); e.preventDefault(); }
    else if (k === 'f') api.feed(cursor.x, cursor.y);
    else if (k === 'b') api.setBloom(state.bloom > 0 ? 0 : 1);
    else if (k === 'h') api.setBackdrop(state.backdrop >= 0.8 ? 0 : Math.round((state.backdrop + 0.25) * 100) / 100);
    else if (k === 'n') api.setDayMode(DAY_MODES[(DAY_MODES.indexOf(state.dayMode) + 1) % DAY_MODES.length]);
    else if (k === 'q') {
      const keys = sim.foods.map(function (f) { return f.key; });
      const i = keys.indexOf(sim.foodType);
      api.setFoodType(keys[(i + 1) % keys.length]);
    }
    else if (k === 'w') api.changeWater();
    else if (k === '[') api.setBrightness(state.bright - 0.1);
    else if (k === ']') api.setBrightness(state.bright + 0.1);
    else if (k === 'i') {
      hudOn = !hudOn;
      hud.style.display = hudOn ? 'block' : 'none';
    }
  });

  // 对外接口：外壳层只通过这里控制画面。坐标单位为 CSS 像素
  const api = {
    setPaused: function (v) { state.paused = !!v; },
    setTheme: function (name) { if (CT.THEMES[name]) state.theme = name; },
    setBrightness: function (v) { state.bright = Math.min(1, Math.max(0.2, +v || 0)); },
    setBloom: function (v) { state.bloom = Math.min(2, Math.max(0, +v || 0)); },
    setBackdrop: function (v) { state.backdrop = Math.min(0.9, Math.max(0, +v || 0)); },
    setDayMode: function (v) { if (DAY_MODES.indexOf(v) >= 0) state.dayMode = v; },
    setFoodType: function (v) { state.foodType = sim.setFoodType(v); },
    changeWater: function () { return sim.changeWater(); },
    setForcedNight: function (v) {
      forcedNight = (v === null || v === undefined) ? null : Math.min(1, Math.max(0, +v || 0));
    },
    setFps: function (n) { state.fps = n >= 45 ? 60 : 30; },
    setPowerSave: function (v) { powerSave = !!v; },
    setHidden: function (v) { hidden = !!v; },
    setCursor: function (x, y) { cursor.x = x; cursor.y = y; cursor.inside = true; },
    setCounts: function (c) { state.counts = sim.setCounts(c); },
    feed: function (x, y) { sim.feed(x * dpr, y * dpr); },
    startleAll: function () { sim.startle(W / 2, H / 2, 1e6, 1); },
    getState: function () { return Object.assign({}, state, { foodType: sim.foodType }); },
    stats: function () {
      return Object.assign({
        fps: perf.fps,
        fpsCap: powerSave ? Math.min(state.fps, 30) : state.fps,
        fish: sim.active,
        shrimp: sim.shrimps.length,
        counts: sim.counts,
        food: sim.food.length,
        turbidity: sim.turbidity,
        night: sim.night,
        foodType: sim.foodType,
      }, renderer.stats());
    },
  };
  global.tank = api;
  global.tankSim = sim;      // 调试用：控制台里可以直接看/改模拟状态
  global.tankReady = true;

  // 外壳层（Electron）推送的设置与投喂指令
  function applyState(s) {
    if (!s) return;
    if (s.theme) api.setTheme(s.theme);
    if (typeof s.paused === 'boolean') api.setPaused(s.paused);
    if (typeof s.bright === 'number') api.setBrightness(s.bright);
    if (typeof s.bloom === 'number') api.setBloom(s.bloom);
    if (typeof s.backdrop === 'number') api.setBackdrop(s.backdrop);
    if (typeof s.dayMode === 'string') api.setDayMode(s.dayMode);
    if (typeof s.foodType === 'string') api.setFoodType(s.foodType);
    if (typeof s.fps === 'number') api.setFps(s.fps);
    if (typeof s.powerSave === 'boolean') api.setPowerSave(s.powerSave);
    if (s.counts) api.setCounts(s.counts);
    if (s.firstRun) {
      tip.textContent = '点击投喂 · 拖动移窗 · 滚轮缩放 · W 换水 · 右键更多';
      tip.style.opacity = '1';
      setTimeout(function () { tip.style.opacity = '0'; }, 6500);
      if (global.tankShell) global.tankShell.hintShown();
    }
  }
  if (global.tankShell) {
    global.tankShell.onState(applyState);
    global.tankShell.onFeed(function (x, y) {
      api.feed(x, y);
    });
    global.tankShell.onWaterChange(function () {
      api.changeWater();
    });
    global.tankShell.ready();
    // 主进程状态推送可能赶在渲染层就绪之前，补一次请求
    setTimeout(function () { global.tankShell.ready(); }, 1200);
    global.tankShell.onVisibility(function (visible) { api.setHidden(!visible); });
    // 把水质、昼夜报给外壳层，托盘菜单要显示当前状态
    setInterval(function () {
      if (!global.tankShell.runtime) return;
      global.tankShell.runtime({
        turbidity: sim.turbidity,
        night: sim.night,
        foodType: sim.foodType,
        dayMode: state.dayMode,
      });
    }, 2000);
  }

  global.requestAnimationFrame(frame);
})(window);
