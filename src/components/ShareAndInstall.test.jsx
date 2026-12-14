import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderWithApp } from '../test/render.jsx';
import { useAppStore } from '../store.js';
import ShareButton from './ShareButton.jsx';
import InstallNudge, { FOLLOW_DELAY_MS, RETURN_DELAY_MS } from './InstallNudge.jsx';
import { NUDGE_KEY, SESSION_KEY } from '../ui/installNudge.js';

const pwa = vi.hoisted(() => ({ state: 'prompt', promptInstall: vi.fn(async () => true) }));
vi.mock('../hooks/useInstallState.js', () => ({ useInstallState: () => pwa.state }));
vi.mock('../pwa.js', () => ({ promptInstall: pwa.promptInstall }));

const toast = vi.hoisted(() => Object.assign(vi.fn(), { success: vi.fn() }));
vi.mock('react-hot-toast', () => ({ toast }));

const track = vi.hoisted(() => ({ trackFeature: vi.fn(), trackOpen: vi.fn() }));
vi.mock('../track.js', () => track);

const flush = () => act(async () => {});

describe('ShareButton', () => {
  afterEach(() => {
    delete navigator.share;
  });

  it('opens the system share sheet with the full address and the text', async () => {
    navigator.share = vi.fn(async () => {});
    renderWithApp(<ShareButton path="/match/700001/arsenal-vs-chelsea" title="Arsenal v Chelsea" text="Arsenal 2–1 Chelsea" />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await flush();
    expect(navigator.share).toHaveBeenCalledWith({
      title: 'Arsenal v Chelsea',
      text: 'Arsenal 2–1 Chelsea',
      url: `${window.location.origin}/match/700001/arsenal-vs-chelsea?via=share`,
    });
    expect(toast.success).not.toHaveBeenCalled();
  });

  it('does nothing more when the share sheet is closed', async () => {
    navigator.share = vi.fn(async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); });
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');
    renderWithApp(<ShareButton path="/team/359/arsenal" />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await flush();
    expect(writeText).not.toHaveBeenCalled();
  });

  it('counts the tap even when the browser says the share was cancelled', async () => {
    navigator.share = vi.fn(async () => { throw Object.assign(new Error('closed'), { name: 'AbortError' }); });
    renderWithApp(<ShareButton path="/match/1" what="match" />);
    fireEvent.click(screen.getByRole('button', { name: 'Share' }));
    await flush();
    expect(track.trackFeature).toHaveBeenCalledWith('share:match');
  });

  it('copies the link where there is no share sheet', async () => {
    const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue();
    renderWithApp(<ShareButton path="/player/280555/bukayo-saka" iconOnly label="Share player" />);
    fireEvent.click(screen.getByRole('button', { name: 'Share player' }));
    await flush();
    expect(writeText).toHaveBeenCalledWith(`${window.location.origin}/player/280555/bukayo-saka?via=share`);
    expect(toast.success).toHaveBeenCalledWith(expect.stringContaining('Link copied'), expect.anything());
  });
});

describe('InstallNudge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    pwa.state = 'prompt';
    useAppStore.setState(useAppStore.getInitialState(), true);
  });
  afterEach(() => vi.useRealTimers());

  const card = () => screen.queryByRole('complementary', { name: 'Install the app' });
  const wait = (ms) => act(() => { vi.advanceTimersByTime(ms); });

  it('stays away on a first visit', () => {
    renderWithApp(<InstallNudge />);
    wait(RETURN_DELAY_MS * 3);
    expect(card()).toBeNull();
    expect(JSON.parse(localStorage.getItem(NUDGE_KEY)).visits).toBe(1);
    expect(sessionStorage.getItem(SESSION_KEY)).toBe('1');
  });

  it('appears on a second visit after a short while', () => {
    localStorage.setItem(NUDGE_KEY, JSON.stringify({ visits: 1 }));
    renderWithApp(<InstallNudge />);
    wait(RETURN_DELAY_MS - 1);
    expect(card()).toBeNull();
    wait(1);
    expect(card()).not.toBeNull();
  });

  it('appears just after following a team, and Install opens the browser dialog', async () => {
    renderWithApp(<InstallNudge />);
    act(() => useAppStore.getState().toggleFollowTeam({ id: '359', name: 'Arsenal' }));
    wait(FOLLOW_DELAY_MS);
    expect(card()).toHaveTextContent('alerts for what you follow');
    fireEvent.click(screen.getByRole('button', { name: 'Install' }));
    await flush();
    expect(pwa.promptInstall).toHaveBeenCalled();
    expect(card()).toBeNull();
  });

  it('on iPhone, shows the Home Screen steps', () => {
    pwa.state = 'ios';
    renderWithApp(<InstallNudge />);
    act(() => useAppStore.getState().toggleFollowTeam({ id: '359', name: 'Arsenal' }));
    wait(FOLLOW_DELAY_MS);
    expect(card()).toHaveTextContent('only when Matchday Arena is on your Home Screen');
    fireEvent.click(screen.getByRole('button', { name: 'Show me how' }));
    expect(screen.getByRole('dialog', { name: 'Add Matchday Arena to your Home Screen' })).toBeInTheDocument();
  });

  it('"Not now" hides it and is remembered', () => {
    localStorage.setItem(NUDGE_KEY, JSON.stringify({ visits: 4 }));
    renderWithApp(<InstallNudge />);
    wait(RETURN_DELAY_MS);
    fireEvent.click(screen.getAllByRole('button', { name: 'Not now' })[0]);
    expect(card()).toBeNull();
    const saved = JSON.parse(localStorage.getItem(NUDGE_KEY));
    expect(saved.dismissals).toBe(1);
    expect(saved.dismissedAt).toBeGreaterThan(0);
    // Following something now doesn't bring it back.
    act(() => useAppStore.getState().toggleFollowTeam({ id: '359', name: 'Arsenal' }));
    wait(FOLLOW_DELAY_MS);
    expect(card()).toBeNull();
  });

  it('never when the app is installed', () => {
    pwa.state = null;
    localStorage.setItem(NUDGE_KEY, JSON.stringify({ visits: 9 }));
    renderWithApp(<InstallNudge />);
    act(() => useAppStore.getState().toggleFollowTeam({ id: '359', name: 'Arsenal' }));
    wait(RETURN_DELAY_MS);
    expect(card()).toBeNull();
  });
});
