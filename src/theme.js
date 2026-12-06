(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});

  function hex(h) {
    const n = parseInt(h.slice(1), 16);
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  const DEFS = {
    cyber: {
      label: '赛博青 / 品红',
      fish: ['#19f0ff', '#ff2fd0', '#8a6bff'],
      plant: ['#1dffb4', '#0fb890'],
      frame: '#19f0ff',
      accent: '#ff2fd0',
      water: '#1a9cff',
      food: '#ffb454',
      coral: '#ff5fa2',
      tint: '#020714',
      eye: '#ffcf6b',
      soil: '#d0762f',
      shrimp: '#0e9e93',
    },
    amber: {
      label: '琥珀终端',
      fish: ['#ffb300', '#ff7b1c', '#ffd76a'],
      plant: ['#ff9a2e', '#b8641a'],
      frame: '#ffb300',
      accent: '#ff5a1f',
      water: '#ff8a1e',
      food: '#ffd166',
      coral: '#ff8a5c',
      tint: '#0d0702',
      eye: '#bdf0ff',
      soil: '#cf6320',
      shrimp: '#16a89a',
    },
    matrix: {
      label: '矩阵绿',
      fish: ['#3dff1f', '#00ff95', '#b8ff2e'],
      plant: ['#22ff70', '#0d8a3a'],
      frame: '#3dff1f',
      accent: '#c8ff2e',
      water: '#19c95a',
      food: '#c9ff5c',
      coral: '#00ffb0',
      tint: '#020d05',
      eye: '#ff5fd2',
      soil: '#b8992a',
      shrimp: '#19c793',
    },
    ice: {
      label: '冰蓝',
      fish: ['#b4e9ff', '#62bcff', '#ffffff'],
      plant: ['#7fd6ff', '#3f8fff'],
      frame: '#b4e9ff',
      accent: '#62bcff',
      water: '#4aa8ff',
      food: '#bfe6ff',
      coral: '#7fd6ff',
      tint: '#030a14',
      eye: '#ffcf6b',
      soil: '#6f9fc4',
      shrimp: '#2bb0c9',
    },
  };

  function lerpColor(a, b, k) {
    return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
  }

  // 深拷贝一份主题颜色，作为过渡动画的起点与终点
  CT.makePalette = function (theme) {
    return {
      key: theme.key,
      fish: theme.fish.map((c) => c.slice()),
      plant: theme.plant.map((c) => c.slice()),
      frame: theme.frame.slice(),
      accent: theme.accent.slice(),
      water: theme.water.slice(),
      food: theme.food.slice(),
      coral: theme.coral.slice(),
      tint: theme.tint.slice(),
      eye: theme.eye.slice(),
      soil: theme.soil.slice(),
      shrimp: theme.shrimp.slice(),
    };
  };

  function cloneTheme(theme) {
    return {
      key: theme.key, label: theme.label,
      fish: theme.fish.map((c) => c.slice()),
      plant: theme.plant.map((c) => c.slice()),
      frame: theme.frame.slice(),
      accent: theme.accent.slice(),
      water: theme.water.slice(),
      food: theme.food.slice(),
      coral: theme.coral.slice(),
      tint: theme.tint.slice(),
      eye: theme.eye.slice(),
      soil: theme.soil.slice(),
      shrimp: theme.shrimp.slice(),
    };
  }

  // 夜里：整体压暗并往深蓝里偏，只留一点本色
  const NIGHT = [0.05, 0.10, 0.26];
  function nightColor(c) {
    return [c[0] * 0.34 + NIGHT[0], c[1] * 0.44 + NIGHT[1], c[2] * 0.66 + NIGHT[2]];
  }

  // 夜晚调色：k = 0 白天，1 深夜
  CT.nightMix = function (theme, k) {
    k = Math.min(1, Math.max(0, k || 0));
    if (k <= 0.001) return theme;
    const out = cloneTheme(theme);
    const mixAll = function (list) {
      for (let i = 0; i < list.length; i++) list[i] = lerpColor(list[i], nightColor(list[i]), k);
    };
    mixAll(out.fish);
    mixAll(out.plant);
    ['frame', 'accent', 'water', 'food', 'coral', 'tint', 'eye', 'soil', 'shrimp'].forEach(function (name) {
      out[name] = lerpColor(out[name], nightColor(out[name]), k);
    });
    return out;
  };

  // 日出日落：往暖色偏一点
  CT.warmMix = function (theme, k) {
    k = Math.min(1, Math.max(0, k || 0)) * 0.4;
    if (k <= 0.001) return theme;
    const out = cloneTheme(theme);
    const warm = [1.0, 0.55, 0.22];
    const mixAll = function (list) {
      for (let i = 0; i < list.length; i++) list[i] = lerpColor(list[i], warm, k);
    };
    mixAll(out.fish);
    mixAll(out.plant);
    ['frame', 'accent', 'water', 'food', 'coral', 'tint', 'eye', 'soil', 'shrimp'].forEach(function (name) {
      out[name] = lerpColor(out[name], warm, k);
    });
    return out;
  };

  // 水浑：底色发黄发闷，其余颜色压暗一点
  CT.murkMix = function (theme, k) {
    k = Math.min(1, Math.max(0, k || 0));
    if (k <= 0.001) return theme;
    const out = cloneTheme(theme);
    const murky = [0.21, 0.19, 0.10];
    out.water = lerpColor(out.water, murky, k * 0.8);
    const dim = function (list) {
      for (let i = 0; i < list.length; i++) {
        list[i] = [list[i][0] * (1 - 0.26 * k), list[i][1] * (1 - 0.26 * k), list[i][2] * (1 - 0.26 * k)];
      }
    };
    dim(out.fish);
    dim(out.plant);
    ['frame', 'accent', 'water', 'food', 'coral', 'tint', 'eye', 'soil', 'shrimp'].forEach(function (name) {
      const c = out[name];
      out[name] = [c[0] * (1 - 0.26 * k), c[1] * (1 - 0.26 * k), c[2] * (1 - 0.26 * k)];
    });
    return out;
  };

  CT.lerpPalette = function (cur, target, k) {
    const out = { key: target.key, fish: [], plant: [] };
    for (let i = 0; i < cur.fish.length; i++) out.fish.push(lerpColor(cur.fish[i], target.fish[i], k));
    for (let i = 0; i < cur.plant.length; i++) out.plant.push(lerpColor(cur.plant[i], target.plant[i], k));
    ['frame', 'accent', 'water', 'food', 'coral', 'tint', 'eye', 'soil', 'shrimp'].forEach(function (name) {
      out[name] = lerpColor(cur[name], target[name], k);
    });
    return out;
  };

  CT.THEMES = {};
  CT.THEME_ORDER = [];
  Object.keys(DEFS).forEach(function (key) {
    const d = DEFS[key];
    CT.THEMES[key] = {
      key: key,
      label: d.label,
      fish: d.fish.map(hex),
      plant: d.plant.map(hex),
      frame: hex(d.frame),
      accent: hex(d.accent),
      water: hex(d.water),
      food: hex(d.food),
      coral: hex(d.coral),
      tint: hex(d.tint),
      eye: hex(d.eye),
      soil: hex(d.soil),
      shrimp: hex(d.shrimp),
    };
    CT.THEME_ORDER.push(key);
  });
})(window);
