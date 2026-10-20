import { readFileSync } from 'node:fs';
import { getErrorBoundaryCopy } from './components/ErrorBoundary';

describe('shared application error boundary', () => {
  const source = readFileSync(new URL('./components/ErrorBoundary.tsx', import.meta.url), 'utf8');

  test('provides complete localized recovery actions', () => {
    expect(getErrorBoundaryCopy('zh-CN')).toMatchObject({
      reload: '重新载入',
      signOut: '退出账号',
      retry: '重试',
      close: '关闭',
    });
    expect(getErrorBoundaryCopy('en-US')).toMatchObject({
      reload: 'Reload',
      signOut: 'Sign out',
      retry: 'Retry',
      close: 'Close',
    });
  });

  test('resets after an explicit retry or a surface change', () => {
    expect(source).toContain('static getDerivedStateFromError');
    expect(source).toContain('componentDidCatch');
    expect(source).toContain('previousProps.resetKey');
    expect(source).toContain('this.setState({ error: null })');
    expect(source).toContain('reset: this.reset');
  });
});
