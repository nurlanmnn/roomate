import { useState } from 'react';

/**
 * True once the last open debt is paid while the screen is there, so the stamp comes down then and
 * not each time the screen opens. `open` is undefined until the debts are known.
 */
export const useJustSettled = (key: string | undefined, open: number | undefined) => {
  const [seen, setSeen] = useState({ key, open, justSettled: false });
  if (seen.key !== key || seen.open !== open) {
    const next = { key, open, justSettled: seen.key === key && Boolean(seen.open) && open === 0 };
    setSeen(next);
    return next.justSettled;
  }
  return seen.justSettled;
};
