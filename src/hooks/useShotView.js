import { useState } from 'react';

/** '2d' or '3d', remembered on this device. */
export function useShotView(storageKey) {
  const [view, setView] = useState(() => {
    try {
      return localStorage.getItem(storageKey) === '3d' ? '3d' : '2d';
    } catch {
      return '2d';
    }
  });
  const change = (next) => {
    setView(next);
    try {
      localStorage.setItem(storageKey, next);
    } catch {
      // private browsing: just don't remember it
    }
  };
  return [view, change];
}
