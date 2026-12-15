import { describe, it, expect, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithApp } from '../../test/render.jsx';
import PredictionCard from './PredictionCard.jsx';

vi.mock('../../track.js', () => ({ trackFeature: vi.fn() }));
const hook = vi.hoisted(() => ({ value: {} }));
vi.mock('../../hooks/usePrematchPrediction', () => ({ usePrematchPrediction: () => hook.value }));

const MATCH = { id: '401882769', homeTeam: { name: 'Real Madrid' }, awayTeam: { name: 'Osasuna' } };
const PREDICTION = {
  win_probability: { home: 0.77, draw: 0.15, away: 0.08 },
  top_scores: [{ score: '2-0', home: 2, away: 0, prob: 0.13 }],
};

describe('PredictionCard', () => {
  it('shows the model’s reasons when the API sends them', () => {
    hook.value = {
      data: { ...PREDICTION, reasoning: { verdict: 'Real Madrid are clear favourites: 77% to win.', points: ['Playing at home is worth about 0.6 extra expected goals to Real Madrid in LaLiga.'] } },
      isLoading: false,
      isError: false,
    };
    renderWithApp(<PredictionCard match={MATCH} />);
    expect(screen.getByText('Real Madrid are clear favourites: 77% to win.')).toBeInTheDocument();
    expect(screen.getByText(/Playing at home is worth about 0.6/)).toBeInTheDocument();
    expect(screen.getByText(/doesn’t know about injuries/)).toBeInTheDocument();
  });

  it('rounds the bar as the API rounds its sentences', () => {
    hook.value = { data: { ...PREDICTION, win_probability: { home: 0.0647, draw: 0.112, away: 0.8233 } }, isLoading: false, isError: false };
    renderWithApp(<PredictionCard match={MATCH} />);
    // The API's verdict for these chances says 82%.
    expect(screen.getByText('Osasuna 82%')).toBeInTheDocument();
    expect(screen.getByText('Draw 11%')).toBeInTheDocument();
    expect(screen.getByText('Real Madrid 7%')).toBeInTheDocument();
  });

  it('still works without reasons (older API)', () => {
    hook.value = { data: PREDICTION, isLoading: false, isError: false };
    renderWithApp(<PredictionCard match={MATCH} />);
    expect(screen.getByText('Real Madrid 77%')).toBeInTheDocument();
    expect(screen.queryByText(/doesn’t know about injuries/)).not.toBeInTheDocument();
  });
});
