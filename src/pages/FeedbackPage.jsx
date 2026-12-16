import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { CircleCheck, Paperclip, X } from 'lucide-react';
import { useDocumentHead } from '../hooks/useDocumentHead.js';
import { paths } from '../routes.js';
import { KINDS, MAX_EMAIL, MAX_MESSAGE, FILE_ACCEPT, cleanFeedback, cleanPage, fileProblem, fileType, formatBytes } from '../ui/feedback.js';
import './FeedbackPage.css';

async function ask(body) {
  let res;
  try {
    res = await fetch('/api/feedback', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  } catch {
    throw new Error('Couldn’t reach the site. Check your connection and try again.');
  }
  const data = await res.json().catch(() => null);
  if (!res.ok || !data) throw new Error(data?.error || 'That didn’t go through. Please try again in a few minutes.');
  return data;
}

/** PUTs a file to a signed storage link. XMLHttpRequest, because fetch can't report upload progress. */
function putFile(url, file, { onProgress, signal }) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('x-vercel-blob-access', 'private');
    xhr.setRequestHeader('x-content-type', fileType(file.name));
    xhr.upload.onprogress = (e) => { if (e.lengthComputable) onProgress(Math.round((e.loaded / e.total) * 100)); };
    xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`Storage answered ${xhr.status}`)));
    xhr.onerror = () => reject(new Error('Network error'));
    xhr.onabort = () => reject(new Error('Cancelled'));
    signal.addEventListener('abort', () => xhr.abort(), { once: true });
    if (signal.aborted) reject(new Error('Cancelled'));
    else xhr.send(file);
  });
}

/** Puts the file straight into storage (too big to go through our server). Resolves to its place there. */
async function uploadFile(file, { onProgress, signal }) {
  const { pathname, url } = await ask({ action: 'upload', name: file.name, size: file.size });
  try {
    await putFile(url, file, { onProgress, signal });
  } catch (err) {
    if (signal.aborted) throw err;
    throw new Error('The attachment didn’t upload. Try again, or remove it and send just the message.', { cause: err });
  }
  return pathname;
}

function Attachment({ file, progress, busy, onRemove }) {
  const preview = useMemo(() => (/^image\/(png|jpeg|webp|gif)$/.test(fileType(file.name)) ? URL.createObjectURL(file) : ''), [file]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);
  return (
    <div className="fb-file">
      {preview ? <img src={preview} alt="" /> : <Paperclip size={20} aria-hidden="true" />}
      <span className="fb-file-text">
        <span className="fb-file-name">{file.name}</span>
        <span className="fb-note">{progress == null ? formatBytes(file.size) : `Uploading ${progress}%`}</span>
      </span>
      <button type="button" className="fb-remove" onClick={onRemove} disabled={busy} aria-label={`Remove ${file.name}`}><X size={18} aria-hidden="true" /></button>
      {progress != null && <progress max="100" value={progress} aria-label="Upload progress" />}
    </div>
  );
}

