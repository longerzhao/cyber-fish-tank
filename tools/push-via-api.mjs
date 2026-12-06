/**
 * 用 GitHub 的 git-data API 推送代码。
 *
 * 这台机器直连 github.com:443 不通（只有 api.github.com 和 ssh.github.com:443 通），
 * 所以 `git push` 走不了。这个脚本改走 API：建 blob → 建 tree → 建 commit → 更新 ref。
 * 建出来的 commit 与本地同内容时 SHA 完全一致，本地和远端就是同一条历史。
 *
 *   node tools/push-via-api.mjs            推送当前分支
 *   node tools/push-via-api.mjs --dry-run  只看要传什么，不真推
 *
 * 需要 gh 已登录：gh auth status
 * 若你给 gh 补了 admin:public_key 权限并加好 SSH 公钥，之后直接 git push 就够了。
 */
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
import { readFileSync } from 'node:fs';
import { dirname, resolve, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');
const MB = 64 * 1024 * 1024;

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: MB }).trim();
}
function gitBuf(...args) {
  const input = (args.length && typeof args[args.length - 1] === 'object') ? args.pop() : null;
  return execFileSync('git', args, {
    cwd: ROOT, encoding: 'buffer', maxBuffer: MB,
    ...(input ? { input: Buffer.isBuffer(input.input) ? input.input : Buffer.from(String(input.input)) } : {}),
  });
}
function api(method, endpoint, body) {
  // 网络偶尔会 TLS 超时，重试几次
  let last = null;
  for (let i = 0; i < 5; i++) {
    try {
      const out = execFileSync('gh', ['api', '--method', method, endpoint, '--input', '-'], {
        input: body ? JSON.stringify(body) : '', encoding: 'utf8', maxBuffer: MB,
      });
      return out.trim() ? JSON.parse(out) : null;
    } catch (err) {
      last = err;
      const msg = String(err.stderr || err.message);
      if (!/TLS|timeout|ECONNRESET|502|503/i.test(msg)) throw err;   // 4xx 之类的直接报错
      process.stderr.write(`  (${method} ${endpoint} 第 ${i + 1} 次失败，重试…)\n`);
      execFileSync('sleep', [String(2 + i * 2)]);
    }
  }
  throw last;
}

// GitHub 存提交时用的是本机时区，接口返回的却是 UTC，转回来才对得上
// （Contents API 与 git-data API 的换算还不一样，所以这里给出几个候选，逐个试）
function localStamps(isoUtc) {
  const trueEpoch = Math.floor(Date.parse(isoUtc) / 1000);
  const off = -new Date(trueEpoch * 1000).getTimezoneOffset();
  const sign = off < 0 ? '-' : '+';
  const abs = Math.abs(off);
  const tz = sign + String(Math.floor(abs / 60)).padStart(2, '0') + String(abs % 60).padStart(2, '0');
  return {
    epochs: [trueEpoch, trueEpoch + off * 60],
    tzs: [tz, '+0000'],
  };
}
// 把 epoch + 时区换算成带偏移量的 ISO 串：GitHub 拿到后会还原成同一个瞬间
function isoOf(epoch, tz) {
  const m = /^([+-])(\d{2})(\d{2})$/.exec(tz);
  const offMin = m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3])) : 0;
  const local = new Date((epoch + offMin * 60) * 1000).toISOString().replace(/\.\d{3}Z$/, '');
  return tz === '+0000' ? local + 'Z' : local + tz.slice(0, 3) + ':' + tz.slice(3);
}
function ident(who) { return `${who.name} <${who.email}>`; }

// 用候选的原始字节算 commit SHA
function shaOf(body) {
  const crypto = require('node:crypto');
  return crypto.createHash('sha1').update('commit ' + Buffer.byteLength(body) + '\0').update(body).digest('hex');
}

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
const remote = git('remote', 'get-url', 'origin');
const m = remote.match(/github\.com[:/]([^/]+)\/([^/.]+)/);
if (!m) { console.error('✗ origin 不是 GitHub 仓库：' + remote); process.exit(1); }
const owner = m[1], repo = m[2];

let remoteHead = null;
try { remoteHead = api('GET', `/repos/${owner}/${repo}/git/ref/heads/${branch}`).object.sha; } catch (e) {}
console.log(`仓库 ${owner}/${repo}   分支 ${branch}`);

// ---- 本地当前提交的内容 ----
const localSha = git('rev-parse', 'HEAD');
const raw = git('cat-file', 'commit', localSha);
const treeSha = raw.match(/^tree ([0-9a-f]+)/m)[1];
const author = raw.match(/^author (.*) <(.*)> (\d+) ([+-]\d+)$/m);
const committer = raw.match(/^committer (.*) <(.*)> (\d+) ([+-]\d+)$/m);
const message = raw.slice(raw.indexOf('\n\n') + 2);   // 带结尾换行

