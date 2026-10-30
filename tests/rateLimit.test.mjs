import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRetryAfter, cooldownHint } from '../src/utils/rateLimit.ts';

test('numeric Retry-After is parsed as seconds', () => {
  assert.equal(parseRetryAfter('6'), 6);
  assert.equal(parseRetryAfter(' 12 '), 12);
  // 服务端不会返回 0，但真出现时按「至少 1 秒」处理，避免立刻重试打回原处。
  assert.equal(parseRetryAfter('0'), 1);
});

test('HTTP-date Retry-After is converted to remaining seconds', () => {
  const now = Date.parse('2026-10-29T10:00:00Z');
  assert.equal(parseRetryAfter('Thu, 29 Oct 2026 10:00:30 GMT', now), 30);
  assert.equal(parseRetryAfter('Thu, 29 Oct 2026 10:01:00 GMT', now), 60);
  // 已过期的绝对时间取最小值 1。
  assert.equal(parseRetryAfter('Thu, 29 Oct 2026 09:00:00 GMT', now), 1);
});

test('unparseable or missing values yield undefined', () => {
  assert.equal(parseRetryAfter(null), undefined);
  assert.equal(parseRetryAfter(undefined), undefined);
  assert.equal(parseRetryAfter(''), undefined);
  assert.equal(parseRetryAfter('   '), undefined);
  assert.equal(parseRetryAfter('abc'), undefined);
});

test('cooldownHint scales by magnitude', () => {
  assert.equal(cooldownHint(6), '请 6 秒后再试');
  assert.equal(cooldownHint(1.2), '请 2 秒后再试');
  assert.equal(cooldownHint(59), '请 59 秒后再试');
  assert.equal(cooldownHint(60), '请约 1 分钟后再试');
  assert.equal(cooldownHint(61), '请约 2 分钟后再试');
  assert.equal(cooldownHint(3600), '请约 1 小时后再试');
  assert.equal(cooldownHint(0), '请稍后再试');
  assert.equal(cooldownHint(Number.NaN), '请稍后再试');
});
