import { useEffect, useSyncExternalStore } from 'react';

let count = 0;
const listeners = new Set<() => void>();
const change = (by: number) => {
  count += by;
  listeners.forEach((listener) => listener());
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
};

/** Every native Modal reports itself here while it is up, its exit animation included. */
export const useReportPopup = (open: boolean) => {
  useEffect(() => {
    if (!open) return;
    change(1);
    return () => change(-1);
  }, [open]);
};

/** iOS drops a Modal shown over another one and then leaves the app untouchable, so ask first. */
export const useAnyPopupOpen = () => useSyncExternalStore(subscribe, () => count > 0);