// ---- 空仓库：先用 Contents API 建首个提交，再把本地历史接到它后面 ----
if (!remoteHead) {
  console.log('远端是空仓库，先用 Contents API 建首个提交');
  const readme = readFileSync(join(ROOT, 'README.md'));
  const first = api('PUT', `/repos/${owner}/${repo}/contents/README.md`, {
    message: '初始提交：赛博鱼缸', content: readme.toString('base64'), branch,
  });
  const pSha = first.commit.sha;
  const pc = api('GET', `/repos/${owner}/${repo}/git/commits/${pSha}`);
  const stamps = localStamps(pc.author.date);
  // 远端首提交在本地复刻一份（含 README 的 blob）
  const pTree = api('GET', `/repos/${owner}/${repo}/git/trees/${pc.tree.sha}`);
  const pEntries = (pTree.tree || []).filter((e) => e.type === 'blob').map((e) => ({ path: e.path, mode: e.mode, type: e.type, sha: e.sha }));
  const pTreeLocal = git('mktree', pEntries.map((e) => `${e.mode} blob ${e.sha}\t${e.path}`).join('\n'));
  console.log('  远端首提交:', pSha);
  // 逐个候选（epoch / 时区 / 消息尾缀）比对，找到与远端一致的原始写法
  let pMatch = null;
  for (const e of stamps.epochs) {
    for (const tz of stamps.tzs) {
      for (const cand of [pc.message, pc.message + '\n']) {
        const body = `tree ${pTreeLocal}\nauthor ${ident(pc.author)} ${e} ${tz}\ncommitter ${ident(pc.committer)} ${e} ${tz}\n\n${cand}`;
        if (shaOf(body) === pSha) { pMatch = body; break; }
      }
      if (pMatch) break;
    }
    if (pMatch) break;
  }
  if (!pMatch) { console.error('✗ 无法在本地复刻远端首提交'); process.exit(1); }
  const pObj = gitBuf('hash-object', '-t', 'commit', '-w', '--stdin', { input: pMatch }).toString().trim();
  console.log('  本地复刻:', pObj, pObj === pSha ? '✓' : '✗');
  remoteHead = pSha;
  // 本地 HEAD 改成"以首提交为父"
  const newBody = `tree ${treeSha}\nparent ${pSha}\nauthor ${author[1]} <${author[2]}> ${author[3]} ${author[4]}\ncommitter ${committer[1]} <${committer[2]}> ${committer[3]} ${committer[4]}\n\n${message}`;
  const newSha = gitBuf('hash-object', '-t', 'commit', '-w', '--stdin', { input: newBody }).toString().trim();
  git('update-ref', 'refs/heads/' + branch, newSha);
  console.log('  本地新 HEAD:', newSha);
}

// ---- 上传 blob、建树、建 commit ----
const headSha = git('rev-parse', 'HEAD');
const headRaw = git('cat-file', 'commit', headSha);
const headTree = headRaw.match(/^tree ([0-9a-f]+)/m)[1];
const a = headRaw.match(/^author (.*) <(.*)> (\d+) ([+-]\d+)$/m);
const c = headRaw.match(/^committer (.*) <(.*)> (\d+) ([+-]\d+)$/m);
const msg = headRaw.slice(headRaw.indexOf('\n\n') + 2);

const entries = git('ls-tree', '-r', headTree).split('\n').filter(Boolean).map((line) => {
  const [meta, path] = line.split('\t');
  const [mode, type, sha] = meta.split(' ');
  return { path, mode, type, sha };
});

const known = new Set();
try {
  const rt = api('GET', `/repos/${owner}/${repo}/git/trees/${remoteHead}?recursive=1`);
  for (const e of rt.tree || []) if (e.type === 'blob') known.add(e.sha);
} catch (e) {}

let uploaded = 0;
for (const e of entries) {
  if (known.has(e.sha)) continue;
  const content = gitBuf('cat-file', 'blob', e.sha);
  api('POST', `/repos/${owner}/${repo}/git/blobs`, { content: content.toString('base64'), encoding: 'base64' });
  uploaded++;
}
console.log(`blob：共 ${entries.length} 个，新增 ${uploaded} 个`);

const newTree = api('POST', `/repos/${owner}/${repo}/git/trees`, {
  tree: entries.map((e) => ({ path: e.path, mode: e.mode, type: e.type, sha: e.sha })),
});
console.log('树:', newTree.sha, newTree.sha === headTree ? '✓ 与本地一致' : '（与本地不同）');

if (DRY) { console.log('（dry-run，未推送）'); process.exit(0); }

const remoteCommit = api('POST', `/repos/${owner}/${repo}/git/commits`, {
  message: msg, tree: newTree.sha, parents: [remoteHead],
  author: { name: a[1], email: a[2], date: isoOf(Number(a[3]), a[4]) },
  committer: { name: c[1], email: c[2], date: isoOf(Number(c[3]), c[4]) },
});

// 在本地复刻这个提交（含远端可能做的消息尾缀调整）
let localObj = null;
for (const cand of [msg, msg.replace(/\n$/, ''), msg + '\n']) {
  const body = `tree ${newTree.sha}\nparent ${remoteHead}\nauthor ${a[1]} <${a[2]}> ${a[3]} ${a[4]}\ncommitter ${c[1]} <${c[2]}> ${c[3]} ${c[4]}\n\n${cand}`;
  if (shaOf(body) === remoteCommit.sha) { localObj = body; break; }
}
if (!localObj) {
  console.log(`! 远端提交 ${remoteCommit.sha} 未能本地复刻，先不更新本地分支`);
} else {
  const obj = gitBuf('hash-object', '-t', 'commit', '-w', '--stdin', { input: localObj }).toString().trim();
  git('update-ref', 'refs/heads/' + branch, obj);
}

api('PATCH', `/repos/${owner}/${repo}/git/refs/heads/${branch}`, { sha: remoteCommit.sha, force: false });
console.log('✓ 已推送', remoteCommit.sha);
console.log(localObj ? '✓ 本地分支已对齐' : '! 本地与远端 SHA 不同，需要手动 reconcile');
