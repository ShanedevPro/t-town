import { Component, type ErrorInfo, type ReactNode } from 'react';

export type ErrorBoundaryFallbackProps = {
  error: Error;
  reset: () => void;
};

type ErrorBoundaryProps = {
  children: ReactNode;
  fallback: (props: ErrorBoundaryFallbackProps) => ReactNode;
  onError?: (error: Error, info: ErrorInfo) => void;
  resetKey?: string | number | null;
};

type ErrorBoundaryState = {
  error: Error | null;
};

function normalizeError(error: unknown) {
  return error instanceof Error ? error : new Error(String(error));
}

/**
 * Small resettable boundary used at both the app and in-game panel layers.
 * Keeping the fallback renderer outside this class lets each surface preserve
 * its own visual hierarchy without coupling error isolation to product copy.
 */
export class ErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  state: ErrorBoundaryState = { error: null };

  static getDerivedStateFromError(error: unknown): ErrorBoundaryState {
    return { error: normalizeError(error) };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    this.props.onError?.(error, info);
  }

  componentDidUpdate(previousProps: ErrorBoundaryProps) {
    if (this.state.error && !Object.is(previousProps.resetKey, this.props.resetKey)) {
      this.setState({ error: null });
    }
  }

  private reset = () => {
    this.setState({ error: null });
  };

  render() {
    if (this.state.error) {
      return this.props.fallback({ error: this.state.error, reset: this.reset });
    }
    return this.props.children;
  }
}

export type ErrorBoundaryCopy = {
  appTitle: string;
  appBody: string;
  gameTitle: string;
  gameBody: string;
  panelTitle: string;
  panelBody: string;
  reload: string;
  signOut: string;
  retry: string;
  close: string;
};

export function getErrorBoundaryCopy(language?: string): ErrorBoundaryCopy {
  if (language?.toLowerCase().startsWith('zh')) {
    return {
      appTitle: 'T-Town 暂时无法继续',
      appBody: '页面遇到了意外问题。重新载入通常可以恢复。',
      gameTitle: '校园连接出现问题',
      gameBody: '游戏界面没有正常运行。你可以重新载入，或安全退出当前账号。',
      panelTitle: '这个面板暂时无法显示',
      panelBody: '地图仍在正常运行。你可以重试，或先关闭面板。',
      reload: '重新载入',
      signOut: '退出账号',
      retry: '重试',
      close: '关闭',
    };
  }

  return {
    appTitle: "T-Town can't continue",
    appBody: 'The page ran into an unexpected problem. Reloading usually restores it.',
    gameTitle: 'Campus connection problem',
    gameBody: 'The game screen did not load correctly. You can reload or sign out safely.',
    panelTitle: 'This panel is temporarily unavailable',
    panelBody: 'The map is still running. Retry the panel or close it for now.',
    reload: 'Reload',
    signOut: 'Sign out',
    retry: 'Retry',
    close: 'Close',
  };
}