/** /feedback: a message to the site's owner, with one attachment if it helps. Read on /stats. */
export default function FeedbackPage() {
  useDocumentHead({ kind: 'static', page: 'feedback' });
  const from = cleanPage(useLocation().state?.from);
  const [kind, setKind] = useState('bug');
  const [message, setMessage] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [file, setFile] = useState(null);
  const [fileError, setFileError] = useState('');
  const [progress, setProgress] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState(false);
  const pickRef = useRef(null);
  const doneRef = useRef(null);
  const uploaded = useRef(null); // { file, pathname }: a second try doesn't upload it again
  const abort = useRef(null);
  useEffect(() => () => abort.current?.abort(), []);
  useEffect(() => { if (sent) doneRef.current?.focus(); }, [sent]);

  const choose = (next) => {
    if (pickRef.current) pickRef.current.value = ''; // so the same file can be picked again
    if (!next) return;
    const problem = fileProblem(next);
    setFileError(problem);
    if (!problem) setFile(next);
  };

  const submit = async (e) => {
    e.preventDefault();
    if (busy) return;
    const { error: problem, value } = cleanFeedback({ kind, message, email, page: from });
    setError(problem || '');
    if (problem) return;
    setBusy(true);
    try {
      let attached = null;
      if (file) {
        if (uploaded.current?.file !== file) {
          abort.current = new AbortController();
          setProgress(0);
          uploaded.current = { file, pathname: await uploadFile(file, { onProgress: setProgress, signal: abort.current.signal }) };
        }
        attached = { pathname: uploaded.current.pathname, name: file.name };
      }
      await ask({ ...value, website, file: attached });
      setSent(true);
    } catch (err) {
      if (!abort.current?.signal.aborted) setError(err.message);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  const again = () => {
    setMessage('');
    setFile(null);
    uploaded.current = null;
    setSent(false);
  };

  if (sent) {
    return (
      <div className="content-layout">
        <div className="fb">
          <div className="fb-card fb-done">
            <CircleCheck size={36} aria-hidden="true" />
            <h1 className="fb-title" ref={doneRef} tabIndex={-1}>Thank you</h1>
            <p>Your feedback has been sent{email.trim() ? '. If it needs a reply, we’ll write to your email' : ''}.</p>
            <div className="fb-actions">
              <Link className="fb-btn fb-btn-primary" to={from || paths.home()}>{from ? 'Back to where you were' : 'Back to scores'}</Link>
              <button type="button" className="fb-btn" onClick={again}>Send another</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="content-layout">
      <div className="fb">
        <header>
          <h1 className="fb-title">Feedback</h1>
          <p className="fb-lead">Found a problem, a wrong score or something you’d like to see? Tell us. Every message is read.</p>
        </header>
        <form className="fb-card" onSubmit={submit} noValidate>
          <fieldset className="fb-kinds">
            <legend>What is it about?</legend>
            {KINDS.map((k) => (
              <label key={k.id} className="fb-kind">
                <input type="radio" name="kind" value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} />
                <span>{k.label}</span>
              </label>
            ))}
          </fieldset>

          <label className="fb-field">
            <span>Your message</span>
            <textarea rows={6} maxLength={MAX_MESSAGE} value={message} onChange={(e) => setMessage(e.target.value)} required placeholder="What happened, or what would make the site better?" />
          </label>

          <div className="fb-field">
            <span id="fb-file-label">Attachment <small>(optional)</small></span>
            {file ? (
              <Attachment file={file} progress={progress} busy={busy} onRemove={() => { setFile(null); setFileError(''); }} />
            ) : (
              <label className="fb-btn fb-pick">
                <Paperclip size={18} aria-hidden="true" /> Add a screenshot or file
                <input ref={pickRef} type="file" accept={FILE_ACCEPT} aria-labelledby="fb-file-label" aria-describedby="fb-file-note" onChange={(e) => choose(e.target.files?.[0])} />
              </label>
            )}
            <span id="fb-file-note" className="fb-note">One photo, video, PDF or text file, 10 MB at most.</span>
            {fileError && <p className="fb-error" role="alert">{fileError}</p>}
          </div>

          <label className="fb-field">
            <span>Email <small>(optional, if you’d like a reply)</small></span>
            <input type="email" autoComplete="email" maxLength={MAX_EMAIL} value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>

          {/* For scripts that fill in every box; people never see it. */}
          <label className="fb-trap" aria-hidden="true">
            Website <input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
          </label>

          {error && <p className="fb-error" role="alert">{error}</p>}
          <button type="submit" className="fb-btn fb-btn-primary" disabled={busy}>{busy ? 'Sending…' : 'Send feedback'}</button>
          <p className="fb-note">
            We also receive your browser’s name and version{from && <>, and the page you came from (<code>{from}</code>)</>}. <Link to={paths.privacy()}>How it’s kept</Link>
          </p>
        </form>
      </div>
    </div>
  );
}
