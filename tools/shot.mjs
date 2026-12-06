/**
 * 截图与验收工具（开发期用，不进打包产物）
 *
 *   node tools/shot.mjs app       [--target dev|packaged]   整缸截图
 *   node tools/shot.mjs feed      [--target dev|packaged]   投喂抓拍
 *   node tools/shot.mjs themes    [--target dev|packaged]   四主题各一张
 *   node tools/shot.mjs specimen  [--theme cyber] [--shrimp] [--climb] [--plant N]
 *   node tools/shot.mjs composite [--light|--dark]          桌面合成预览图
 *   node tools/shot.mjs stats     [--target dev|packaged]   状态自检（fps/quads/鱼虾数）
 *   node tools/shot.mjs night     [--target dev|packaged]   夜晚画面（强制天黑后截图）
 *
 * app / feed / themes / stats 需要应用带调试端口在跑：
 *   开发版： ./node_modules/.bin/electron . --remote-debugging-port=9335
 *   打包版： ./dist/mac-arm64/CyberFishTank.app/Contents/MacOS/CyberFishTank --remote-debugging-port=9337
 */
import { spawn } from 'node:child_process';
import { writeFileSync, mkdirSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SHOTS = join(ROOT, 'shots');
const TMP = join(SHOTS, 'tmp');
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const TARGETS = { dev: 9335, packaged: 9337 };

const args = process.argv.slice(2);
const action = args[0] || 'app';
const opt = (name, def) => {
  const i = args.indexOf('--' + name);
  return i >= 0 && args[i + 1] ? args[i + 1] : def;
};
const flag = (name) => args.includes('--' + name);
const target = opt('target', 'packaged');
const outDir = opt('out', SHOTS);

mkdirSync(TMP, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// ---- 极简 CDP 客户端 ----
async function connect(port) {
  let url = null;
  for (let i = 0; i < 60 && !url; i++) {
    try {
      const list = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
      const page = list.find((t) => t.type === 'page');
      if (page) url = page.webSocketDebuggerUrl;
    } catch {}
    if (!url) await sleep(200);
  }
  if (!url) {
    console.error(`✗ 127.0.0.1:${port} 连不上，应用没在跑？`);
    console.error('  开发版： ./node_modules/.bin/electron . --remote-debugging-port=9335');
    console.error('  打包版： ./dist/mac-arm64/CyberFishTank.app/Contents/MacOS/CyberFishTank --remote-debugging-port=9337');
    process.exit(1);
  }
  const ws = new WebSocket(url);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  let id = 0;
  const pending = new Map();
  const logs = [];
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); return; }
    if (m.method === 'Runtime.exceptionThrown') {
      const d = m.params.exceptionDetails;
      const st = (d.stackTrace && d.stackTrace.callFrames || []).slice(0, 4)
        .map((f) => `${f.functionName || '(匿名)'}@${(f.url || '').split('/').pop()}:${f.lineNumber}`).join(' ← ');
      logs.push('[exception] ' + (d.exception?.description || d.text) + '  @ ' + st);
    }
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') logs.push('[console.error] ' + m.params.args.map((a) => a.value ?? a.description).join(' '));
  };
  const send = (method, params = {}) => new Promise((res) => { const i = ++id; pending.set(i, res); ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async (e) => (await send('Runtime.evaluate', { expression: e, returnByValue: true })).result?.result?.value;
  const shot = async (file, clip) => {
    const p = { format: 'png' };
    if (clip) p.clip = clip;
    const r = await send('Page.captureScreenshot', p);
    writeFileSync(file, Buffer.from(r.result.data, 'base64'));
    console.log('  →', file.replace(ROOT + '/', ''));
  };
  await send('Runtime.enable');
  await send('Page.enable');
  return { ws, send, ev, shot, logs };
}

// ---- 标本页：自己开无头 Chrome ----
async function specimen() {
  const theme = opt('theme', 'cyber');
  const dest = opt('out', TMP);          // 标本图默认进 shots/tmp，不污染正式预览图
  mkdirSync(dest, { recursive: true });
  const port = 9340;
  const chrome = spawn(CHROME, [
    '--headless=new', `--user-data-dir=/tmp/cyber-tank-chrome-spec-${Date.now()}`, '--hide-scrollbars',
    '--window-size=1600,1000', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist',
    `--remote-debugging-port=${port}`, 'about:blank',
  ], { stdio: 'ignore' });
  const cdp = await connect(port);
  const q = [];
  if (flag('shrimp')) { q.push('shrimp=1'); if (flag('big')) q.push('big=1'); if (flag('climb')) q.push('climb=1'); }
  if (flag('px')) q.push('px=1');
  if (flag('real')) q.push('real=1');
  if (flag('full')) q.push('full=1');
  q.push('plant=' + opt('plant', '4'));
  const tFixed = opt('t', null);
  if (tFixed) q.push('t=' + tFixed);
  const url = `file://${join(ROOT, 'tools', 'specimen.html')}?theme=${theme}&${q.join('&')}`;
  await cdp.send('Page.navigate', { url });
  await sleep(2500);
  const shrimpPos = JSON.parse((await cdp.ev('JSON.stringify(window.specimenShrimpPos || [])')) || '[]');
  const headPos = JSON.parse((await cdp.ev('JSON.stringify(window.specimenHeadPos || [])')) || '[]');
  const tag = opt('tag', theme);
  for (let i = 0; i < shrimpPos.length; i++) {
    const [x, y, L] = shrimpPos[i];
    await cdp.shot(join(dest, `specimen-${tag}-shrimp${i}.png`), {
      x: Math.max(0, x - L * 0.95), y: Math.max(0, y - L * 0.8),
      width: L * 1.9, height: L * 1.55, scale: 3,
    });
  }
  for (let i = 0; i < headPos.length; i++) {
    const [x, y] = headPos[i];
    await cdp.shot(join(dest, `specimen-${tag}-head${i}.png`), {
      x: Math.max(0, x - 55), y: Math.max(0, y - 34), width: 110, height: 68, scale: 5,
    });
  }
  if (!shrimpPos.length) await cdp.shot(join(dest, `specimen-${tag}.png`));
  await cdp.shot(join(dest, `specimen-${tag}-page.png`));   // 整页，用来做重构前后的逐像素比对
  console.log(cdp.logs.join('\n') || '标本页无报错');
  cdp.ws.close();
  chrome.kill();
}

// ---- 桌面合成：把整缸截图垫到模拟桌面上 ----
async function composite() {
  const src = join(TMP, 'page.png');
  if (!existsSync(src)) { console.error('✗ 先跑 node tools/shot.mjs app 生成 shots/tmp/page.png'); process.exit(1); }
  const html = join(ROOT, 'tools', flag('light') ? 'composite-light.html' : 'composite-dark.html');
  const out = join(outDir, flag('light') ? 'preview-bright.png' : 'preview-dark.png');
  try { require('node:fs').unlinkSync(out); } catch (e) {}
  const start = Date.now();
  const chrome = spawn(CHROME, [
    '--headless=new', '--disable-gpu', '--hide-scrollbars', '--window-size=1040,650',
    `--screenshot=${out}`, `file://${html}`,
  ], { stdio: 'ignore' });
  // 图片有 10MB 左右，Chrome 写文件要时间，等久一点再收进程
  for (let i = 0; i < 40; i++) {
    if (existsSync(out) && Date.now() - start > 1500) break;
    await sleep(500);
  }
  chrome.kill();
  console.log('  →', out.replace(ROOT + '/', ''));
}

// ---- 应用侧动作 ----
async function appAction(kind) {
  const cdp = await connect(TARGETS[target]);
  if (kind === 'app') {
    await sleep(1500);
    await cdp.shot(join(TMP, 'page.png'));
    await cdp.shot(join(outDir, 'page.png'));
  } else if (kind === 'feed') {
    await cdp.ev('tank.feed(700, 420); 0');
    await sleep(300);
    await cdp.shot(join(outDir, 'feeding.png'));
  } else if (kind === 'themes') {
    for (const th of ['cyber', 'amber', 'matrix', 'ice']) {
      await cdp.ev(`tank.setTheme("${th}"); 0`);
      await sleep(1500);
      await cdp.shot(join(outDir, `theme-${th}.png`));
    }
    await cdp.ev('tank.setTheme("cyber"); 0');
  } else if (kind === 'night') {
    await cdp.ev('tank.setForcedNight(1); 0');
    await sleep(2000);
    await cdp.shot(join(outDir, 'night.png'));
    await cdp.ev('tank.setForcedNight(null); 0');
  } else if (kind === 'stats') {
    console.log(JSON.stringify(JSON.parse(await cdp.ev('JSON.stringify(tank.stats())')), null, 2));
  }
  if (cdp.logs.length) console.log(cdp.logs.join('\n'));
  cdp.ws.close();
}

if (action === 'specimen') await specimen();
else if (action === 'composite') await composite();
else await appAction(action);
