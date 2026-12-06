'use strict';

const { app, BrowserWindow, Menu, Tray, globalShortcut, ipcMain, nativeImage, powerMonitor, screen } = require('electron');
const path = require('node:path');
const { encodePng } = require('./png.cjs');
const fs = require('node:fs');

const RENDERER = path.join(__dirname, '..', 'src', 'index.html');
const SPECIES = require('../src/species.js');
const MIN_W = 320, MIN_H = 220, MAX_W = 1600, MAX_H = 1000;

const THEMES = [
  { key: 'cyber', label: '赛博青 / 品红' },
  { key: 'amber', label: '琥珀终端' },
  { key: 'matrix', label: '矩阵绿' },
  { key: 'ice', label: '冰蓝' },
];
const BRIGHTS = [[1, '100%'], [0.75, '75%'], [0.5, '50%'], [0.25, '25%']];
const BACKDROPS = [[0, '全透明'], [0.25, '25%'], [0.5, '50%'], [0.8, '80%']];
const DAY_MODES = [
  { key: 'system', label: '跟随系统时间' },
  { key: 'bright', label: '常亮（白天）' },
  { key: 'cycle', label: '缓慢呼吸' },
];

const DEFAULTS = {
  bounds: null,
  theme: 'cyber',
  bright: 1,
  bloom: 1,
  backdrop: 0.5,
  dayMode: 'system',   // system 跟随系统时间 / bright 常亮 / cycle 缓慢呼吸
  paused: false,
  clickThrough: false,
  alwaysOnTop: true,
  overFullscreen: false,
  fps: 60,
  autoLaunch: false,
  seenHint: false,
  counts: null,   // { fish: [各鱼种数量], shrimp: 数量 }，null 表示用默认数量
  foodType: SPECIES.defaultFood || 'flake',   // 当前鱼食种类
};

// 鱼群数量：把配置里的值收进合法范围（单个上限 + 合计上限）
function defaultCounts() {
  return { fish: SPECIES.fish.map((s) => s.count), shrimp: SPECIES.shrimp.count };
}

function sanitizeCounts(raw) {
  const out = defaultCounts();
  if (raw && Array.isArray(raw.fish)) {
    raw.fish.forEach((v, i) => {
      if (i < out.fish.length) out.fish[i] = clamp(Math.round(Number(v) || 0), 0, SPECIES.fish[i].max);
    });
  }
  if (raw && raw.shrimp !== undefined) {
    out.shrimp = clamp(Math.round(Number(raw.shrimp) || 0), 0, SPECIES.shrimp.max);
  }
  let total = out.fish.reduce((a, b) => a + b, 0);
  while (total > SPECIES.maxFish) {
    let k = 0;
    for (let i = 1; i < out.fish.length; i++) if (out.fish[i] > out.fish[k]) k = i;
    out.fish[k]--;
    total--;
  }
  return out;
}

function fishTotal() {
  return config.counts.fish.reduce((a, b) => a + b, 0);
}

// 某个鱼种最多能设到多少：自身上限，以及合计上限里还剩多少余量
function allowedMax(i) {
  return Math.min(SPECIES.fish[i].max, config.counts.fish[i] + (SPECIES.maxFish - fishTotal()));
}

function setFishCount(i, n) {
  const fish = config.counts.fish.slice();
  fish[i] = clamp(n, 0, allowedMax(i));
  update({ counts: { fish, shrimp: config.counts.shrimp } });
}

function setShrimpCount(n) {
  update({ counts: { fish: config.counts.fish.slice(), shrimp: clamp(n, 0, SPECIES.shrimp.max) } });
}

let config = Object.assign({}, DEFAULTS);
let win = null;
let tray = null;
let saveTimer = null;
let quitting = false;
// 渲染层定时上报的运行时状态（水质、昼夜），托盘菜单要显示
let runtime = { turbidity: 0, night: 0, foodType: config.foodType, dayMode: config.dayMode };

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function configPath() {
  return path.join(app.getPath('userData'), 'config.json');
}

