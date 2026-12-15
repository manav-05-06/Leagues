import { describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import Modal from '../Modal.jsx';
import InfoButton from './InfoButton.jsx';

describe('InfoButton', () => {
  it('Escape closes the bubble first, then the popup around it', () => {
    const onClose = vi.fn();
    render(<Modal title="Match" onClose={onClose}><InfoButton text="What this means" /></Modal>);
    const button = screen.getByRole('button', { name: 'Show explanation' });
    fireEvent.click(button);
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(screen.queryByText('What this means')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(button, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
