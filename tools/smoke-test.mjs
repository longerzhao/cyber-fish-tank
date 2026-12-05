/**
 * 冒烟测试：不依赖浏览器和 WebGL，直接跑模拟层，验证核心行为不会退化。
 *   node tools/smoke-test.mjs      （或 npm test）
 */
import { createRequire } from 'node:module';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(import.meta.url);

global.window = {};
require(join(ROOT, 'src/species.js'));
require(join(ROOT, 'src/theme.js'));
require(join(ROOT, 'src/util.js'));
require(join(ROOT, 'src/fish.js'));
require(join(ROOT, 'src/shrimp.js'));
require(join(ROOT, 'src/decor.js'));
require(join(ROOT, 'src/env.js'));
require(join(ROOT, 'src/sim.js'));

let pass = 0, fail = 0;
function ok(cond, msg) {
  if (cond) { pass++; console.log('  ✓ ' + msg); }
  else { fail++; console.log('  ✗ ' + msg); }
}
function section(t) { console.log('\n' + t); }

const CT = global.window.CyberTank;
const RECT = { x: 0, y: 0, w: 3200, h: 2000 };

function newSim(rect = RECT, dpr = 2) {
  const sim = CT.createSim();
  sim.setRect(rect, dpr);
  return sim;
}

// ---- 1. 基本结构 ----
section('基本结构');
const sim = newSim();
ok(CT.THEMES && CT.THEME_ORDER.length === 4, '四套主题都在');
ok(sim.fish.length === sim.species.reduce((a, s) => a + s.count, 0), '鱼的数量等于各鱼种默认数量之和');
ok(sim.shrimps.length === sim.counts.shrimp && sim.shrimps.length === 2, `黑壳虾默认 ${sim.shrimps.length} 只`);
ok(sim.species.every((s) => s.name && s.max > 0), '每个鱼种都有名字和上限');
ok(sim.plants.length === 12 && sim.rocks.length === 3, '水草与礁石就位');
ok(typeof sim.plantPoint === 'function', '水草坐标函数可用');

// ---- 2. 数量增减 ----
section('数量增减');
const c1 = sim.setCounts({ fish: [20, 20, 10, 20, 20, 8], shrimp: 12 });
const total = c1.fish.reduce((a, b) => a + b, 0);
ok(total <= sim.maxFish, `合计 ${total} 不超过上限 ${sim.maxFish}`);
ok(c1.shrimp === 12, '虾可以加到 12 只');
const per = {};
for (const f of sim.fish) per[f.sp.name] = (per[f.sp.name] || 0) + 1;
ok(sim.species.every((s, i) => per[s.name] === c1.fish[i]), '各鱼种数量与设定一致');
const keep = sim.fish[0];
sim.setCounts({ fish: [20, 20, 10, 20, 20, 8], shrimp: 12 });
ok(sim.fish.includes(keep), '改数量时已存在的鱼不会被重建');
const c2 = sim.setCounts({ fish: [0, 0, 0, 0, 0, 0], shrimp: 0 });
ok(sim.fish.length === 0 && sim.active === 0 && sim.shrimps.length === 0, '全部清零不会崩');
ok(JSON.stringify(sim.setCounts({ fish: ['x', -3, 999, NaN, 2.6, 1], shrimp: 99 })) ===
  JSON.stringify({ fish: [0, 0, 10, 0, 3, 1], shrimp: 12 }), '非法输入被夹到合法范围');
sim.setCounts({ fish: [9, 12, 3, 12, 8, 2], shrimp: 2 });

// ---- 3. 长时间运行不出错 ----
section('长时间运行');
let threw = null;
try {
  for (let i = 0; i < 60 * 120; i++) sim.update(1 / 60);   // 2 分钟
} catch (e) { threw = e; }
ok(!threw, '模拟 2 分钟不抛异常' + (threw ? '：' + threw.message : ''));

let out = 0;
for (const f of sim.fish) {
  if (f.x < sim.rect.x - 1 || f.x > sim.rect.x + sim.rect.w + 1) out++;
  if (f.y < sim.top - 1 || f.y > sim.ground + 1) out++;
}
ok(out === 0, '鱼都在缸内');
let outS = 0;
for (const s of sim.shrimps) {
  if (s.u < -0.05 || s.u > 1.05) outS++;
}
ok(outS === 0, '虾都在缸内');

// ---- 4. 虾会爬水草 ----
section('黑壳虾爬水草');
const sim2 = newSim();
let climbed = false;
for (let i = 0; i < 60 * 900 && !climbed; i++) {   // 15 分钟
  sim2.update(1 / 60);
  if (sim2.shrimps.some((s) => s.mode === 'up' || s.mode === 'rest')) climbed = true;
}
ok(climbed, '15 分钟内虾会爬到水草上');
const p = sim2.plants[4];
const pt = sim2.plantPoint(p, 0.5, sim2.time);
ok(pt.y < sim2.soilY(pt.x) - 10, '水草中段的坐标在泥面之上');

// ---- 5. 小缸按比例出鱼 ----
section('窗口缩放');
const small = newSim({ x: 0, y: 0, w: 900, h: 560 }, 1);
ok(small.active === small.fish.length, '参考尺寸下所有鱼都出场');
const tiny = newSim({ x: 0, y: 0, w: 450, h: 280 }, 1);
ok(tiny.active < tiny.fish.length, '小窗口只出一部分鱼');
const kinds = new Set();
for (let i = 0; i < tiny.active; i++) kinds.add(tiny.fish[i].sp.name);
ok(kinds.size > 1, '小窗口里各鱼种按比例出现，不是整种被砍掉');

// ---- 结果 ----
console.log(`\n${fail ? '✗' : '✓'} 通过 ${pass} 项，失败 ${fail} 项`);
process.exit(fail ? 1 : 0);
