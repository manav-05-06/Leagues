import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import ErrorBoundary from './ErrorBoundary.jsx';
import { RELOAD_KEY } from '../ui/errorRecovery.js';

let shouldThrow;
function Bomb({ error = new Error('boom') }) {
  if (shouldThrow) throw error;
  return <p>content</p>;
}

beforeEach(() => {
  shouldThrow = true;
  vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('ErrorBoundary', () => {
  it('renders children when nothing fails', () => {
    shouldThrow = false;
    render(<ErrorBoundary><Bomb /></ErrorBoundary>);
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('shows a message instead of a blank page, and Try again recovers', async () => {
    render(<ErrorBoundary label="this match"><Bomb /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toHaveTextContent('Something went wrong');
    expect(screen.getByRole('alert')).toHaveTextContent('We couldn’t show this match');

    shouldThrow = false;
    await userEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('retries when resetKey changes (e.g. navigating to another page)', () => {
    const { rerender } = render(<ErrorBoundary resetKey="/a"><Bomb /></ErrorBoundary>);
    expect(screen.getByRole('alert')).toBeInTheDocument();
    shouldThrow = false;
    rerender(<ErrorBoundary resetKey="/b"><Bomb /></ErrorBoundary>);
    expect(screen.getByText('content')).toBeInTheDocument();
  });

  it('overlay variant offers Close', async () => {
    const onClose = vi.fn();
    render(<ErrorBoundary variant="overlay" onClose={onClose}><Bomb /></ErrorBoundary>);
    await userEvent.click(screen.getByRole('button', { name: 'Close' }));
    expect(onClose).toHaveBeenCalled();
  });

  it('asks for a reload, without auto-reloading again, when a code file is missing twice', () => {
    // An automatic reload just happened, so this time it must not loop.
    sessionStorage.setItem(RELOAD_KEY, String(Date.now()));
    const chunkError = new TypeError('Failed to fetch dynamically imported module: /assets/x.js');
    render(<ErrorBoundary><Bomb error={chunkError} /></ErrorBoundary>);

    expect(screen.getByRole('alert')).toHaveTextContent('A new version is available');
    expect(screen.getByRole('button', { name: 'Reload' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Try again' })).not.toBeInTheDocument();
  });
});
