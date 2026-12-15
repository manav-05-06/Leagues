import { lazy, Suspense } from 'react';
import ErrorBoundary from '../ErrorBoundary.jsx';
import '../live/LiveMatch.css';

// Three.js is big: load it only when someone opens the 3D view.
const Shots3D = lazy(() => import('./Shots3D.jsx'));

export function ShotViewSwitch({ view, onChange, label }) {
  return (
    <div className="mc-seg shot-view-switch" role="group" aria-label={label}>
      <button type="button" aria-pressed={view === '2d'} onClick={() => onChange('2d')}>2D</button>
      <button type="button" aria-pressed={view === '3d'} onClick={() => onChange('3d')}>3D</button>
    </div>
  );
}

export function LazyShots3D(props) {
  return (
    <ErrorBoundary variant="inline" label="the 3D view">
      <Suspense fallback={<p className="p3d-loading">Loading 3D view…</p>}>
        <Shots3D {...props} />
      </Suspense>
    </ErrorBoundary>
  );
}
