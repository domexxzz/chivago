/**
 * Epidemic Sound's Partner Content API, as ChivarGo uses it: a few featured
 * collections to choose music from, one track's details, the download a clip
 * is filmed to, and a report when a clip with a track in it leaves the app.
 * https://developers.epidemicsound.com/docs/
 *
 * THE KEY IS CHIVARGO'S AND STAYS ON THE SERVER. It goes out as a bearer
 * token to api.epidemicsound.com and nowhere else, and no error says it.
 *
 * WHAT COMES BACK IS NOT TRUSTED. Every field is read for its type before it
 * is used, and a track that is not what it should be is left out rather than
 * half shown.
 *
 * MONEY. Each download costs credits (1,000 on every plan, about 25 on the
 * free one), so community-music.ts keeps the address a download gives for as
 * long as it lasts and counts how many it paid for in a day.
 */

import { createHash } from 'node:crypto';

export const EPIDEMIC_ORIGIN = 'https://api.epidemicsound.com';
const TIMEOUT_MS = 10_000;
const TRACK_ID = /^[0-9A-Za-z_-]{1,64}$/;
const NAME_MAX = 120;

export type Send = (url: string, init: RequestInit) => Promise<Response>;

export interface EpidemicTrack {
  id: string;
  title: string;
  /** Everyone named as making it, together. */
  artist: string;
  cover: string | null;
  seconds: number;
}

export interface EpidemicCollection {
  id: string;
  name: string;
  tracks: EpidemicTrack[];
}

export interface EpidemicDownload {
  /** Signed: anybody holding it can download the track until `expiresAt`. Never logged. */
  url: string;
  expiresAt: string;
}

/** Where a clip went when it left the app, as Epidemic Sound names the places. */
export const EXPORT_PLATFORMS = ['INSTAGRAM', 'FACEBOOK', 'TIKTOK', 'YOUTUBE', 'OTHER', 'LOCAL'] as const;
export type ExportPlatform = typeof EXPORT_PLATFORMS[number];

export class EpidemicRefused extends Error {
  readonly status: number;
  constructor(status: number, message: string) {
    super(message);
    this.name = 'EpidemicRefused';
    this.status = status;
  }
}

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null;
const text = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim().slice(0, NAME_MAX);
  return trimmed.length > 0 ? trimmed : null;
};
const secure = (value: unknown): string | null => (typeof value === 'string' && value.startsWith('https://') ? value : null);

function coverOf(images: unknown): string | null {
  if (!isRecord(images)) return null;
  return secure(images.S) ?? secure(images.M) ?? secure(images.default);
}

/**
 * One track, or null for one that cannot be offered: a preview that cannot be
 * downloaded, one marked explicit (this is a family app on a tourist island),
 * or anything that is not a track at all.
 */
export function trackOf(raw: unknown): EpidemicTrack | null {
  if (!isRecord(raw) || raw.isPreviewOnly === true || raw.isExplicit === true) return null;
  const id = typeof raw.id === 'string' && TRACK_ID.test(raw.id) ? raw.id : null;
  const title = text(raw.title);
  const seconds = typeof raw.length === 'number' && Number.isFinite(raw.length) && raw.length > 0 ? raw.length : null;
  if (!id || !title || !seconds) return null;
  const artists = Array.isArray(raw.mainArtists) ? raw.mainArtists.map(text).filter((name): name is string => name !== null) : [];
  return { id, title, artist: text(artists.join(', ')) ?? 'Epidemic Sound', cover: coverOf(raw.images), seconds };
}

export function collectionOf(raw: unknown): EpidemicCollection | null {
  if (!isRecord(raw)) return null;
  const id = text(raw.id);
  const name = text(raw.name);
  if (!id || !name) return null;
  const tracks = Array.isArray(raw.tracks) ? raw.tracks.map(trackOf).filter((track): track is EpidemicTrack => track !== null) : [];
  return { id, name, tracks };
}

function downloadOf(raw: unknown): EpidemicDownload | null {
  if (!isRecord(raw)) return null;
  const url = secure(raw.url);
  const expires = typeof raw.expires === 'string' ? Date.parse(raw.expires) : Number.NaN;
  return url && Number.isFinite(expires) ? { url, expiresAt: new Date(expires).toISOString() } : null;
}

/**
 * Who a report is about, as a name that is always the same for one person and
 * cannot be traced back to them: Epidemic Sound counts use per person, and has
 * no need to know who the person is.
 */
export const partnerUserOf = (userId: string): string =>
  createHash('sha256').update(`chivargo-epidemic:${userId}`).digest('hex').slice(0, 32);

export interface EpidemicApi {
  collections: (limit: number) => Promise<EpidemicCollection[]>;
  track: (id: string) => Promise<EpidemicTrack | null>;
  download: (id: string) => Promise<EpidemicDownload>;
  reportExport: (trackIds: readonly string[], platform: ExportPlatform, partnerUser: string) => Promise<void>;
}

export function epidemicApi(key: string, send: Send = (url, init) => fetch(url, init)): EpidemicApi {
  const call = async (path: string, init: RequestInit = {}, read = true): Promise<unknown> => {
    const res = await send(`${EPIDEMIC_ORIGIN}${path}`, {
      ...init,
      headers: { authorization: `Bearer ${key}`, accept: 'application/json', ...(init.headers as Record<string, string> | undefined) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    // The path without its query: a track id is fine to log, a search would not be.
    if (!res.ok) throw new EpidemicRefused(res.status, `Epidemic Sound answered ${res.status} to ${path.split('?')[0]}`);
    return read ? res.json() : undefined;
  };
  return {
    collections: async (limit) => {
      const body = await call(`/v0/collections?limit=${limit}`);
      const listed = isRecord(body) && Array.isArray(body.collections) ? body.collections : [];
      return listed.map(collectionOf).filter((found): found is EpidemicCollection => found !== null);
    },
    track: async (id) => {
      const body = await call(`/v0/tracks/metadata?trackId=${encodeURIComponent(id)}`);
      return Array.isArray(body) ? trackOf(body[0]) : null;
    },
    download: async (id) => {
      const found = downloadOf(await call(`/v0/tracks/${encodeURIComponent(id)}/download?format=mp3&quality=normal`));
      // Not EpidemicRefused: it said yes, so the download may have been paid for (community-music.ts).
      if (!found) throw Object.assign(new Error('Epidemic Sound answered a download with no address in it'), { name: 'EpidemicUnreadable' });
      return found;
    },
    reportExport: async (trackIds, platform, partnerUser) => {
      await call('/v0/usage', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-partner-user-id': partnerUser },
        body: JSON.stringify({ eventType: 'EXPORTED', platform, trackIds }),
      }, false);
    },
  };
}
