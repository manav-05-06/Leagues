import { describe, it, expect } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithApp } from '../../test/render.jsx';
import WinChanceCard from './WinChanceCard.jsx';

describe('WinChanceCard', () => {
  it('gives "no more goals" its own share of the next goal', () => {
    const winProb = { home: 0.5, draw: 0.3, away: 0.2, next_goal: { home: 0.4, away: 0.25, none: 0.35 } };
    renderWithApp(
      <WinChanceCard winProb={winProb} status="in" homeName="Arsenal" awayName="Chelsea" colors={{ home: '#f00', away: '#00f', draw: '#888' }} />,
    );
    expect(screen.getByText(/Next goal: ARS 40% · CHE 25% · No more goals 35%/)).toBeInTheDocument();
  });
});
