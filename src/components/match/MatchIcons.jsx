// Small football icons for the match popup (replace the old emojis).

export function BallIcon({ className = '', size = 14 }) {
  return (
    <svg className={className} width={size} height={size} viewBox="0 0 16 16" aria-hidden="true" fill="none">
      <circle cx="8" cy="8" r="6.6" stroke="currentColor" strokeWidth="1.3" />
      <path d="M8 4.6 10.9 6.7 9.8 10.1H6.2L5.1 6.7Z" fill="currentColor" />
      <path d="M8 4.6V1.6M10.9 6.7l2.8-1M9.8 10.1l1.8 2.4M6.2 10.1l-1.8 2.4M5.1 6.7l-2.8-1" stroke="currentColor" strokeWidth="1" />
    </svg>
  );
}

export function CardIcon({ colour = 'yellow', size = 12 }) {
  return (
    <svg width={size * 0.75} height={size} viewBox="0 0 9 12" aria-hidden="true">
      <rect x="0.5" y="0.5" width="8" height="11" rx="1.2" fill={colour === 'red' ? 'var(--live)' : '#f5c518'} />
    </svg>
  );
}
