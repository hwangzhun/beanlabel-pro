#!/usr/bin/env node
// 生成 Go 版独立部署包：前端构建产物 + Go 单二进制，运行时不依赖 Node。
//   node scripts/build-deploy.mjs                        默认交叉编译 linux-amd64（生产服务器）
//   node scripts/build-deploy.mjs --target linux-arm64   其他平台
// 产物结构对齐服务器 /opt/beanlabel：bin/ dist/ public/ data/ logs/ docs/
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const deployDir = path.join(root, 'deploy');
const args = process.argv.slice(2);

const archMap = { x64: 'amd64', arm64: 'arm64', ia32: '386' };

function readTarget() {
  const index = args.indexOf('--target');
  if (index === -1) return { goos: 'linux', goarch: 'amd64' };
  const [goos, goarch] = (args[index + 1] || '').split('-');
  return { goos: goos || 'linux', goarch: archMap[goarch] || goarch || 'amd64' };
}

// 递归清空目录内容（保留目录本身）。
// Windows 下部分安全删除/回收站机制对含大量文件的子目录会整体失败，
// 这里退化为「先删文件、再由深到浅删空目录」，避免打包流程被中断。
async function emptyDir(dir) {
  if (!fs.existsSync(dir)) return;
  try {
    await fsp.rm(dir, { recursive: true, force: true });
    return;
  } catch {
    console.warn('直接删除失败，改为逐条清理...');
  }
  for (const entry of await fsp.readdir(dir, { withFileTypes: true })) {
    const target = path.join(dir, entry.name);
    if (entry.isDirectory()) await emptyDir(target);
    else await fsp.unlink(target).catch((error) => {
      if (error.code !== 'ENOENT') throw error;
    });
  }
}

async function copyDir(src, dest) {
  await fsp.mkdir(dest, { recursive: true });
  for (const entry of await fsp.readdir(src, { withFileTypes: true })) {
    const from = path.join(src, entry.name);
    const to = path.join(dest, entry.name);
    if (entry.isDirectory()) await copyDir(from, to);
    else if (entry.isFile()) await fsp.copyFile(from, to);
  }
}

const DEPLOY_README = `# BeanLabel Pro 部署包

单二进制 Go 后端 + 已构建的前端，运行时不依赖 Node.js。

## 目录

\`\`\`text
bin/beanlabel-server   Go 后端（同时提供 dist/ 前端与 /api）
dist/                  前端构建产物
public/                标签图片等静态资源
data/                  标签数据，首次保存时生成 templates.json
logs/                  combined.log 与 error.log（自动轮转）
docs/                  使用与部署说明
\`\`\`

## 运行

必须在包根目录执行，或用 -root 指定根目录：

\`\`\`bash
PORT=2001 ./bin/beanlabel-server -root .
\`\`\`

访问 http://<服务器IP>:2001 。环境变量：\`PORT\`（默认 2001）、\`LOG_LEVEL\`（默认 info）、\`APP_ROOT\`。

## systemd

\`\`\`ini
[Unit]
Description=BeanLabel Pro
After=network.target

[Service]
Type=simple
WorkingDirectory=/opt/beanlabel
ExecStart=/opt/beanlabel/bin/beanlabel-server -root /opt/beanlabel
Environment=PORT=2001
Restart=always
RestartSec=3

[Install]
WantedBy=multi-user.target
\`\`\`

## 更新

覆盖 \`bin/\`、\`dist/\`、\`public/\` 即可，**不要覆盖 \`data/\`**。覆盖前先备份 \`data/templates.json\`。

前端如需修改 \`VITE_*\` 变量，必须回到完整源码目录重新 \`npm run build\`，构建值会内嵌进产物。
`;

async function main() {
  const distDir = path.join(root, 'dist');
  if (!fs.existsSync(path.join(distDir, 'index.html'))) {
    console.error('错误：未找到前端构建产物，请先执行 npm run build');
    process.exit(1);
  }

  const { goos, goarch } = readTarget();
  const target = `${goos}-${goarch}`;
  const binaryName = goos === 'windows' ? 'beanlabel-server.exe' : 'beanlabel-server';

  console.log('清理旧的 deploy/ 目录...');
  await emptyDir(deployDir);
  await fsp.mkdir(deployDir, { recursive: true });

  // 1. 编译 Go 后端直接落到 deploy/bin/
  console.log(`编译 Go 后端 ${target} -> deploy/bin/${binaryName}`);
  const build = spawnSync(
    process.execPath,
    [
      path.join(root, 'scripts', 'build-backend.mjs'),
      '--target', target,
      '--out', path.join(deployDir, 'bin', binaryName),
    ],
    { cwd: root, stdio: 'inherit' },
  );
  if (build.status !== 0) {
    console.error('错误：Go 后端构建失败');
    process.exit(build.status ?? 1);
  }
  if (goos !== 'windows') await fsp.chmod(path.join(deployDir, 'bin', binaryName), 0o755);

  // 2. 前端产物与静态资源
  console.log('拷贝 dist/ 与 public/ ...');
  await copyDir(distDir, path.join(deployDir, 'dist'));
  const publicDir = path.join(root, 'public');
  if (fs.existsSync(publicDir)) await copyDir(publicDir, path.join(deployDir, 'public'));

  // 3. 运行时目录：data 留空，避免把本机标签数据带上服务器
  await fsp.mkdir(path.join(deployDir, 'data'), { recursive: true });
  await fsp.mkdir(path.join(deployDir, 'logs'), { recursive: true });

  // 4. 配置示例与文档
  const envExample = path.join(root, '.env.example');
  if (fs.existsSync(envExample)) await fsp.copyFile(envExample, path.join(deployDir, '.env.example'));
  const docsDir = path.join(root, 'docs');
  if (fs.existsSync(docsDir)) await copyDir(docsDir, path.join(deployDir, 'docs'));
  await fsp.writeFile(path.join(deployDir, 'README.md'), DEPLOY_README, 'utf8');

  console.log('✅ 部署包构建完成：deploy/');
  console.log(`   目标平台 ${target}，运行时不依赖 Node.js`);
  console.log('   上传整个目录后执行：./bin/beanlabel-server -root .');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
