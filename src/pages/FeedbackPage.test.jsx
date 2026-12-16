import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { renderWithApp } from '../test/render.jsx';
import FeedbackPage from './FeedbackPage.jsx';
import FeedbackInbox from '../components/stats/FeedbackInbox.jsx';

// The upload to storage: put(request, file, headers) returns the status storage answers.
const put = vi.fn();
class FakeXhr {
  upload = {};
  headers = {};
  open(method, url) { this.request = `${method} ${url}`; }
  setRequestHeader(name, value) { this.headers[name] = value; }
  abort() {}
  send(body) { this.status = put(this.request, body, this.headers); queueMicrotask(() => this.onload()); }
}

const json = (body, status = 200) => new Response(JSON.stringify(body), { status });
const file = (name, size = 2000) => {
  const f = new File(['x'], name);
  Object.defineProperty(f, 'size', { value: size });
  return f;
};
const pick = (f) => fireEvent.change(screen.getByLabelText(/Attachment/), { target: { files: [f] } });
const send = (user) => user.click(screen.getByRole('button', { name: 'Send feedback' }));

describe('Feedback page', () => {
  let fetchSpy;
  const bodies = () => fetchSpy.mock.calls.map(([, o]) => JSON.parse(o.body));
  beforeEach(() => {
    put.mockReset().mockReturnValue(200);
    vi.stubGlobal('XMLHttpRequest', FakeXhr);
    fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, o) => json(JSON.parse(o.body).action ? { pathname: 'feedback/1.pdf', url: 'https://storage.test/put' } : { ok: true }));
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends a message, with the page it is about', async () => {
    const user = userEvent.setup();
    renderWithApp(<FeedbackPage />, { route: { pathname: '/feedback', state: { from: '/match/401' } } });
    await user.click(screen.getByRole('radio', { name: 'Idea' }));
    await user.type(screen.getByLabelText('Your message'), 'More leagues please');
    await send(user);
    expect(await screen.findByRole('heading', { name: 'Thank you' })).toHaveFocus();
    expect(bodies()).toEqual([expect.objectContaining({ kind: 'idea', message: 'More leagues please', page: '/match/401', file: null })]);
    expect(screen.getByRole('link', { name: 'Back to where you were' })).toHaveAttribute('href', '/match/401');
  });

  it('checks the message and the file before sending anything', async () => {
    const user = userEvent.setup();
    renderWithApp(<FeedbackPage />, { route: '/feedback' });
    await send(user);
    expect(screen.getByRole('alert')).toHaveTextContent('write a few words');
    pick(file('clip.mp4', 11 * 1024 * 1024));
    expect(screen.getByText(/The limit is 10 MB/)).toBeInTheDocument();
    pick(file('page.html'));
    expect(screen.getByText(/kind of file/)).toBeInTheDocument();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it('uploads the file straight to storage, and only once if the message has to be sent again', async () => {
    const user = userEvent.setup();
    renderWithApp(<FeedbackPage />, { route: '/feedback' });
    await user.type(screen.getByLabelText('Your message'), 'See the file');
    pick(file('report.pdf'));
    expect(screen.getByText('report.pdf')).toBeInTheDocument();
    let down = true;
    fetchSpy.mockImplementation(async (url, o) => {
      if (JSON.parse(o.body).action) return json({ pathname: 'feedback/1.pdf', url: 'https://storage.test/put' });
      return down ? json({ error: 'Try later' }, 503) : json({ ok: true });
    });
    await send(user);
    expect(await screen.findByText('Try later')).toBeInTheDocument();
    expect(screen.getByLabelText('Your message')).toHaveValue('See the file');
    down = false;
    await send(user);
    await screen.findByRole('heading', { name: 'Thank you' });
    expect(put).toHaveBeenCalledTimes(1);
    expect(put).toHaveBeenCalledWith('PUT https://storage.test/put', expect.any(File), { 'x-vercel-blob-access': 'private', 'x-content-type': 'application/pdf' });
    expect(bodies().at(-1).file).toEqual({ pathname: 'feedback/1.pdf', name: 'report.pdf' });
  });

  it('says so when the upload fails, and keeps the message', async () => {
    const user = userEvent.setup();
    put.mockReturnValue(403);
    renderWithApp(<FeedbackPage />, { route: '/feedback' });
    await user.type(screen.getByLabelText('Your message'), 'See the file');
    pick(file('report.pdf'));
    await send(user);
    expect(await screen.findByRole('alert')).toHaveTextContent('didn’t upload');
    expect(bodies()).toHaveLength(1);
  });
});

describe('Feedback inbox', () => {
  it('shows messages, opens an attachment and deletes after asking', async () => {
    const user = userEvent.setup();
    const item = { id: 'a1', at: Date.parse('2026-12-16T10:00:00Z'), kind: 'bug', message: 'It broke <b>here</b>', email: 'fan@example.com', page: '/live', browser: 'X', file: { name: 'shot.png', size: 2048 } };
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url, o) => {
      if (o.method === 'DELETE') return json({ ok: true });
      return json(String(url).includes('file=') ? { url: 'https://files.example.test/shot.png' } : { items: [item], files: true });
    });
    renderWithApp(<FeedbackInbox statsKey="k" />);
    expect(await screen.findByText('It broke <b>here</b>')).toBeInTheDocument();
    expect(fetchSpy.mock.calls[0][1].headers.Authorization).toBe('Bearer k');
    await user.click(screen.getByRole('button', { name: /shot\.png/ }));
    expect(await screen.findByRole('link', { name: 'Open attachment' })).toHaveAttribute('href', 'https://files.example.test/shot.png');
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    expect(fetchSpy.mock.calls.some(([, o]) => o.method === 'DELETE')).toBe(false);
    await user.click(screen.getByRole('button', { name: 'Delete for good' }));
    expect(await screen.findByText('No messages yet.')).toBeInTheDocument();
  });
});
