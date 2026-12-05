/**
 * 用 GitHub 的 git-data API 推送代码。
 *
 * 这台机器直连 github.com:443 不通（只有 api.github.com 和 ssh.github.com:443 通），
 * 所以 `git push` 走不了。这个脚本改走 API：先建 blob，再建 tree，再建 commit，最后更新 ref。
 * 建出来的 commit 与本地同名同内容时，SHA 会完全一致，本地和远端就是同一条历史。
 *
 *   node tools/push-via-api.mjs                 推送当前分支
 *   node tools/push-via-api.mjs --dry-run       只看要传什么，不真的推
 *
 * 需要 gh 已经登录：gh auth status
 * 如果你给 gh 补了 admin:public_key 权限并加好了 SSH 公钥，直接用 git push 就够了。
 */
import { execFileSync } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const DRY = process.argv.includes('--dry-run');

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, encoding: 'utf8' }).trim();
}
function api(method, endpoint, body) {
  const out = execFileSync('gh', ['api', '--method', method, endpoint, '--input', '-'], {
    input: body ? JSON.stringify(body) : '',
    encoding: 'utf8',
  });
  return out.trim() ? JSON.parse(out) : null;
}

const branch = git('rev-parse', '--abbrev-ref', 'HEAD');
const commit = git('rev-parse', 'HEAD');
const remote = git('remote', 'get-url', 'origin');
const m = remote.match(/github\.com[:/]([^/]+)\/([^/.]+)/);
if (!m) { console.error('✗ origin 不是 GitHub 仓库：' + remote); process.exit(1); }
const owner = m[1], repo = m[2];

// 远端当前的 commit（空仓库返回 null）
let remoteHead = null;
try {
  const ref = api('GET', `/repos/${owner}/${repo}/git/ref/heads/${branch}`);
  remoteHead = ref.object.sha;
} catch (e) { /* 空仓库 */ }
console.log(`仓库 ${owner}/${repo}  分支 ${branch}`);
console.log(`本地 ${commit}   远端 ${remoteHead || '(空)'}`);

if (remoteHead === commit) { console.log('✓ 远端已经是这个版本了'); process.exit(0); }

// 本地这个 commit 的完整内容
const raw = git('cat-file', 'commit', commit);
const treeSha = raw.match(/^tree ([0-9a-f]+)/m)[1];
const parents = [...raw.matchAll(/^parent ([0-9a-f]+)/gm)].map((x) => x[1]);
const author = raw.match(/^author (.*) <(.*)> (\d+) ([+-]\d+)$/m);
const committer = raw.match(/^committer (.*) <(.*)> (\d+) ([+-]\d+)$/m);
const message = raw.slice(raw.indexOf('\n\n') + 2);
const iso = (epoch, tz) => {
  const off = tz === '+0000' ? 'Z' : tz.slice(0, 3) + ':' + tz.slice(3);
  return new Date(Number(epoch) * 1000).toISOString().replace('Z', '') + off;
};

// 树里的文件
const entries = git('ls-tree', '-r', treeSha).split('\n').filter(Boolean).map((line) => {
  const [meta, path] = line.split('\t');
  const [mode, type, sha] = meta.split(' ');
  return { mode, type, sha, path };
});

// 已经存在的 blob 就不用重传
const known = new Set();
if (remoteHead) {
  const rtree = api('GET', `/repos/${owner}/${repo}/git/trees/${remoteHead}?recursive=1`);
  for (const e of rtree.tree || []) if (e.type === 'blob') known.add(e.sha);
}

const tree = [];
let uploaded = 0;
for (const e of entries) {
  if (!known.has(e.sha)) {
    const content = execFileSync('git', ['cat-file', 'blob', e.sha], { cwd: ROOT, encoding: 'buffer' });
    api('POST', `/repos/${owner}/${repo}/git/blobs`, { content: content.toString('base64'), encoding: 'base64' });
    uploaded++;
  }
  tree.push({ path: e.path, mode: e.mode, type: e.type, sha: e.sha });
}
console.log(`blob：共 ${entries.length} 个，新增 ${uploaded} 个`);

if (DRY) { console.log('（dry-run，未推送）'); process.exit(0); }

const newTree = api('POST', `/repos/${owner}/${repo}/git/trees`, { tree });
const newCommit = api('POST', `/repos/${owner}/${repo}/git/commits`, {
  message,
  tree: newTree.sha,
  parents: remoteHead ? [remoteHead] : parents.slice(0, 1),
  author: { name: author[1], email: author[2], date: iso(author[3], author[4]) },
  committer: { name: committer[1], email: committer[2], date: iso(committer[3], committer[4]) },
});

if (remoteHead) {
  api('PATCH', `/repos/${owner}/${repo}/git/refs/heads/${branch}`, { sha: newCommit.sha, force: false });
} else {
  api('POST', `/repos/${owner}/${repo}/git/refs`, { ref: `refs/heads/${branch}`, sha: newCommit.sha });
}
console.log(`✓ 已推送 ${newCommit.sha}`);
console.log(newCommit.sha === commit
  ? '✓ 与本地 commit 完全一致（SHA 相同）'
  : `! 与本地 commit SHA 不同（本地 ${commit}）——内容一致，但历史哈希对不上，建议 git fetch 后对齐`);
