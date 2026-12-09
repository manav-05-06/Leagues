import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import SlowServiceNote, { SLOW_AFTER_MS } from './SlowServiceNote';

afterEach(() => {
  vi.useRealTimers();
});

describe('SlowServiceNote', () => {
  it('stays empty at first, then explains the wait', () => {
    vi.useFakeTimers();
    render(<SlowServiceNote />);
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => {
      vi.advanceTimersByTime(SLOW_AFTER_MS - 1);
    });
    expect(screen.getByRole('status').textContent).toBe('');

    act(() => {
      vi.advanceTimersByTime(1);
    });
    expect(screen.getByRole('status').textContent).toMatch(/waking up the analytics service/i);
  });
});
