// 昼夜：按本地时间算出天黑程度，供画面整体调色与夜晚发光用。
(function (global) {
  'use strict';
  const CT = (global.CyberTank = global.CyberTank || {});

  // 以 6:00 日出、12:00 正午、18:00 日落为基准的正弦曲线：
  // sun > 0 是白天，sun < 0 是夜里，夜里越靠近午夜越黑。
  function dayNight(date) {
    const d = date || new Date();
    const h = d.getHours() + d.getMinutes() / 60 + d.getSeconds() / 3600;
    const sun = Math.sin((h - 6) / 12 * Math.PI);
    let night = Math.max(0, -sun) * 1.15;
    if (night > 1) night = 1;
    // 日出日落前后天光偏暖
    const warm = Math.max(0, 1 - Math.abs(sun) / 0.32);
    return { hour: h, sun: sun, night: night, warm: warm };
  }

  // 昼夜模式：system 跟随系统时间 / bright 常亮 / cycle 缓慢呼吸
  function dayState(mode, date) {
    const d = date || new Date();
    if (mode === 'bright') return { hour: 12, sun: 1, night: 0, warm: 0 };
    if (mode === 'cycle') {
      const p = ((d.getTime() / 1000) % 180) / 180;
      const night = 0.5 - 0.5 * Math.cos(p * Math.PI * 2);
      return { hour: 12, sun: 1 - night, night: night, warm: 0 };
    }
    return dayNight(d);
  }

  CT.dayNight = dayNight;
  CT.dayState = dayState;
})(window);
