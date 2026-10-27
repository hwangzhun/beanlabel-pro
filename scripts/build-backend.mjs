#!/usr/bin/env node
// 构建 Go 后端。
//   node scripts/build-backend.mjs                     构建当前平台产物到 backend/bin/
//   node scripts/build-backend.mjs --target linux-amd64 交叉编译（服务器部署）
//   node scripts/build-backend.mjs --out <path>        指定产物路径（部署打包使用）
//   node scripts/build-backend.mjs --run               构建后立即从项目根目录启动
import { spawnSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const backendDir = path.join(root, 'backend');
const outDir = path.join(backendDir, 'bin');
const args = process.argv.slice(2);

function resolveGo() {
  const exe = process.platform === 'win32' ? 'go.exe' : 'go';
  const candidates = [
    process.env.GO_BIN,
    'go',
    path.join(os.homedir(), 'tools', 'go', 'bin', exe),
    path.join(os.homedir(), '.workbuddy', 'binaries', 'go', 'bin', exe),
    '/usr/local/go/bin/go',
    'C:\\Program Files\\Go\\bin\\go.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    const probe = spawnSync(candidate, ['version'], { encoding: 'utf8' });
    if (probe.status === 0) return { bin: candidate, version: probe.stdout.trim() };
  }
  return null;
}

const archMap = { x64: 'amd64', arm64: 'arm64', ia32: '386' };

function readTarget() {
  const index = args.indexOf('--target');
  if (index === -1) {
    const goos = process.platform === 'win32' ? 'windows' : process.platform;
    return { goos, goarch: archMap[process.arch] || process.arch };
  }
  const raw = args[index + 1] || '';
  const [goos, goarch] = raw.split('-');
  return { goos: goos || 'linux', goarch: archMap[goarch] || goarch || 'amd64' };
}

const go = resolveGo();
if (!go) {
  console.error('未找到 Go 工具链。请安装 Go 1.22+ 或设置 GO_BIN 指向 go 可执行文件。');
  process.exit(1);
}

function readOut() {
  const index = args.indexOf('--out');
  if (index === -1 || !args[index + 1]) return null;
  return path.resolve(root, args[index + 1]);
}

const { goos, goarch } = readTarget();
const binaryName = goos === 'windows' ? 'beanlabel-server.exe' : 'beanlabel-server';
const output = readOut() || path.join(outDir, binaryName);

mkdirSync(path.dirname(output), { recursive: true });
console.log(`使用 ${go.version} 构建 ${goos}/${goarch} -> ${path.relative(root, output)}`);

const build = spawnSync(
  go.bin,
  ['build', '-trimpath', '-ldflags', '-s -w', '-o', output, './cmd/server'],
  { cwd: backendDir, stdio: 'inherit', env: { ...process.env, GOOS: goos, GOARCH: goarch, CGO_ENABLED: '0' } },
);

if (build.status !== 0) process.exit(build.status ?? 1);
console.log('构建完成');

if (args.includes('--run')) {
  const run = spawnSync(output, ['-root', root], { cwd: root, stdio: 'inherit', env: process.env });
  process.exit(run.status ?? 0);
}
