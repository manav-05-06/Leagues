import { beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderWithApp } from '../../test/render.jsx';
import SavedBoardsSheet from './SavedBoardsSheet.jsx';

beforeEach(() => localStorage.clear());

describe('SavedBoardsSheet', () => {
  it('Escape while renaming cancels the rename, not the popup', () => {
    localStorage.setItem('leagues-tactics-boards-v1', JSON.stringify([{ id: '1', name: 'My board', code: 'x', savedAt: 1 }]));
    const onClose = vi.fn();
    renderWithApp(<SavedBoardsSheet isOpen onClose={onClose} onLoadBoardCode={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Rename' }));
    fireEvent.keyDown(screen.getByRole('textbox', { name: 'Board name' }), { key: 'Escape' });
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
