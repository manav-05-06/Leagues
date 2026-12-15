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

  it('with a heading: a named panel with its tools above the body', () => {
    render(<Modal heading="Competitions" onClose={() => {}} tools={<input aria-label="Search" />}><p>list</p></Modal>);
    expect(screen.getByRole('dialog')).toHaveAccessibleName('Competitions');
    expect(screen.getByRole('heading', { name: 'Competitions' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Search' })).toBeInTheDocument();
  });

  it('Escape closes only the popup on top', async () => {
    const closeUnder = vi.fn();
    const closeTop = vi.fn();
    const { rerender } = render(<><Modal title="Match" onClose={closeUnder} /><Modal title="Player" onClose={closeTop} /></>);
    await userEvent.keyboard('{Escape}');
    expect(closeTop).toHaveBeenCalledTimes(1);
    expect(closeUnder).not.toHaveBeenCalled();

    rerender(<><Modal title="Match" onClose={closeUnder} /><Modal isOpen={false} title="Player" onClose={closeTop} /></>);
    await userEvent.keyboard('{Escape}');
    expect(closeUnder).toHaveBeenCalledTimes(1);
  });

  it('puts the cursor in the marked field on a computer, not on a touch screen', async () => {
    const media = vi.spyOn(window, 'matchMedia');
    media.mockReturnValue({ matches: true });
    const { unmount } = render(<Modal title="Pick" onClose={() => {}}><input aria-label="Search" data-autofocus /></Modal>);
    await waitFor(() => expect(screen.getByRole('textbox')).toHaveFocus());
    unmount();
    media.mockReturnValue({ matches: false });
    render(<Modal title="Pick" onClose={() => {}}><input aria-label="Search" data-autofocus /></Modal>);
    await waitFor(() => expect(screen.getByRole('button', { name: 'Close dialog' })).toHaveFocus());
    media.mockRestore();
  });

  it('unlocks the page when a popup and the one opened from it close together', () => {
    const popups = (inner) => (
      <Modal onClose={() => {}} ariaLabel="Match">{inner && <Modal onClose={() => {}} heading="Accuracy">Numbers</Modal>}</Modal>
    );
    const { rerender, unmount } = render(popups(false));
    rerender(popups(true));
    unmount(); // e.g. a link in the second popup leads to another page
    expect(document.body.style.overflow).toBe('');
  });

  it('keeps the page locked until the last popup closes', () => {
    const popups = (inner) => (
      <Modal onClose={() => {}} ariaLabel="Match">{inner && <Modal onClose={() => {}} heading="Accuracy">Numbers</Modal>}</Modal>
    );
    const { rerender, unmount } = render(popups(false));
    rerender(popups(true));
    rerender(popups(false));
    expect(document.body.style.overflow).toBe('hidden');
    unmount();
    expect(document.body.style.overflow).toBe('');
  });
});
