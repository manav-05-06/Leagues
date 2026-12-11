import { MousePointer2, Eraser } from 'lucide-react';

// Plain colours, not CSS variables: the board image is made from this SVG
// on its own, without the page's styles.
const STYLE = {
  run: { color: '#ffd60a', dash: '1.6 1.1', label: 'Run' },
  pass: { color: '#ffffff', dash: null, label: 'Pass' },
};

const sx = (x) => (x / 100) * 68;
const sy = (y) => (y / 100) * 105;

/**
 * Runs (dashed, yellow) and passes (solid, white) drawn on the board, under
 * the players; the line being drawn shows as it is dragged.
 */
export default function DrawLayer({ drawings, sketch }) {
  const lines = sketch ? [...drawings, { ...sketch, id: 'sketch' }] : drawings;
  return (
    <g className="tactics-draw-layer" pointerEvents="none">
      <defs>
        {Object.entries(STYLE).map(([kind, st]) => (
          <marker
            key={kind}
            id={`tactics-arrow-${kind}`}
            viewBox="0 0 10 10"
            refX="7"
            refY="5"
            markerWidth="4"
            markerHeight="4"
            orient="auto-start-reverse"
          >
            <path d="M0,0 L10,5 L0,10 z" fill={st.color} stroke="none" />
          </marker>
        ))}
      </defs>
      {lines.map((d) => {
        const st = STYLE[d.kind] || STYLE.run;
        return (
          <line
            key={d.id}
            x1={sx(d.x1)}
            y1={sy(d.y1)}
            x2={sx(d.x2)}
            y2={sy(d.y2)}
            stroke={st.color}
            strokeWidth="0.7"
            strokeLinecap="round"
            strokeDasharray={st.dash || undefined}
            markerEnd={`url(#tactics-arrow-${d.kind})`}
            opacity={d.id === 'sketch' ? 0.7 : 0.95}
          />
        );
      })}
    </g>
  );
}

/** Above the pitch: move players, or draw runs and passes; clear the lines. */
export function DrawBar({ tool, onTool, count, onClear }) {
  const tools = [
    { key: 'move', label: 'Move players', icon: <MousePointer2 size={14} aria-hidden="true" /> },
    { key: 'run', label: 'Draw a run', icon: <span className="tactics-draw-swatch is-run" aria-hidden="true" /> },
    { key: 'pass', label: 'Draw a pass', icon: <span className="tactics-draw-swatch is-pass" aria-hidden="true" /> },
  ];
  return (
    <div className="tactics-draw-bar">
      <div className="tactics-draw-tools" role="group" aria-label="Pitch tool">
        {tools.map((t) => (
          <button key={t.key} type="button" aria-pressed={tool === t.key} onClick={() => onTool(t.key)}>
            {t.icon}
            <span>{t.label}</span>
          </button>
        ))}
      </div>
      <button type="button" className="tactics-draw-clear" onClick={onClear} disabled={!count}>
        <Eraser size={14} aria-hidden="true" /> Clear lines{count ? ` (${count})` : ''}
      </button>
      <p className="tactics-draw-hint" aria-live="polite">
        {tool === 'move'
          ? 'Drag players to move them. Undo takes back a line too.'
          : `Drag on the pitch, or from a player, to draw a ${tool}.`}
      </p>
    </div>
  );
}
