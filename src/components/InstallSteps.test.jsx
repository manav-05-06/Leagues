import { describe, it, expect, afterEach, vi } from 'vitest';
import { screen } from '@testing-library/react';
import { renderWithApp } from '../test/render.jsx';
import InstallSteps from './InstallSteps.jsx';

const setUA = (ua) => vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(ua);
afterEach(() => vi.restoreAllMocks());

describe('InstallSteps', () => {
  it('gives the Safari steps and says to open the app from the Home Screen', () => {
    setUA('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1');
    renderWithApp(<InstallSteps isOpen onClose={() => {}} />);
    expect(screen.getByText(/in Safari's toolbar/)).toBeInTheDocument();
    expect(screen.getByText(/from the Home Screen icon/)).toBeInTheDocument();
    expect(screen.queryByText(/iOS 16.4 or later/)).not.toBeInTheDocument();
  });

  it('sends people in an app’s built-in browser to Safari', () => {
    setUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 340.0');
    renderWithApp(<InstallSteps isOpen onClose={() => {}} />);
    expect(screen.getByText(/built-in browser/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Copy link/ })).toBeInTheDocument();
  });

  it('points to the address bar in Chrome and warns on old iOS', () => {
    setUA('Mozilla/5.0 (iPhone; CPU iPhone OS 16_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/120.0 Mobile/15E148 Safari/604.1');
    renderWithApp(<InstallSteps isOpen onClose={() => {}} />);
    expect(screen.getByText(/Chrome's address bar/)).toBeInTheDocument();
    expect(screen.getByText(/iOS 16.4 or later/)).toBeInTheDocument();
  });
});
