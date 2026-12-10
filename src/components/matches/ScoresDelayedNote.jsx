// Shown when the scores on screen may be behind: the scores provider (ESPN)
// isn't answering, so the list is the last good copy. The list stays usable;
// it keeps retrying by itself.
function clock(ms) {
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
}

export default function ScoresDelayedNote({ updatedAt }) {
  const at = updatedAt ? clock(updatedAt) : null;
  return (
    <p className="scores-delayed" role="status">
      <span className="scores-delayed-dot" aria-hidden="true" />
      <span>
        Scores may be a little behind{at ? <> (last updated <time className="tabular-nums">{at}</time>)</> : null}.
        {' '}The scores provider isn&apos;t answering right now; this updates by itself when it is back.
      </span>
    </p>
  );
}
