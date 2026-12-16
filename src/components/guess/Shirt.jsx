import { textOn } from '../../utils/teamColors.js';

const hex = (c) => `#${String(c).replace('#', '')}`;

/** A football shirt with a number: in the team's colours, or plain while the team is a secret. */
export default function Shirt({ team, number, className = '' }) {
  const body = team?.color ? hex(team.color) : '#d9d9dc';
  const trim = team?.alt ? hex(team.alt) : '#a9a9ae';
  return (
    <svg viewBox="0 0 100 92" className={`gs-kit ${className}`} aria-hidden="true">
      <path d="M33 4 8 16 0 42l16 6 5-9v49h58V39l5 9 16-6-8-26L67 4c-4 8-30 8-34 0Z" fill={body} stroke="rgba(255,255,255,.45)" strokeWidth="1.5" strokeLinejoin="round" />
      <path d="M33 4c4 8 30 8 34 0l5 2.500c-6 12-38 12-44 0ZM0 42l16 6 2.500-5L2 36.500ZM100 42l-16 6-2.500-5L98 36.500Z" fill={trim} />
      {number != null && (
        <text x="50" y="66" textAnchor="middle" fontSize="38" fontFamily="var(--font-display)" fill={textOn(body)}>{number}</text>
      )}
    </svg>
  );
}
