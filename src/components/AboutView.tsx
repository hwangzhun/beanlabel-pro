import React from 'react';
import { Button, Card, Divider, Group, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { ArrowLeft, Coffee } from 'lucide-react';
import { CopyrightNotice } from './CopyrightNotice';
import { APP_NAME, APP_TAGLINE, APP_VERSION } from '../config/appInfo';

/** 关于页：集中展示品牌、版本与版权信息，取代原先分散在 footer 里的版权条。 */
export const AboutView: React.FC = () => (
  <div className="workspace about-workspace">
    <header className="workspace-header">
      <Group gap="xs" align="center">
        <Button variant="subtle" onClick={() => window.history.back()} leftSection={<ArrowLeft size={16} />} aria-label="返回上一页">返回</Button>
        <div>
          <Title order={1} size="h3" c="leaf.9">关于</Title>
          <Text size="xs" c="dimmed" mt={4}>关于 {APP_NAME} 的版本与版权信息</Text>
        </div>
      </Group>
    </header>
    <main className="about-main">
      <Card withBorder radius="lg" padding="xl" shadow="sm" className="about-card">
        <Stack gap="lg" align="center">
          <ThemeIcon size={64} radius="xl" variant="light"><Coffee size={32} /></ThemeIcon>
          <Stack align="center" gap={4}>
            <Title order={2} size="h4">{APP_NAME}</Title>
            <Text size="sm" c="dimmed">{APP_TAGLINE}</Text>
            <Text size="xs" c="dimmed">版本 v{APP_VERSION}</Text>
          </Stack>
          <Divider w="100%" />
          <div className="about-copyright"><CopyrightNotice /></div>
        </Stack>
      </Card>
    </main>
  </div>
);
