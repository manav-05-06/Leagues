import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import { fireEvent, render, screen, within } from '@testing-library/react';
import DateStrip from './DateStrip.jsx';

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date(2026, 11, 15, 12));
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(() => vi.useRealTimers());

function open(selectedDate = '2026-12-15') {
  const onDateChange = vi.fn();
  render(<DateStrip selectedDate={selectedDate} onDateChange={onDateChange} />);
  fireEvent.click(screen.getByRole('button', { name: 'Pick a date' }));
  return onDateChange;
}
const grid = () => screen.getByRole('grid');

describe('DatePicker', () => {
  it('opens on the chosen day and picks another, then closes', () => {
    const onDateChange = open();
    expect(grid()).toHaveAccessibleName('December 2026');
    expect(screen.getByRole('gridcell', { selected: true })).toHaveTextContent('15');
    fireEvent.click(screen.getByRole('button', { name: 'Fri 25 Dec 2026' }));
    expect(onDateChange).toHaveBeenCalledWith('2026-12-25');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('moves by month with the arrows and the menus', () => {
    open();
    fireEvent.click(screen.getByRole('button', { name: 'Next month' }));
    expect(grid()).toHaveAccessibleName('January 2027');
    fireEvent.change(screen.getByRole('combobox', { name: 'Year' }), { target: { value: '2022' } });
    fireEvent.change(screen.getByRole('combobox', { name: 'Month' }), { target: { value: '10' } });
    expect(grid()).toHaveAccessibleName('November 2022');
  });

  it('works from the keyboard, across months', () => {
    open('2026-12-31');
    fireEvent.keyDown(grid(), { key: 'ArrowRight' });
    expect(grid()).toHaveAccessibleName('January 2027');
    expect(screen.getByRole('button', { name: 'Fri 1 Jan 2027' })).toHaveFocus();
    fireEvent.keyDown(grid(), { key: 'End' });
    expect(screen.getByRole('button', { name: 'Sun 3 Jan 2027' })).toHaveFocus();
    fireEvent.keyDown(grid(), { key: 'PageUp', shiftKey: true });
    expect(grid()).toHaveAccessibleName('January 2026');
  });

  it('stops at the last month on offer', () => {
    open('2027-12-30');
    expect(screen.getByRole('button', { name: 'Next month' })).toBeDisabled();
    fireEvent.keyDown(grid(), { key: 'ArrowDown' });
    expect(screen.getByRole('button', { name: 'Fri 31 Dec 2027' })).toHaveFocus();
  });

  it('has shortcuts', () => {
    const onDateChange = open('2026-12-01');
    fireEvent.click(within(screen.getByRole('group', { name: 'Shortcuts' })).getByRole('button', { name: 'Sat 19 Dec' }));
    expect(onDateChange).toHaveBeenCalledWith('2026-12-19');
  });

  it('closes on Escape, a click outside or the button, not on a click inside', () => {
    open();
    const button = screen.getByRole('button', { name: 'Pick a date' });
    fireEvent.pointerDown(grid());
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.keyDown(grid(), { key: 'Escape' });
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(button).toHaveFocus();

    fireEvent.click(button);
    fireEvent.pointerDown(document.body);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(button);
    fireEvent.pointerDown(button);
    fireEvent.click(button);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});
