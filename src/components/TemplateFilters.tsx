import React from 'react';
import { Chip, Group, Stack, Text, TextInput } from '@mantine/core';
import { Search } from 'lucide-react';
import { TEMPLATE_GROUPS, type TemplateGroupFilter } from '../config/templateGroups';

interface TemplateFiltersProps {
  query: string;
  onQueryChange: (query: string) => void;
  group: TemplateGroupFilter;
  onGroupChange: (group: TemplateGroupFilter) => void;
  /** 各分组在当前检索词下的命中数，展示在胶囊里 */
  counts: Record<TemplateGroupFilter, number>;
  inputId?: string;
  label?: string;
  placeholder?: string;
  /** 胶囊右侧的即时提示（如「找到 3 个标签」），检索时才有意义 */
  summary?: string;
}

/**
 * 标签库与打印台共用的「检索 + 分组」筛选条。
 * 字母检索直接吃拼音首字母（QLZY / qlzy）与全拼，中文照旧按原文匹配。
 */
export const TemplateFilters: React.FC<TemplateFiltersProps> = ({ query, onQueryChange, group, onGroupChange, counts, inputId, label = '查找标签', placeholder = '名称、拼音首字母或产地，如 QLZY', summary }) => <Stack gap="sm">
  <TextInput
    id={inputId}
    type="search"
    label={label}
    leftSection={<Search size={17} />}
    value={query}
    onChange={event => onQueryChange(event.currentTarget.value)}
    placeholder={placeholder}
  />
  <Group justify="space-between" gap="sm" wrap="wrap">
    <Chip.Group multiple={false} value={group} onChange={value => onGroupChange((value || 'all') as TemplateGroupFilter)}>
      <Group gap={8} role="group" aria-label="按分组筛选">
        <Chip value="all" size="sm" variant="light">全部 {counts.all}</Chip>
        {TEMPLATE_GROUPS.map(item => <Chip key={item.id} value={item.id} size="sm" variant="light">{item.name} {counts[item.id]}</Chip>)}
      </Group>
    </Chip.Group>
    {summary && <Text size="xs" c="dimmed" aria-live="polite">{summary}</Text>}
  </Group>
</Stack>;
