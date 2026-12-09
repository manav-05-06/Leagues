import { Component } from 'react';
import { isChunkLoadError, reloadForNewVersion } from '../ui/errorRecovery.js';
import './ErrorBoundary.css';

/**
 * Catches a crash in the components inside it and shows a message instead of
 * a blank page. If the crash is a code file missing after a deploy, it reloads
 * the page once to fetch the new version.
 *
 * variant:  'page'    full-width message (whole app or a route)
 *           'inline'  small box in place of one section
 *           'overlay' centred card in place of a popup; pass onClose
 * resetKey: when it changes (e.g. the URL), the boundary tries again.
 */
export default class ErrorBoundary extends Component {
  state = { error: null, reloading: false };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    if (isChunkLoadError(error) && reloadForNewVersion()) {
      this.setState({ reloading: true });
      return;
    }
    console.error('[ErrorBoundary]', error, info?.componentStack);
  }

  componentDidUpdate(prevProps) {
    if (this.state.error && prevProps.resetKey !== this.props.resetKey) {
      // Navigating elsewhere (a new resetKey) clears the error; guarded, so it runs once.
      // eslint-disable-next-line @eslint-react/no-set-state-in-component-did-update
      this.setState({ error: null, reloading: false });
    }
  }

  retry = () => this.setState({ error: null, reloading: false });

  render() {
    const { error, reloading } = this.state;
    if (!error) return this.props.children;

    const { variant = 'page', onClose, label = 'this part of the page' } = this.props;
    const chunk = isChunkLoadError(error);

    if (reloading) {
      return <div className={`eb eb-${variant}`} role="status"><p className="eb-text">Updating to the latest version…</p></div>;
    }

    const body = (
      <div className={`eb eb-${variant}`} role="alert">
        <p className="eb-title">{chunk ? 'A new version is available' : 'Something went wrong'}</p>
        <p className="eb-text">
          {chunk
            ? 'Reload to get the latest version of Matchday Arena.'
            : `We couldn’t show ${label}. Try again, or reload the page.`}
        </p>
        <div className="eb-actions">
          {!chunk && <button type="button" className="eb-btn" onClick={this.retry}>Try again</button>}
          <button type="button" className="eb-btn eb-btn-primary" onClick={() => window.location.reload()}>Reload</button>
          {onClose && <button type="button" className="eb-btn" onClick={() => { this.retry(); onClose(); }}>Close</button>}
        </div>
      </div>
    );

    return variant === 'overlay' ? <div className="eb-backdrop">{body}</div> : body;
  }
}
