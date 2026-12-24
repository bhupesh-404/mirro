import { useSyncExternalStore } from 'react';
import type { Size } from '../model/geometry';

let size: Size = { width: window.innerWidth, height: window.innerHeight };

function subscribe(listener: () => void) {
  const onResize = () => {
    size = { width: window.innerWidth, height: window.innerHeight };
    listener();
  };
  window.addEventListener('resize', onResize);
  return () => window.removeEventListener('resize', onResize);
}

export function useWindowSize(): Size {
  return useSyncExternalStore(subscribe, () => size);
}
