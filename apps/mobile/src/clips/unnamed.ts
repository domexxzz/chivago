import React from 'react';

import { api } from '../api/client.ts';
import { readSlot, writeSlot } from '../state/slot.ts';

/** The account on this phone that was asked for a name and would rather not. Another account is asked for its own. */
const SLOT = 'chivago.clipName';

export const declineName = (userId: string): Promise<void> => writeSlot(SLOT, userId);

/**
 * The id of an account to ask for a name before its clip goes up, or null when
 * there is nothing to ask: it has a name, it has said no, or it could not be
 * read. Not knowing is no reason to stop somebody posting.
 */
export function useUnnamed(off: boolean): [string | null, () => void] {
  const [userId, setUserId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (off) return undefined;
    let here = true;
    void (async () => {
      const account = await api.account();
      if (!account.ok || account.data.displayName !== null) return;
      if (await readSlot(SLOT) === account.data.userId) return;
      if (here) setUserId(account.data.userId);
    })();
    return () => { here = false; };
  }, [off]);
  return [userId, () => setUserId(null)];
}
