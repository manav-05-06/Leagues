import { beforeEach, describe, expect, it, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Link, MemoryRouter, useNavigate } from 'react-router-dom';
import { useScrollToTop } from './useScrollToTop.js';

function Site() {
  useScrollToTop();
  const navigate = useNavigate();
  return (
    <>
      <Link to="/live">Live</Link>
      <Link to="/match/1">Match</Link>
      <button onClick={() => navigate('/?date=2026-12-19', { replace: true })}>Saturday</button>
      <button onClick={() => navigate(-1)}>Back</button>
    </>
  );
}
const click = (name) => userEvent.click(screen.getByText(name));

beforeEach(() => {
  window.scrollTo = vi.fn();
  render(<MemoryRouter><Site /></MemoryRouter>);
});

describe('useScrollToTop', () => {
  it('opens a new page at the top, and leaves going back to the browser', async () => {
    expect(window.scrollTo).not.toHaveBeenCalled();
    await click('Live');
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
    await click('Back');
    expect(window.scrollTo).toHaveBeenCalledTimes(1);
  });

  it('a link to the page you are on goes to its top', async () => {
    await click('Live');
    await click('Live');
    expect(window.scrollTo).toHaveBeenCalledTimes(2);
  });

  it('stays put when a match opens over the list and closes, and when the date changes', async () => {
    await click('Match');
    await click('Back');
    await click('Saturday');
    expect(window.scrollTo).not.toHaveBeenCalled();
  });
});
