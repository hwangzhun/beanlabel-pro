import test from 'node:test';
import assert from 'node:assert/strict';
import {
  COUNTRIES,
  getCountriesForVariant,
  isCountryAvailable,
} from '../src/config/countries.ts';

const codes = (variant) => getCountriesForVariant(variant).map(c => c.code);

test('两家店共用同一份国家列表，只有店铺 B 少了「记忆拼配」', () => {
  const storeA = codes('storeA');
  const storeB = codes('storeB');
  assert.deepEqual(storeA, COUNTRIES.map(c => c.code));
  assert.deepEqual(storeB, storeA.filter(code => code !== 'imprint'));
  assert.ok(storeA.includes('imprint'));
  assert.ok(!storeB.includes('imprint'));
});

test('缺省 / 老数据（没有 labelVariant）按店铺 A 处理', () => {
  assert.deepEqual(codes(undefined), codes('storeA'));
  assert.deepEqual(codes(null), codes('storeA'));
});

test('isCountryAvailable：店铺 B 不提供记忆拼配，空值在任何店都合法', () => {
  assert.equal(isCountryAvailable('imprint', 'storeA'), true);
  assert.equal(isCountryAvailable('imprint', 'storeB'), false);
  assert.equal(isCountryAvailable('imprint', undefined), true);
  assert.equal(isCountryAvailable('ethiopia', 'storeB'), true);
  assert.equal(isCountryAvailable('', 'storeB'), true);
});

test('中国台湾与巴布亚新几内亚都能在下拉里选到', () => {
  for (const variant of ['storeA', 'storeB']) {
    assert.ok(codes(variant).includes('china_taiwan'));
    assert.ok(codes(variant).includes('papua_new_guinea'));
  }
});