function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    for (const key of Object.keys(DEFAULTS)) {
      if (raw[key] !== undefined && typeof raw[key] === typeof DEFAULTS[key]) config[key] = raw[key];
    }
  } catch (err) {
    // 首次启动或配置损坏时用默认值
  }
  if (!THEMES.some((t) => t.key === config.theme)) config.theme = DEFAULTS.theme;
  if (!DAY_MODES.some((d) => d.key === config.dayMode)) config.dayMode = DEFAULTS.dayMode;
  if (!SPECIES.foods.some((f) => f.key === config.foodType)) config.foodType = DEFAULTS.foodType;
  config.bright = clamp(Number(config.bright) || 1, 0.2, 1);
  config.backdrop = clamp(Number(config.backdrop) || 0, 0, 0.9);
  config.bloom = clamp(Number(config.bloom) || 0, 0, 2);
  config.fps = config.fps >= 45 ? 60 : 30;
  config.counts = sanitizeCounts(config.counts);
  return config;
}

function saveConfig() {
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      fs.mkdirSync(path.dirname(configPath()), { recursive: true });
      fs.writeFileSync(configPath(), JSON.stringify(config, null, 2));
    } catch (err) {
      console.error('[tank] 保存配置失败:', err.message);
    }
  }, 300);
}

// ---- 托盘图标：程序生成一条鱼形模板图，不依赖外部素材 ----

function inTriangle(x, y, ax, ay, bx, by, cx, cy) {
  const d1 = (x - bx) * (ay - by) - (ax - bx) * (y - by);
  const d2 = (x - cx) * (by - cy) - (bx - cx) * (y - cy);
  const d3 = (x - ax) * (cy - ay) - (cx - ax) * (y - ay);
  const neg = d1 < 0 || d2 < 0 || d3 < 0;
  const pos = d1 > 0 || d2 > 0 || d3 > 0;
  return !(neg && pos);
}

function fishPixel(x, y) {
  const ex = (x - 13.5) / 10, ey = (y - 16) / 6;
  const inBody = ex * ex + ey * ey <= 1;
  const inTail = inTriangle(x, y, 19, 16, 30, 9, 30, 23);
  const inEye = (x - 8.5) * (x - 8.5) + (y - 14.5) * (y - 14.5) <= 1.7 * 1.7;
  return (inBody || inTail) && !inEye;
}

function makeTrayIcon() {
  const S = 32, SS = 3; // 32px 画布，3x3 超采样抗锯齿
  const rgba = Buffer.alloc(S * S * 4);
  for (let y = 0; y < S; y++) {
    for (let x = 0; x < S; x++) {
      let hit = 0;
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          if (fishPixel(x + (sx + 0.5) / SS, y + (sy + 0.5) / SS)) hit++;
        }
      }
      const o = (y * S + x) * 4;
      rgba[o + 3] = Math.round((hit / (SS * SS)) * 255);
    }
  }
  const img = nativeImage.createFromBuffer(encodePng(S, S, rgba), { scaleFactor: 2 });
  img.setTemplateImage(true);
  return img;
}

// ---- 窗口 ----

function initialBounds() {
  const b = config.bounds;
  if (b && Number.isFinite(b.x) && Number.isFinite(b.y) && b.width >= MIN_W && b.height >= MIN_H) {
    const a = screen.getDisplayMatching(b).workArea;
    const visible = b.x < a.x + a.width && b.x + b.width > a.x && b.y < a.y + a.height && b.y + b.height > a.y;
    if (visible) {
      return {
        x: Math.round(b.x), y: Math.round(b.y),
        width: clamp(Math.round(b.width), MIN_W, MAX_W),
        height: clamp(Math.round(b.height), MIN_H, MAX_H),
      };
    }
  }
  const a = screen.getPrimaryDisplay().workArea;
  const width = 520, height = 340;
  return { x: Math.round(a.x + a.width - width - 40), y: Math.round(a.y + a.height - height - 60), width, height };
}

function applyConfig() {
  if (!win) return;
  if (config.alwaysOnTop) win.setAlwaysOnTop(true, config.overFullscreen ? 'screen-saver' : 'floating');
  else win.setAlwaysOnTop(false);
  win.setIgnoreMouseEvents(config.clickThrough, { forward: true });
  // 电池供电时渲染层自动降到 30fps
  win.webContents.send('tank:state', Object.assign({
    powerSave: powerMonitor.isOnBatteryPower(),
    firstRun: !config.seenHint,
  }, config));
}

