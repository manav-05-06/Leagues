import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import Modal from './Modal.jsx';

describe('Modal', () => {
  it('focuses the close button, locks scrolling, and closes on Escape', async () => {
    const onClose = vi.fn();
    render(<Modal title="Match" onClose={onClose}><p>body</p></Modal>);

    expect(screen.getByRole('dialog')).toHaveAccessibleName('Match');
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus());
    expect(document.body.style.overflow).toBe('hidden');

    await userEvent.keyboard('{Escape}');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('keeps focus where it is when re-rendered with a new onClose', async () => {
    const { rerender } = render(<Modal title="Match" onClose={() => {}}><button type="button">inside</button></Modal>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus());

    screen.getByRole('button', { name: 'inside' }).focus();
    const latest = vi.fn();
    rerender(<Modal title="Match" onClose={latest}><button type="button">inside</button></Modal>);
    await act(() => new Promise((r) => setTimeout(r, 80)));

    expect(screen.getByRole('button', { name: 'inside' })).toHaveFocus();
    await userEvent.keyboard('{Escape}');
    expect(latest).toHaveBeenCalled();
  });

  it('unlocks scrolling when closed', () => {
    const { unmount } = render(<Modal title="Match" onClose={() => {}} />);
    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});
