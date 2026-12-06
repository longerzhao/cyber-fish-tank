// 几个模块都要用的小工具
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});

  const TAU = Math.PI * 2;
  const WHITE = [1, 1, 1];

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function wrap(a) {
    while (a > Math.PI) a -= TAU;
    while (a < -Math.PI) a += TAU;
    return a;
  }
  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }
  function byZ(a, b) {
    return a.z - b.z;
  }
  // 圆角矩形轮廓，写进 buf，返回点数
  function roundRectInto(buf, x, y, w, h, r, segs) {
    const cx = [x + w - r, x + w - r, x + r, x + r];
    const cy = [y + r, y + h - r, y + h - r, y + r];
    const a0 = [-Math.PI / 2, 0, Math.PI / 2, Math.PI];
    let n = 0;
    for (let k = 0; k < 4; k++) {
      for (let i = 0; i <= segs; i++) {
        const a = a0[k] + (i / segs) * (Math.PI / 2);
        buf[n++] = cx[k] + Math.cos(a) * r;
        buf[n++] = cy[k] + Math.sin(a) * r;
      }
    }
    return n / 2;
  }

  // species.js 既可能挂在 window 上（浏览器），也可能挂在 globalThis 上（node 端测试）
  const SPECIES_DEF = (typeof globalThis !== 'undefined' && globalThis.CyberTankSpecies)
    || (global && global.CyberTankSpecies) || null;

  CT.Util = { TAU, WHITE, mulberry32, wrap, clamp, byZ, roundRectInto };
  CT.SPECIES_DEF = SPECIES_DEF;
})(window);
