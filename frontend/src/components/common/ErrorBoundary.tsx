import { Component, type ErrorInfo, type ReactNode } from 'react';
import { FailedState } from '@/components/common/RouteError';
import { cx } from '@/components/common/Page';
import ui from '@/components/common/ui.module.css';
import { t } from '@/i18n';
import { paths } from '@/routes/paths';

/**
 * The app's last guard: a render error outside any route (the providers, the router itself) shows the failed state instead of a
 * blank page. Route errors never get here; each route's errorElement (RouteError) handles them inside the router.
 */
export default class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(error, info.componentStack);
  }

  render() {
    if (!this.state.failed) return this.props.children;
    // Outside the router, so a plain link that reloads the app
    const home = (
      <a href={paths.home} className={cx(ui.btn, ui.secondary, ui.small)}>
        {t('notFound.home')}
      </a>
    );
    return <FailedState home={home} />;
  }
}
