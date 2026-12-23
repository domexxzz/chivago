/**
 * Tell the server a Local Picks card was used.
 *
 * Dialling, opening a page and opening the navigator all happen without the
 * server, so it learns of them only from here. Failures are swallowed on
 * purpose, as they are on a shop's own profile: a count that cannot be written
 * must never stand between a person and a phone call.
 */
import type { LocalPickTapKind } from '@chivago/core';

import { api } from '../../api/client.ts';

export function countTap(pickId: string, kind: LocalPickTapKind): void {
  void api.recordLocalPickTap(pickId, kind).catch(() => {});
}
