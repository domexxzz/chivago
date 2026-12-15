/**
 * Answering with a file, or with the piece of it that was asked for.
 *
 * BY RANGE. A phone's player asks for a clip in pieces (`Range: bytes=`) and
 * iOS will not play one from a server that answers the whole file to every
 * piece. From the object store the piece is streamed, never held: a clip is up
 * to 25 MB and this Worker has 128.
 *
 * REVALIDATED ON EVERY PLAY, never served from a cache on its own. A post an
 * admin has just hidden, or its author just deleted, must stop playing now and
 * not when somebody's browser gets round to it. The bytes behind an id never
 * change, so the tag answers a revalidation with a 304 and no bytes.
 */

import type { Context } from 'hono';
import { blobStore, openBlob, parseRange, sliceBytes, type BlobStore } from './blob-store.ts';

export interface MediaSource {
  mime: string;
  /** Where it is in the object store; null when the bytes are already here. */
  key: string | null;
  bytes: Uint8Array | null;
}

/** Null when the object store does not have the file, which the caller answers as 404. */
export async function sendMedia(
  c: Context, source: MediaSource, tag: string, store: BlobStore = blobStore(),
): Promise<Response | null> {
  const headers = {
    'access-control-allow-origin': '*',
    'cache-control': 'no-cache',
    etag: tag,
    'content-security-policy': "default-src 'none'",
    'x-content-type-options': 'nosniff',
  };
  if (c.req.header('if-none-match') === tag) return c.body(null, 304, headers);
  const wanted = parseRange(c.req.header('range'));
  const read = source.bytes ? sliceBytes(source.bytes, wanted) : await openBlob(store, source.key!, wanted);
  if (!read) return null;
  if (read === 'unsatisfiable') return c.body(null, 416, { ...headers, 'content-range': 'bytes */*' });
  const body = read.body instanceof Uint8Array ? new Uint8Array(read.body) : read.body;
  return c.body(body, wanted ? 206 : 200, {
    ...headers,
    'content-type': source.mime,
    'accept-ranges': 'bytes',
    'content-length': String(read.length),
    ...(wanted ? { 'content-range': `bytes ${read.offset}-${read.offset + read.length - 1}/${read.size}` } : {}),
  });
}