function createWindow() {
  win = new BrowserWindow({
    ...initialBounds(),
    minWidth: MIN_W,
    minHeight: MIN_H,
    maxWidth: MAX_W,
    maxHeight: MAX_H,
    transparent: true,
    frame: false,
    resizable: true,
    hasShadow: false,
    roundedCorners: false,
    skipTaskbar: true,
    alwaysOnTop: config.alwaysOnTop,
    backgroundColor: '#00000000',
    show: false,
    webPreferences: {
      preload: path.join(__dirname, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  win.loadFile(RENDERER);
  win.once('ready-to-show', () => {
    // 页面可能还没加载完，这里先同步窗口自身的状态
    applyConfig();
    win.showInactive();
    console.log('[tank] window ready ' + JSON.stringify({
      bounds: win.getBounds(),
      alwaysOnTop: win.isAlwaysOnTop(),
      clickThrough: config.clickThrough,
      theme: config.theme,
    }));
  });
  win.webContents.on('did-finish-load', applyConfig);

  const saveBounds = () => {
    if (!win) return;
    config.bounds = win.getBounds();
    saveConfig();
  };
  win.on('move', saveBounds);
  win.on('resize', saveBounds);
  win.on('show', () => {
    win.webContents.send('tank:visibility', true);
    refreshMenu();
  });
  win.on('hide', () => {
    win.webContents.send('tank:visibility', false);
    refreshMenu();
  });
  win.on('close', (e) => {
    if (quitting) return;
    e.preventDefault();
    win.hide();
  });
}

// 拖动窗口：主进程按全局光标位移移动窗口，鼠标移出窗口也不会丢
let dragState = null;
let dragTimer = null;

function startDrag() {
  if (!win || dragState) return;
  const pos = win.getPosition();
  dragState = { cursor: screen.getCursorScreenPoint(), win: { x: pos[0], y: pos[1] } };
  dragTimer = setInterval(() => {
    if (!dragState || !win) return;
    const c = screen.getCursorScreenPoint();
    const x = Math.round(dragState.win.x + (c.x - dragState.cursor.x));
    const y = Math.round(dragState.win.y + (c.y - dragState.cursor.y));
    // 至少留一部分窗口在屏幕内，避免拖到屏幕外找不回来
    const a = screen.getDisplayMatching({ x: x, y: y, width: 120, height: 80 }).workArea;
    win.setPosition(clamp(x, a.x - 120, a.x + a.width - 80), clamp(y, a.y - 40, a.y + a.height - 40));
  }, 16);
}

function endDrag() {
  if (!dragState) return { moved: false };
  const c = screen.getCursorScreenPoint();
  const dx = c.x - dragState.cursor.x;
  const dy = c.y - dragState.cursor.y;
  clearInterval(dragTimer);
  dragTimer = null;
  dragState = null;
  return { moved: Math.abs(dx) > 4 || Math.abs(dy) > 4 };
}

function toggleVisible() {
  if (!win) return;
  if (win.isVisible()) win.hide();
  else win.showInactive();
  refreshMenu();
}

function zoomWindow(deltaY) {
  if (!win) return;
  const b = win.getBounds();
  const k = deltaY < 0 ? 1.08 : 1 / 1.08;
  const width = clamp(Math.round(b.width * k), MIN_W, MAX_W);
  const height = clamp(Math.round(b.height * k), MIN_H, MAX_H);
  if (width === b.width && height === b.height) return;
  win.setBounds({
    x: Math.round(b.x - (width - b.width) / 2),
    y: Math.round(b.y - (height - b.height) / 2),
    width,
    height,
  });
}

// 全局快捷键投喂：鼠标在鱼缸上就撒在鼠标处，否则撒在正中
function feedAtCursor() {
  if (!win || !win.isVisible()) return;
  const b = win.getBounds();
  const p = screen.getCursorScreenPoint();
  const over = p.x >= b.x && p.x < b.x + b.width && p.y >= b.y && p.y < b.y + b.height;
  win.webContents.send('tank:feed', over ? p.x - b.x : b.width / 2, over ? p.y - b.y : b.height / 2);
}

// 换水：让渲染层冲一遍浑水，浊度归零、残渣被冲走
function changeWater() {
  if (!win || !win.isVisible()) return;
  win.webContents.send('tank:water-change');
}

// ---- 托盘菜单 ----

function update(patch) {
  Object.assign(config, patch);
  applyConfig();
  saveConfig();
  refreshMenu();
}

function setAutoLaunch(v) {
  config.autoLaunch = v;
  app.setLoginItemSettings({ openAtLogin: v });
  saveConfig();
  refreshMenu();
}

function buildMenu() {
  const visible = !!(win && win.isVisible());
  // 数量选择：0 ~ 上限逐个列出，点一下就改；超出合计余量的项置灰
  const countItems = (max, top, cur, set) => {
    const items = [];
    for (let v = 0; v <= max; v++) {
      items.push({ label: String(v), type: 'radio', checked: cur === v, enabled: v <= top, click: () => set(v) });
    }
    return items;
  };
  return Menu.buildFromTemplate([
    { label: visible ? '隐藏鱼缸' : '显示鱼缸', accelerator: 'CommandOrControl+Shift+H', click: toggleVisible },
    { label: '投喂', accelerator: 'CommandOrControl+Shift+F', click: feedAtCursor },
    { type: 'separator' },
    { label: config.paused ? '继续' : '暂停', click: () => update({ paused: !config.paused }) },
    {
      label: '鼠标穿透', type: 'checkbox', checked: config.clickThrough,
      accelerator: 'CommandOrControl+Shift+T',
      click: () => update({ clickThrough: !config.clickThrough }),
    },
    {
      label: '始终置顶', type: 'checkbox', checked: config.alwaysOnTop,
      click: () => update({ alwaysOnTop: !config.alwaysOnTop }),
    },
    {
      label: '盖过全屏应用', type: 'checkbox', checked: config.overFullscreen, enabled: config.alwaysOnTop,
      click: () => update({ overFullscreen: !config.overFullscreen }),
    },
    { type: 'separator' },
    {
      label: '主题',
      submenu: THEMES.map((t) => ({
        label: t.label, type: 'radio', checked: config.theme === t.key,
        click: () => update({ theme: t.key }),
      })),
    },
    {
      label: '亮度',
      submenu: BRIGHTS.map(([v, label]) => ({
        label, type: 'radio', checked: Math.abs(config.bright - v) < 0.01,
        click: () => update({ bright: v }),
      })),
    },
    {
      label: '面板底色',
      submenu: BACKDROPS.map(([v, label]) => ({
        label, type: 'radio', checked: Math.abs(config.backdrop - v) < 0.01,
        click: () => update({ backdrop: v }),
      })),
    },
    {
      label: '辉光', type: 'checkbox', checked: config.bloom > 0,
      click: () => update({ bloom: config.bloom > 0 ? 0 : 1 }),
    },
    {
      label: '昼夜',
      submenu: DAY_MODES.map((d) => ({
        label: d.label, type: 'radio', checked: config.dayMode === d.key,
        click: () => update({ dayMode: d.key }),
      })),
    },
    {
      label: '鱼食种类',
      submenu: SPECIES.foods.map((f) => ({
        label: f.name + '（' + f.note + '）', type: 'radio', checked: config.foodType === f.key,
        click: () => update({ foodType: f.key }),
      })),
    },
    {
      label: '换水（水质 ' + Math.round((1 - runtime.turbidity) * 100) + '%）',
      accelerator: 'CommandOrControl+Shift+W',
      click: changeWater,
    },
    {
      label: '帧率',
      submenu: [60, 30].map((fps) => ({
        label: fps + ' fps', type: 'radio', checked: config.fps === fps,
        click: () => update({ fps }),
      })),
    },
    {
      label: '鱼群数量',
      submenu: [
        ...SPECIES.fish.map((sp, i) => ({
          label: sp.name + '  × ' + config.counts.fish[i],
          submenu: countItems(sp.max, allowedMax(i), config.counts.fish[i], (v) => setFishCount(i, v)),
        })),
        { type: 'separator' },
        {
          label: SPECIES.shrimp.name + '  × ' + config.counts.shrimp,
          submenu: countItems(SPECIES.shrimp.max, SPECIES.shrimp.max, config.counts.shrimp, setShrimpCount),
        },
        { type: 'separator' },
        { label: '恢复默认数量', click: () => update({ counts: defaultCounts() }) },
      ],
    },
    {
      label: '快捷键',
      submenu: [
        { label: '⌘⇧F   在鼠标处投喂', enabled: false },
        { label: '⌘⇧T   切换鼠标穿透', enabled: false },
        { label: '⌘⇧H   显示 / 隐藏鱼缸', enabled: false },
        { type: 'separator' },
        { label: '1-4   切换主题', enabled: false },
        { label: 'F     投喂', enabled: false },
        { label: '空格  暂停 / 继续', enabled: false },
        { label: 'B     辉光开关', enabled: false },
        { label: 'H     面板底色', enabled: false },
        { label: 'N     昼夜模式', enabled: false },
        { label: 'Q     切换鱼食', enabled: false },
        { label: 'W     换水', enabled: false },
        { label: '[ ]   亮度增减', enabled: false },
        { label: 'I     性能面板', enabled: false },
      ],
    },
    { type: 'separator' },
    { label: '开机自启', type: 'checkbox', checked: config.autoLaunch, click: (item) => setAutoLaunch(item.checked) },
    { type: 'separator' },
    {
      label: '退出',
      click: () => {
        quitting = true;
        app.quit();
      },
    },
  ]);
}

function refreshMenu() {
  if (tray) tray.setContextMenu(buildMenu());
}


function registerShortcuts() {
  const shortcuts = [
    ['CommandOrControl+Shift+F', feedAtCursor],
    ['CommandOrControl+Shift+T', () => update({ clickThrough: !config.clickThrough })],
    ['CommandOrControl+Shift+H', toggleVisible],
    ['CommandOrControl+Shift+W', changeWater],
  ];
  for (const [accel, fn] of shortcuts) {
    if (!globalShortcut.register(accel, fn)) console.warn('[tank] 快捷键注册失败:', accel);
  }
}

// ---- 启动 ----

function init() {
  if (app.dock) app.dock.hide();
  loadConfig();
  // 开机自启以配置为准，启动时校准一次系统状态
  if (app.getLoginItemSettings().openAtLogin !== config.autoLaunch) {
    app.setLoginItemSettings({ openAtLogin: config.autoLaunch });
  }
  createWindow();
  tray = new Tray(makeTrayIcon());
  tray.setToolTip('赛博鱼缸');
  tray.setContextMenu(buildMenu());
  registerShortcuts();
  powerMonitor.on('on-battery-power', applyConfig);
  powerMonitor.on('on-ac-power', applyConfig);
}

ipcMain.on('tank:zoom', (_e, deltaY) => zoomWindow(deltaY));
ipcMain.on('tank:drag-start', startDrag);
ipcMain.handle('tank:drag-end', endDrag);
ipcMain.on('tank:ready', applyConfig);
ipcMain.on('tank:context-menu', () => {
  if (win) buildMenu().popup({ window: win });
});
ipcMain.on('tank:hint-shown', () => {
  if (!config.seenHint) {
    config.seenHint = true;
    saveConfig();
  }
});
// 渲染层上报运行时状态（水质等），菜单里的百分比要跟着变
ipcMain.on('tank:runtime', (_e, d) => {
  if (!d) return;
  const before = Math.round((1 - runtime.turbidity) * 100);
  runtime = Object.assign(runtime, d);
  const after = Math.round((1 - runtime.turbidity) * 100);
  if (before !== after) refreshMenu();
});

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) win.showInactive();
  });
  app.on('before-quit', () => {
    quitting = true;
  });
  app.on('will-quit', () => {
    globalShortcut.unregisterAll();
  });
  app.on('window-all-closed', () => {
    app.quit();
  });
  app.whenReady().then(init);
}
