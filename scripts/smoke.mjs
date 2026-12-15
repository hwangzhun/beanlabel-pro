// 冒烟测试：验证后端核心 API 链路可用（需后端已启动）。
// 用法：npm run smoke（需先 npm run backend:dev，或后端已在运行）
// 环境变量：SMOKE_API_URL（默认 http://127.0.0.1:18081）、ADMIN_PASSWORD（默认"司马"）
// 可选：SMOKE_RATE_LIMIT=1 时额外验证 AI 限流会返回 429（会消耗真实 AI 额度，默认跳过）

const BASE = process.env.SMOKE_API_URL || 'http://127.0.0.1:18081';
const PASSWORD = process.env.ADMIN_PASSWORD || '司马';

let failures = 0;

function pass(name) {
  console.log(`  ✓ ${name}`);
}

function fail(name, detail) {
  failures += 1;
  console.error(`  ✗ ${name}${detail ? `：${detail}` : ''}`);
}

async function req(method, path, body, token) {
  const headers = {};
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (token) headers.Authorization = `Bearer ${token}`;
  const resp = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  let data = null;
  try { data = await resp.json(); } catch { /* 非 JSON 响应 */ }
  return { status: resp.status, data, headers: resp.headers };
}

async function main() {
  console.log(`冒烟测试目标：${BASE}\n`);

  // 1. 健康检查
  const health = await req('GET', '/api/health');
  if (health.status === 200) pass('GET /api/health 返回 200');
  else fail('GET /api/health', `status=${health.status}`);

  // 2. 错误密码登录应 401
  const badLogin = await req('POST', '/api/auth/login', { password: 'wrong-password' });
  if (badLogin.status === 401) pass('错误密码登录返回 401');
  else fail('错误密码登录', `status=${badLogin.status}`);

  // 3. 正确密码登录应返回 token
  const login = await req('POST', '/api/auth/login', { password: PASSWORD });
  const token = login.data?.token;
  if (login.status === 200 && token) pass('正确密码登录返回 token');
  else fail('正确密码登录', `status=${login.status}`);

  if (token) {
    // 4. 未授权写操作应 401
    const unauth = await req('POST', '/api/templates', { id: 'smoke-unauth' });
    if (unauth.status === 401) pass('未授权写操作返回 401');
    else fail('未授权写操作', `status=${unauth.status}`);

    // 5. 授权写操作应 200
    const testId = `smoke-${Date.now()}`;
    const created = await req('POST', '/api/templates', { id: testId, nameCnPrefix: '冒烟测试' }, token);
    if (created.status === 200) pass('授权创建模板返回 200');
    else fail('授权创建模板', `status=${created.status}`);

    // 6. 读取单个模板
    const get = await req('GET', `/api/templates/${testId}`);
    if (get.status === 200) pass('读取模板返回 200');
    else fail('读取模板', `status=${get.status}`);

    // 7. 授权删除模板
    const del = await req('DELETE', `/api/templates/${testId}`, undefined, token);
    if (del.status === 200) pass('授权删除模板返回 200');
    else fail('授权删除模板', `status=${del.status}`);

    // 8. 打印历史/统计已收紧为需登录
    for (const path of ['/api/print-history', '/api/print-stats']) {
      const unauth = await req('GET', path);
      if (unauth.status === 401) pass(`未登录访问 ${path} 返回 401`);
      else fail(`未登录访问 ${path}`, `status=${unauth.status}`);

      const authed = await req('GET', path, undefined, token);
      if (authed.status === 200) pass(`登录后访问 ${path} 返回 200`);
      else fail(`登录后访问 ${path}`, `status=${authed.status}`);
    }

    // 9. 模板列表必须保持公开：打印台 #/print 免登录依赖它
    const publicList = await req('GET', '/api/templates');
    if (publicList.status === 200) pass('未登录读取模板列表返回 200（打印台依赖）');
    else fail('未登录读取模板列表', `status=${publicList.status}`);

    // 10. 可选：验证 AI 限流真的生效（会消耗真实 AI 额度，需显式开启）
    if (process.env.SMOKE_RATE_LIMIT === '1') {
      let hit429 = false;
      for (let i = 0; i < 15 && !hit429; i += 1) {
        const r = await req('POST', '/api/ai/flavor', { text: '柑橘、花香' }, token);
        if (r.status === 401) {
          fail('AI 限流', '鉴权失效，无法继续验证');
          break;
        }
        if (r.status === 429) {
          hit429 = true;
          if (r.headers.get('retry-after') && r.data?.code) {
            pass(`AI 限流生效（第 ${i + 1} 次触发 429，code=${r.data.code}）`);
          } else {
            fail('AI 限流', '429 缺少 Retry-After 或 code');
          }
        }
      }
      if (!hit429) {
        fail('AI 限流', '连续 15 次调用仍未触发 429（AI_RATE_LIMIT_PER_MIN 可能被调大或已关闭）');
      }
    }
  }

  console.log(failures === 0 ? '\n冒烟测试通过 ✓' : `\n冒烟测试失败：${failures} 项未通过 ✗`);
  process.exit(failures === 0 ? 0 : 1);
}

main().catch((err) => {
  console.error('冒烟测试异常：', err.message);
  process.exit(1);
});
