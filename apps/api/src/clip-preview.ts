/**
 * What a clip's link shows in a LINE chat or a Facebook post.
 *
 * A clip's address is the app's own page with a query on it, and the app is
 * drawn in the browser. LINE and Facebook do not run it: they read the tags in
 * the page and nothing else, so every clip arrived as a bare link. The Worker
 * writes the clip into those tags before the page leaves it.
 *
 * ITS OWN FILE SO IT CAN BE TESTED, like `served-from-export.ts`: `worker.ts`
 * cannot be loaded by the node test runner.
 *
 * ONLY WHAT IS ON THE CLIP ALREADY: its cover, the name its author shows, and
 * the place. Not the words, which nobody asked to have read out in a chat.
 * A hidden or deleted clip has no preview. What LINE and Facebook kept from an
 * earlier one is theirs, and the privacy policy says so.
 */

import { blobStore, openBlob, type BlobStore } from './blob-store.ts';
import { locateCommunityMedia, type CommunityMediaSource } from './community-service.ts';
import { row, type DB } from './db.ts';
import { esc } from './guide-pages.ts';
import { imageSize } from './image-size.ts';

export interface ClipPreview {
  id: string;
  author: string;
  place: string | null;
  /** The cover, and its size when it could be read. Null for a clip without one. */
  image: { path: string; width: number | null; height: number | null } | null;
}

/** The clip an address opens, in the one shape the app shares (`clips/link.ts`). */
export function clipInAddress(url: URL): string | null {
  const id = url.pathname === '/' ? url.searchParams.get('clip') : null;
  return id && /^[a-z0-9-]{1,64}$/.test(id) ? id : null;
}

/** Enough of a picture to reach its size: covers are cleaned, so little comes before it. */
const HEAD_BYTES = 64 * 1024;

/** A picture's first bytes, or null when the store does not have it. */
async function headOf(source: CommunityMediaSource, store: BlobStore): Promise<Uint8Array | null> {
  if (!source.key) return source.bytes;
  const read = await openBlob(store, source.key, { offset: 0, length: HEAD_BYTES });
  if (!read || read === 'unsatisfiable') return null;
  return read.body instanceof Uint8Array ? read.body : new Uint8Array(await new Response(read.body).arrayBuffer());
}

async function imageOf(db: DB, id: string, mime: string, store: BlobStore): Promise<ClipPreview['image']> {
  const which = mime.startsWith('image/') ? 'media' : 'cover';
  const source = locateCommunityMedia(db, id, which);
  if (!source) return null;
  const path = `/community/media/${id}${which === 'cover' ? '/cover' : ''}`;
  try {
    const head = await headOf(source, store);
    if (!head) return null;
    const size = imageSize(head);
    return { path, width: size?.width ?? null, height: size?.height ?? null };
  } catch (err) {
    console.error('[chivago] clip preview: the size of the cover could not be read', id, err);
    return { path, width: null, height: null };
  }
}

export async function clipPreview(db: DB, id: string, store: BlobStore = blobStore()): Promise<ClipPreview | null> {
  const clip = row<{ author: string; place: string | null; mime: string }>(db.prepare(
    `SELECT u.display_name AS author, pl.name_th AS place, p.media_mime AS mime
       FROM community_posts p
       JOIN users u ON u.id=p.author_id
       LEFT JOIN places pl ON pl.id=p.place_id AND pl.admin_hidden_at IS NULL
      WHERE p.id=? AND p.hidden_at IS NULL AND p.media_mime IS NOT NULL`,
  ).get(id));
  if (!clip) return null;
  return { id, author: clip.author, place: clip.place, image: await imageOf(db, id, clip.mime, store) };
}

/** Around the tags in `apps/mobile/public/index.html` that a clip's take the place of. */
const OPEN = '<!-- share-card -->';
const CLOSE = '<!-- /share-card -->';

/** The site's own card, for a clip with no cover. */
const SITE_CARD = { path: '/th/img/og.jpg', width: 1200, height: 630 };

/**
 * The app's page, with this clip in its share tags.
 *
 * THE SIZE IS NOT DECORATION. Facebook shows no picture to the first person
 * who shares a page unless the tags say how big it is, and the app's Facebook
 * button makes the person pressing it that first person.
 */
export function withClipPreview(html: string, clip: ClipPreview, origin: string): string {
  const open = html.indexOf(OPEN);
  const close = html.indexOf(CLOSE, open);
  if (open < 0 || close < 0) return html;
  const title = `${clip.author} · ${clip.place ?? 'ChivarGo'}`;
  const image = clip.image ?? SITE_CARD;
  const tag = (name: string, content: string) => `<meta property="${name}" content="${esc(content)}" />`;
  const card = [
    tag('og:type', 'website'),
    tag('og:site_name', 'ChivarGo'),
    tag('og:url', `${origin}/?clip=${clip.id}`),
    tag('og:title', title),
    tag('og:description', 'ดูคลิปนี้ใน ChivarGo · Watch this clip on ChivarGo'),
    tag('og:image', origin + image.path),
    ...(image.width && image.height
      ? [tag('og:image:width', String(image.width)), tag('og:image:height', String(image.height))] : []),
    tag('og:image:alt', title),
    '<meta name="twitter:card" content="summary_large_image" />',
  ];
  return `${html.slice(0, open + OPEN.length)}\n    ${card.join('\n    ')}\n    ${html.slice(close)}`;
}
