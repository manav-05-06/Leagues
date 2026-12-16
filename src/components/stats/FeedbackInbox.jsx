import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Paperclip, Trash2 } from 'lucide-react';
import { formatBytes, kindLabel } from '../../ui/feedback.js';
import './FeedbackInbox.css';

async function ask(key, query = '', method = 'GET') {
  const res = await fetch(`/api/feedback${query}`, { method, headers: { Authorization: `Bearer ${key}` }, cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || `Couldn’t load the feedback (${res.status}).`);
  return data;
}

function Message({ item, statsKey, onDeleted }) {
  const [state, setState] = useState(''); // '', 'sure', 'busy'
  const [link, setLink] = useState('');
  const [error, setError] = useState('');
  const run = async (job) => {
    setState('busy');
    setError('');
    try { await job(); } catch (err) { setError(err.message); }
    setState('');
  };
  return (
    <li className="fi-item">
      <div className="fi-head">
        <strong>{kindLabel(item.kind)}</strong>
        <time dateTime={new Date(item.at).toISOString()}>{new Date(item.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</time>
      </div>
      <p className="fi-message">{item.message}</p>
      <dl className="fi-facts">
        {item.email && <div><dt>Reply to</dt><dd><a href={`mailto:${item.email}`}>{item.email}</a></dd></div>}
        {item.page && <div><dt>Came from</dt><dd><Link to={item.page}>{item.page}</Link></dd></div>}
        {item.browser && <div><dt>Browser</dt><dd>{item.browser}</dd></div>}
      </dl>
      {error && <p className="st-error" role="alert">{error}</p>}
      <div className="st-actions">
        {/* Two steps: phones block a new tab that opens after waiting for the server. */}
        {item.file && (link
          ? <a className="st-btn st-btn-primary" href={link} target="_blank" rel="noreferrer" onClick={() => setTimeout(() => setLink(''), 0)}>Open attachment</a>
          : (
            <button type="button" className="st-btn" disabled={state === 'busy'} onClick={() => run(async () => setLink((await ask(statsKey, `?file=${item.id}`)).url))}>
              <Paperclip size={16} aria-hidden="true" /> <span className="fi-file">{item.file.name}</span> ({formatBytes(item.file.size)})
            </button>
          ))}
        {state === 'sure' ? (
          <>
            <button type="button" className="st-btn fi-delete" onClick={() => run(async () => { await ask(statsKey, `?id=${item.id}`, 'DELETE'); onDeleted(item.id); })}>Delete for good</button>
            <button type="button" className="st-btn" onClick={() => setState('')}>Keep</button>
          </>
        ) : (
          <button type="button" className="st-btn" disabled={state === 'busy'} onClick={() => setState('sure')}><Trash2 size={16} aria-hidden="true" /> Delete</button>
        )}
      </div>
    </li>
  );
}

/** The messages sent from /feedback, for the owner (api/feedback.js). */
export default function FeedbackInbox({ statsKey }) {
  const client = useQueryClient();
  const queryKey = ['site-feedback', statsKey];
  const { data, error, isLoading, refetch } = useQuery({ queryKey, queryFn: () => ask(statsKey), retry: false, staleTime: 60 * 1000 });
  const items = data?.items ?? [];
  const onDeleted = (id) => client.setQueryData(queryKey, (d) => d && { ...d, items: d.items.filter((i) => i.id !== id) });
  return (
    <section className="st-card" aria-labelledby="st-fb-h">
      <div className="st-card-head">
        <h2 id="st-fb-h" className="st-h2">Feedback{items.length ? ` (${items.length})` : ''}</h2>
        <span className="st-card-note">newest first, up to 100</span>
      </div>
      {data && !data.files && <p className="st-error">Visitors can’t add attachments yet: connect a private Blob store to the project in Vercel (Storage), then redeploy the newest version.</p>}
      {isLoading && <p className="st-empty">Loading…</p>}
      {error && <><p className="st-error" role="alert">{error.message}</p><div className="st-actions"><button type="button" className="st-btn" onClick={() => refetch()}>Try again</button></div></>}
      {data && !items.length && <p className="st-empty">No messages yet.</p>}
      {items.length > 0 && <ul className="fi-list">{items.map((item) => <Message key={item.id} item={item} statsKey={statsKey} onDeleted={onDeleted} />)}</ul>}
    </section>
  );
}
