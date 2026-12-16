import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import FlipDigit from './FlipDigit.jsx';

describe('Scoreboard digit', () => {
  it('is still at first, and flips from the old number to the new one', () => {
    const { container, rerender } = render(<FlipDigit value={1} />);
    expect(container.textContent).toBe('1');
    expect(container.querySelector('.flip-new')).toBeNull();
    rerender(<FlipDigit value={1} />);
    expect(container.querySelector('.flip-new')).toBeNull();

    rerender(<FlipDigit value={2} />);
    expect(container.querySelector('.flip-new').textContent).toBe('2');
    const old = container.querySelector('.flip-old');
    expect(old.textContent).toBe('1');
    expect(old.getAttribute('aria-hidden')).toBe('true');
  });
});
