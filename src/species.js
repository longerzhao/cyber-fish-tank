// 鱼种与虾的名单：显示名、默认数量、单个上限。
// 渲染层（sim.js 负责增减鱼群）与外壳层（托盘菜单负责读写）共用这一份，避免两边各记一套数字。
// 鱼的体型参数（体长、速度等）在 sim.js 里，这里只放"给人看的"部分。
(function (root, factory) {
  const def = factory();
  if (typeof module === 'object' && module.exports) module.exports = def;
  root.CyberTankSpecies = def;   // 渲染层与 node 端测试都能取到
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  return {
    fish: [
      { name: '中型灯鱼', count: 9, max: 20 },
      { name: '小型灯鱼', count: 12, max: 20 },
      { name: '细长鱼', count: 3, max: 10 },
      { name: '迷你鱼', count: 12, max: 20 },
      { name: '圆肚鱼', count: 8, max: 20 },
      { name: '大型细长鱼', count: 2, max: 8 },
    ],
    shrimp: { name: '黑壳虾', count: 2, max: 12 },
    // 所有鱼合计的上限：再多就超绘制预算、帧率也扛不住
    maxFish: 90,
  };
});
