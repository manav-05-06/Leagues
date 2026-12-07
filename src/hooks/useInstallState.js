import { useSyncExternalStore } from 'react';
import { installState, subscribeInstall } from '../pwa.js';

/** 'prompt' | 'ios' | null: re-renders when the browser offers (or withdraws) installing. */
export function useInstallState() {
  return useSyncExternalStore(subscribeInstall, installState, () => null);
}
