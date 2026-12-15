#!/usr/bin/env node
// 构建 Go 后端。
//   node scripts/build-backend.mjs                     构建当前平台产物到 backend/bin/
//   node scripts/build-backend.mjs --target linux-amd64 交叉编译（服务器部署）
//   node scripts/build-backend.mjs --out <path>        指定产物路径（部署打包使用）
//   node scripts/build-backend.mjs --run               构建后立即从项目根目录启动
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync } from 'node:fs';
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

// 开发期后端默认端口，与 vite.config.ts 的 DEFAULT_BACKEND_PORT 保持一致。
// Windows 上 2000/2001 常被 Hyper-V / WSL2 / Docker 成段预留，bind 直接报 10013（EACCES），
// 所以开发默认改用 18081。生产二进制不经过本脚本，端口仍由 PORT 或 config.go 的 2001 决定。
const DEFAULT_DEV_PORT = '18081';

// 读取 .env / .env.local 里的 PORT。后端 config.go 的优先级是
// 系统环境变量 > .env 文件 > 默认值，这里保持一致，避免脚本覆盖用户在 .env 中写的端口。
function dotEnvPort() {
  for (const name of ['.env', '.env.local']) {
    const file = path.join(root, name);
    if (!existsSync(file)) continue;
    const line = readFileSync(file, 'utf8')
      .split(/\r?\n/)
      .find((item) => /^\s*PORT\s*=/.test(item));
    if (line) return line.slice(line.indexOf('=') + 1).trim().replace(/^["']|["']$/g, '');
  }
  return '';
}

if (args.includes('--run')) {
  const port = process.env.PORT || dotEnvPort() || DEFAULT_DEV_PORT;
  console.log(`启动后端 PORT=${port}`);
  const run = spawnSync(output, ['-root', root], {
    cwd: root,
    stdio: 'inherit',
    env: { ...process.env, PORT: port },
  });
  process.exit(run.status ?? 0);
}
