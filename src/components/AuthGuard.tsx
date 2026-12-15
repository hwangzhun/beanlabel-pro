import React, { useState, useEffect } from 'react';
import { Lock, ArrowRight, Info } from 'lucide-react';
import { Alert, Button, Card, Center, Group, Loader, PasswordInput, Stack, Text, ThemeIcon, Title } from '@mantine/core';
import { clearAuthToken, getAuthToken, login, setAuthToken } from '../config/auth';

interface AuthGuardProps {
  children: React.ReactNode;
}

/**
 * 检查是否已认证（持有后端签发的会话 token）
 */
export function isAuthenticated(): boolean {
  return getAuthToken() !== null;
}

/**
 * 退出登录
 */
export function logout(): void {
  clearAuthToken();
}

/**
 * 设计页面密码保护组件
 */
export const AuthGuard: React.FC<AuthGuardProps> = ({ children }) => {
  const [isAuthed, setIsAuthed] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  // 初始化时检查认证状态
  useEffect(() => {
    setIsAuthed(isAuthenticated());
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsLoading(true);
    setError('');

    // 密码交由后端校验，成功后签发会话 token
    try {
      const token = await login(password);
      setAuthToken(token);
      setIsAuthed(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : '登录失败，请重试');
      setPassword('');
    } finally {
      setIsLoading(false);
    }
  };

  const handleGoToPrint = () => {
    window.location.hash = '#/print';
  };

  const handleGoToAbout = () => {
    window.location.hash = '#/about';
  };

  if (isAuthed === null) return <Center mih="100%"><Loader aria-label="加载中" /></Center>;
  if (isAuthed) return <>{children}</>;
  return <div className="login-page">
    <Card withBorder radius="xl" padding="xl" shadow="sm" w="100%" maw={420}>
      <Stack gap="lg">
        <Stack align="center" gap="xs">
          <ThemeIcon size={56} radius="xl" variant="light"><Lock size={26} /></ThemeIcon>
          <Title order={1} size="h3" c="leaf.9">标签管理</Title>
          <Text size="sm" c="dimmed">输入密码，管理你的咖啡标签</Text>
        </Stack>
        <form onSubmit={handleSubmit}>
          <Stack>
            <PasswordInput label="请输入密码" value={password} onChange={e => setPassword(e.target.value)} placeholder="请输入管理密码" autoFocus disabled={isLoading} autoComplete="current-password" visibilityToggleButtonProps={{ 'aria-label': '显示或隐藏密码' }} />
            {error && <Alert color="red" role="alert">{error}</Alert>}
            <Button type="submit" fullWidth size="md" loading={isLoading} disabled={!password.trim()} rightSection={<ArrowRight size={17} />}>验证密码</Button>
          </Stack>
        </form>
        <Group gap="xs" justify="center">
          <Button variant="subtle" onClick={handleGoToPrint} rightSection={<ArrowRight size={15} />}>返回打印工作台</Button>
          <Button variant="subtle" onClick={handleGoToAbout} leftSection={<Info size={15} />}>关于</Button>
        </Group>
      </Stack>
    </Card>
  </div>;
};
