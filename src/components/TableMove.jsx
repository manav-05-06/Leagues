/**
 * "▲2" / "▼1": how far a live score has moved a team from its official
 * league position. Nothing when it hasn't moved.
 */
export default function TableMove({ rank, prevRank, className = '' }) {
  if (rank == null || prevRank == null || rank === prevRank) return null;
  const up = rank < prevRank;
  const by = Math.abs(prevRank - rank);
  const label = `${up ? 'up' : 'down'} ${by} from ${prevRank}`;
  return (
    <span
      className={`table-move ${up ? 'is-up' : 'is-down'} ${className}`.trim()}
      aria-label={label}
      title={`As it stands: ${ordinal(rank)} in the table (${label})`}
    >
      {up ? '▲' : '▼'}{by}
    </span>
  );
}

function ordinal(n) {
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return `${n}${s[(v - 20) % 10] || s[v] || s[0]}`;
}
