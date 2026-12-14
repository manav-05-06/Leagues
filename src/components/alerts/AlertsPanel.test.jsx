import { describe, it, expect, beforeEach, vi } from 'vitest';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../../test/render.jsx';
import { useAppStore } from '../../store.js';
import * as push from '../../push.js';
import AlertsPanel from './AlertsPanel.jsx';

vi.mock('../../push.js', () => ({
  isPushSupported: vi.fn(),
  pushNeedsInstall: vi.fn(),
  enablePush: vi.fn(),
  disablePush: vi.fn(),
  sendTestPush: vi.fn(),
  watchPayload: vi.fn((w) => w),
  preloadPushKey: vi.fn(),
}));

const ARSENAL = { id: '359', name: 'Arsenal', logo: '' };
const CHELSEA = { id: '363', name: 'Chelsea', logo: '' };

beforeEach(() => {
  useAppStore.setState(useAppStore.getInitialState(), true);
  Object.values(push).forEach((fn) => fn.mockReset?.());
  push.isPushSupported.mockReturnValue(true);
  push.pushNeedsInstall.mockReturnValue(false);
  push.disablePush.mockResolvedValue(undefined);
});

describe('AlertsPanel: alert types and followed teams', () => {
  it('turns an alert type off in the store', async () => {
    renderWithApp(<AlertsPanel />);
    const goals = screen.getByRole('checkbox', { name: /Goals/ });
    expect(goals).toBeChecked();

    await userEvent.click(goals);

    expect(goals).not.toBeChecked();
    expect(useAppStore.getState().alertPrefs.goals).toBe(false);
  });

  it('says how to follow a team when none are followed', () => {
    renderWithApp(<AlertsPanel />);
    expect(screen.getByText(/None yet/)).toBeInTheDocument();
  });

  it('lists followed teams and unfollows one', async () => {
    useAppStore.setState({ followedTeams: [ARSENAL, CHELSEA] });
    renderWithApp(<AlertsPanel />);

    expect(screen.getByRole('link', { name: 'Arsenal' })).toBeInTheDocument();
    await userEvent.click(screen.getByRole('button', { name: 'Unfollow Arsenal' }));

    expect(screen.queryByRole('link', { name: 'Arsenal' })).not.toBeInTheDocument();
    expect(useAppStore.getState().followedTeams).toEqual([CHELSEA]);
  });

  it('counts starred matches', () => {
    useAppStore.setState({ favorites: ['1', '2'] });
    renderWithApp(<AlertsPanel />);
    expect(screen.getByText(/the matches you star \(2\)/)).toBeInTheDocument();
  });
});

describe('AlertsPanel: phone notifications', () => {
  const pushSection = () => screen.getByRole('heading', { name: /Phone notifications/ }).parentElement;

  it('explains when the browser cannot receive push', () => {
    push.isPushSupported.mockReturnValue(false);
    renderWithApp(<AlertsPanel />);
    expect(within(pushSection()).getByText(/can’t receive notifications while the app is closed/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Turn on phone notifications/ })).not.toBeInTheDocument();
  });

  it('asks iPhone users to install the app first', () => {
    push.pushNeedsInstall.mockReturnValue(true);
    renderWithApp(<AlertsPanel />);
    expect(within(pushSection()).getByText(/work only from the Home Screen app/)).toBeInTheDocument();
  });

  it('shows the install steps in iPhone Safari, where the push APIs are hidden', async () => {
    // Safari tabs on iOS have no PushManager or Notification: still guide to install, not "can't".
    push.isPushSupported.mockReturnValue(false);
    push.pushNeedsInstall.mockReturnValue(true);
    renderWithApp(<AlertsPanel />);
    expect(within(pushSection()).queryByText(/can’t receive notifications/)).not.toBeInTheDocument();
    expect(screen.queryByText(/can’t show notifications/)).not.toBeInTheDocument();

    await userEvent.click(within(pushSection()).getByRole('button', { name: 'Show me how' }));
    expect(screen.getByRole('heading', { name: 'Add to Home Screen' })).toBeInTheDocument();
  });

  it('loads the push key before the tap', () => {
    renderWithApp(<AlertsPanel />);
    expect(push.preloadPushKey).toHaveBeenCalled();
  });

  it('turns push on and sends what to watch', async () => {
    push.enablePush.mockResolvedValue({ ok: true });
    useAppStore.setState({ followedTeams: [ARSENAL], favorites: ['9'] });
    renderWithApp(<AlertsPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Turn on phone notifications' }));

    expect(push.enablePush).toHaveBeenCalledWith(expect.objectContaining({ followedTeams: [ARSENAL], favorites: ['9'] }));
    expect(await screen.findByText(/On for this device/)).toBeInTheDocument();
    expect(useAppStore.getState().pushEnabled).toBe(true);
  });

  it.each([
    ['denied', /Notifications are blocked/],
    ['not-configured', /aren’t set up on the server/],
    ['something-new', /Couldn’t turn on notifications/],
  ])('shows a clear message when turning on fails (%s)', async (reason, message) => {
    push.enablePush.mockResolvedValue({ ok: false, reason });
    renderWithApp(<AlertsPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Turn on phone notifications' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(message);
    expect(useAppStore.getState().pushEnabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Turn on phone notifications' })).toBeEnabled();
  });

  it('sends a test notification', async () => {
    push.sendTestPush.mockResolvedValue({ ok: true });
    useAppStore.setState({ pushEnabled: true });
    renderWithApp(<AlertsPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Send test notification' }));

    expect(push.sendTestPush).toHaveBeenCalledWith(0);
    expect(await screen.findByRole('status')).toHaveTextContent(/Sent/);
  });

  it('offers to turn push on again when the subscription expired', async () => {
    push.sendTestPush.mockResolvedValue({ ok: false, reason: 'expired' });
    useAppStore.setState({ pushEnabled: true });
    renderWithApp(<AlertsPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Send test notification' }));

    expect(await screen.findByText(/subscription expired/)).toBeInTheDocument();
    expect(useAppStore.getState().pushEnabled).toBe(false);
    expect(screen.getByRole('button', { name: 'Turn on phone notifications' })).toBeInTheDocument();
  });

  it('turns push off', async () => {
    useAppStore.setState({ pushEnabled: true });
    renderWithApp(<AlertsPanel />);

    await userEvent.click(screen.getByRole('button', { name: 'Turn off' }));

    expect(push.disablePush).toHaveBeenCalled();
    expect(await screen.findByRole('button', { name: 'Turn on phone notifications' })).toBeInTheDocument();
    expect(useAppStore.getState().pushEnabled).toBe(false);
  });
});
