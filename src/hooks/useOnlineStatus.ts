import { useSyncExternalStore } from 'react';

/**
 * Live online/offline status. The listeners are registered once and shared by
 * every hook instance; components re-render automatically when connectivity
 * flips so the offline banner can appear/disappear app-wide.
 */

function subscribe(callback: () => void): () => void {
  window.addEventListener('online', callback);
  window.addEventListener('offline', callback);
  return () => {
    window.removeEventListener('online', callback);
    window.removeEventListener('offline', callback);
  };
}

function getSnapshot(): boolean {
  return navigator.onLine;
}

function getServerSnapshot(): boolean {
  return true;
}

export function useOnlineStatus(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
