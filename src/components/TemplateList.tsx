import React, { useMemo, useState } from 'react';
import { ActionIcon, Badge, Button, Card, Group, Menu, Stack, Text, Title } from '@mantine/core';
import { ArrowUpRight, Coffee, MoreHorizontal, Trash2 } from 'lucide-react';
import type { CoffeeBean } from '../types';
import { templateName, templateOrigin } from '../utils/templateDisplay';
import { groupCounts, groupTemplates } from '../utils/templateSearch';
import type { TemplateGroupFilter } from '../config/templateGroups';
import { TemplateFilters } from './TemplateFilters';

interface TemplateListProps {
  templates: CoffeeBean[];
  onSelect: (bean: CoffeeBean) => void;
  onDelete: (id: string) => void;
  disabled?: boolean;
}
export const TemplateList: React.FC<TemplateListProps> = ({ templates, onSelect, onDelete, disabled }) => {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<TemplateGroupFilter>('all');
  const counts = useMemo(() => groupCounts(templates, query), [templates, query]);
  const sections = useMemo(() => groupTemplates(templates, query, group), [templates, query, group]);
  const matched = group === 'all' ? counts.all : counts[group];
  const filtering = Boolean(query.trim()) || group !== 'all';
  const clearFilters = () => { setQuery(''); setGroup('all'); };
  return <Stack gap="xl" className="manage-library-content">
    <div className="manage-library-toolbar">
      <TemplateFilters inputId="manage-search" query={query} onQueryChange={setQuery} group={group} onGroupChange={setGroup} counts={counts} summary={filtering ? `找到 ${matched} 个标签` : undefined} />
    </div>
    {!sections.length ? <div className="manage-empty"><Coffee size={32} strokeWidth={1.3} /><Title order={2} size="h4" mt="md">{templates.length ? '没有匹配的标签' : '创建第一款咖啡标签'}</Title><Text c="dimmed" size="sm" mt="xs">{templates.length ? '换个名称、拼音首字母或分组试试。' : '从右上方新建标签，记录这款咖啡的名字与风味。'}</Text>{filtering && <Button variant="subtle" mt="md" onClick={clearFilters}>清空筛选</Button>}</div>
      : sections.map(section => <section key={section.id} className="template-group" aria-label={`${section.name}分组`}>
        <Group justify="space-between" align="center" gap="sm" className="template-group-head">
          <Group gap="xs"><Title order={2} size="h5" c="leaf.9">{section.name}</Title><Badge variant="light" color="gray">{section.templates.length}</Badge></Group>
        </Group>
        <div className="manage-label-grid">{section.templates.map(bean => <Card component="article" key={bean.id} withBorder padding="xl" radius="lg" className="manage-template-card">
          <Group justify="space-between" wrap="nowrap" align="flex-start">
            <Text size="xs" c="leaf.7" fw={600}>{bean.brewingMethod === 'espresso' ? 'ESPRESSO / 意式' : 'POUR OVER / 手冲'}</Text>
            <Menu position="bottom-end" withinPortal>
              <Menu.Target><ActionIcon disabled={disabled} variant="subtle" color="leaf" aria-label={`更多操作：${templateName(bean)}`}><MoreHorizontal size={19} /></ActionIcon></Menu.Target>
              <Menu.Dropdown><Menu.Item color="red" leftSection={<Trash2 size={14} />} onClick={() => onDelete(bean.id)}>删除</Menu.Item></Menu.Dropdown>
            </Menu>
          </Group>
          <Title order={2} size="h4" c="leaf.9" className="template-title" mt="md">{templateName(bean)}</Title>
          <Text size="sm" c="dimmed" mt="xs">{templateOrigin(bean) || '未设置产地'}</Text>
          {(bean.process?.trim() || bean.altitude?.trim()) && <Group gap="sm" mt="sm" align="flex-start">
            {bean.process?.trim() && <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>处理法：{bean.process.trim()}</Text>}
            {bean.altitude?.trim() && <Text size="xs" c="dimmed" style={{ overflowWrap: 'anywhere' }}>海拔：{bean.altitude.trim()} m</Text>}
          </Group>}
          <Group gap="xs" mt="lg"><Badge variant="light" color="leaf">{bean.roastLevel}</Badge><Badge variant="outline" color="gray">{(bean.labelSize || '105x74').replace('x', ' × ')} mm</Badge></Group>
          <div className="manage-card-action"><Button disabled={disabled} variant="light" fullWidth rightSection={<ArrowUpRight size={15} />} onClick={() => onSelect(bean)}>编辑标签</Button></div>
        </Card>)}</div>
      </section>)}
  </Stack>;
};
