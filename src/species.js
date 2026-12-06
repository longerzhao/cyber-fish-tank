// 鱼种、虾与鱼食的名单：显示名、默认数量、单个上限、口味。
// 渲染层（sim.js 负责增减鱼群）与外壳层（托盘菜单负责读写）共用这一份，避免两边各记一套数字。
// 鱼的体型参数（体长、速度等）在 fish.js 里，这里只放"给人看的"和"影响行为"的部分。
(function (root, factory) {
  const def = factory();
  if (typeof module === 'object' && module.exports) module.exports = def;
  root.CyberTankSpecies = def;   // 渲染层与 node 端测试都能取到
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  return {
    fish: [
      { name: '中型灯鱼', count: 9, max: 20, diet: 'flake' },
      { name: '小型灯鱼', count: 12, max: 20, diet: 'flake' },
      { name: '细长鱼', count: 3, max: 10, diet: 'pellet' },
      { name: '迷你鱼', count: 12, max: 20, diet: 'worm' },
      { name: '圆肚鱼', count: 8, max: 20, diet: 'pellet' },
      { name: '大型细长鱼', count: 2, max: 8, diet: 'pellet' },
    ],
    shrimp: { name: '黑壳虾', count: 2, max: 12 },
    // 所有鱼合计的上限：再多就超绘制预算、帧率也扛不住
    maxFish: 90,
    // 鱼食：size 是颗粒大小，sink 是下沉快慢，nutrition 是营养（决定吃完涨多少饱食度）
    foods: [
      { key: 'flake', name: '薄片', color: [1.0, 0.78, 0.46], size: 1.0, sink: 0.5, nutrition: 1.0, life: 26, note: '飘得慢，通用口粮' },
      { key: 'pellet', name: '颗粒', color: [0.88, 0.52, 0.22], size: 0.72, sink: 2.0, nutrition: 1.35, life: 34, note: '沉得快，管饱' },
      { key: 'worm', name: '红虫', color: [0.78, 0.22, 0.28], size: 0.86, sink: 1.2, nutrition: 1.7, life: 40, note: '营养高，小鱼最爱' },
    ],
    defaultFood: 'flake',
  };
});
