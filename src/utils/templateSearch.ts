import { pinyin } from 'pinyin-pro';
import type { CoffeeBean } from '../types';
import {
  getGroupName,
  normalizeGroup,
  TEMPLATE_GROUPS,
  type TemplateGroup,
  type TemplateGroupFilter,
} from '../config/templateGroups';
import { templateName, templateOrigin } from './templateDisplay';

// 检索命中三类写法：
//   1) 中文原文         —— 「清」→ 清露庄园
//   2) 拼音首字母       —— 「QLZY」/「qlzy」→ 清露庄园
//   3) 全拼（可连写）   —— 「qinglu」/「qingluzhuangyuan」→ 清露庄园
// 索引按标签对象缓存，列表里几百款标签也是逐键毫秒级。

interface SearchIndex {
  /** 小写原文：中英文名、产地、处理法、烘焙度、分组名 */
  text: string;
  /** 中文部分的拼音首字母，按字段用空格隔开，避免跨字段拼出假命中 */
  initials: string;
  /** 中文部分的全拼，去掉空格便于连写检索 */
  syllables: string;
}

const indexCache = new WeakMap<CoffeeBean, SearchIndex>();

function compact(values: Array<string | undefined | null>): string {
  return values.filter(value => typeof value === 'string' && value.trim()).map(value => value!.trim()).join(' ');
}

function initialsOf(text: string): string {
  return pinyin(text, { pattern: 'first', toneType: 'none', type: 'array' }).join('').toLocaleLowerCase();
}

function syllablesOf(text: string): string {
  return pinyin(text, { toneType: 'none', type: 'array' }).join('').replace(/\s+/g, '').toLocaleLowerCase();
}

function buildIndex(bean: CoffeeBean): SearchIndex {
  // 中文侧：用于拼音首字母 / 全拼（英文名本身已是字母，走原文匹配即可）
  const chinese = compact([
    bean.nameCnPrefix,
    bean.nameCnSuffix,
    templateOrigin(bean),
    bean.process,
    bean.roastLevel,
    bean.brewingMethod === 'espresso' ? '意式' : '手冲',
    getGroupName(bean.labelVariant),
  ]);
  const latin = compact([
    templateName(bean),
    bean.name,
    bean.nameEnPrefix,
    bean.nameEnSuffix,
    bean.country,
    bean.process,
    bean.roastLevel,
    getGroupName(bean.labelVariant),
  ]);

  return {
    text: `${chinese} ${latin}`.toLocaleLowerCase(),
    initials: chinese ? initialsOf(chinese) : '',
    syllables: chinese ? syllablesOf(chinese) : '',
  };
}

function getIndex(bean: CoffeeBean): SearchIndex {
  const cached = indexCache.get(bean);
  if (cached) return cached;
  const built = buildIndex(bean);
  indexCache.set(bean, built);
  return built;
}

/** 是否命中检索词；空查询恒为 true */
export function matchesTemplate(bean: CoffeeBean, query: string): boolean {
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  if (!terms.length) return true;
  const index = getIndex(bean);
  return terms.every(term => index.text.includes(term) || index.initials.includes(term) || index.syllables.includes(term));
}

export interface TemplateGroupSection {
  id: TemplateGroup;
  name: string;
  templates: CoffeeBean[];
}

/** 命中检索且属于当前分组的标签 */
export function filterTemplates(templates: CoffeeBean[], query = '', filter: TemplateGroupFilter = 'all'): CoffeeBean[] {
  return templates.filter(bean => matchesTemplate(bean, query) && (filter === 'all' || normalizeGroup(bean.labelVariant) === filter));
}

/**
 * 先按分组归档再渲染：检索只过滤组内成员，组标题和顺序保持稳定。
 * 空分组不出现在结果里（选中某个空分组时由调用方展示空状态）。
 */
export function groupTemplates(templates: CoffeeBean[], query = '', filter: TemplateGroupFilter = 'all'): TemplateGroupSection[] {
  const matched = filterTemplates(templates, query, filter);
  return TEMPLATE_GROUPS
    .map(group => ({ id: group.id, name: group.name, templates: matched.filter(bean => normalizeGroup(bean.labelVariant) === group.id) }))
    .filter(section => section.templates.length > 0);
}

/** 各分组在「当前检索词」下的命中数量，用于筛选胶囊上的计数 */
export function groupCounts(templates: CoffeeBean[], query = ''): Record<TemplateGroupFilter, number> {
  const matched = templates.filter(bean => matchesTemplate(bean, query));
  const counts = { all: matched.length } as Record<TemplateGroupFilter, number>;
  for (const group of TEMPLATE_GROUPS) {
    counts[group.id] = matched.filter(bean => normalizeGroup(bean.labelVariant) === group.id).length;
  }
  return counts;
}
