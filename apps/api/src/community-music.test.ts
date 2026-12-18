/** Music from Epidemic Sound: the switch, the shelf, paying for downloads, and clips filmed to a track. */

import { strict as assert } from 'node:assert';
import { afterEach, beforeEach, describe, test } from 'node:test';
import { musicSoundKey } from '@chivago/core';

import { openTestDb, type DB } from './db-node.ts';
import type { BlobStore } from './blob-store.ts';
import { SoundUnavailable, communityPost, createCommunityPost } from './community-service.ts';
import { DEFAULT_DOWNLOADS_PER_DAY, NEW_TRACKS_PER_PERSON_PER_DAY, SHELF_MS, musicConfig, musicLibrary, type MusicConfig } from './community-music.ts';
import { soundToKeep } from './community-sounds.ts';

let db: DB;
const start = Date.parse('2026-12-19T03:00:00.000Z');
let clock = start;
const CFG: MusicConfig = { key: 'epidemic_live_test', downloadsPerDay: 2 };
const webm = () => Buffer.from([0x1a, 0x45, 0xdf, 0xa3, 1, 2, 3, 4]);
const store = (): BlobStore => ({ put: async () => {}, get: async () => null, delete: async () => {} });

const track = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: `Song ${id}`, mainArtists: ['Ana Sol'], length: 120, images: {}, ...over,
});

/** A pretend Epidemic Sound, counting what it is asked for. Its addresses last `lasts`. */
function epidemic(collections = [{ id: 'c1', name: 'Beach Days', tracks: [track('t1'), track('t2'), track('t3')] }], lasts = 24 * 3600_000) {
  const asked: string[] = [];
  let fail = 0;
  const send = async (url: string, init: RequestInit) => {
    const path = url.replace('https://api.epidemicsound.com', '');
    asked.push(`${init.method ?? 'GET'} ${path.split('?')[0]}`);
    if (fail) return new Response('{}', { status: fail });
    if (path.startsWith('/v0/collections')) return Response.json({ collections });
    if (path.startsWith('/v0/tracks/metadata')) return Response.json([]);
    const download = /^\/v0\/tracks\/([^/]+)\/download/.exec(path);
    if (download) return Response.json({ url: `https://cdn.example/${download[1]}.mp3?sig=x`, expires: new Date(clock + lasts).toISOString() });
    if (path === '/v0/usage') return new Response(null, { status: 204 });
    return new Response('{}', { status: 404 });
  };
  return { asked, send, failWith: (status: number) => { fail = status; } };
}

beforeEach(() => {
  db = openTestDb();
  clock = start;
  for (const [id, name] of [['ana', 'Ana'], ['bo', 'Bo']]) {
    db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)').run(id, name, new Date(start).toISOString());
  }
});

describe('the switch', () => {
  test('music is on only when it is switched on and the key is set', () => {
    assert.equal(musicConfig({}), null);
    assert.equal(musicConfig({ CHIVAGO_EPIDEMIC: '1' }), null);
    assert.equal(musicConfig({ CHIVAGO_EPIDEMIC: '0', CHIVAGO_EPIDEMIC_KEY: 'k' }), null);
    assert.deepEqual(musicConfig({ CHIVAGO_EPIDEMIC: '1', CHIVAGO_EPIDEMIC_KEY: ' k ' }), { key: 'k', downloadsPerDay: DEFAULT_DOWNLOADS_PER_DAY });
    assert.equal(musicConfig({ CHIVAGO_EPIDEMIC: '1', CHIVAGO_EPIDEMIC_KEY: 'k', CHIVAGO_EPIDEMIC_DOWNLOADS_PER_DAY: '200' })?.downloadsPerDay, 200);
    assert.equal(musicConfig({ CHIVAGO_EPIDEMIC: '1', CHIVAGO_EPIDEMIC_KEY: 'k', CHIVAGO_EPIDEMIC_DOWNLOADS_PER_DAY: 'lots' })?.downloadsPerDay, DEFAULT_DOWNLOADS_PER_DAY);
  });
});

describe('the shelf', () => {
  test('is asked for once an hour, as Epidemic Sound allows it to be kept, and keeps only collections with music in them', async () => {
    const es = epidemic([{ id: 'c1', name: 'Beach Days', tracks: [track('t1')] }, { id: 'c2', name: 'Empty', tracks: [] }]);
    const music = musicLibrary(es.send, () => clock);
    assert.deepEqual((await music.shelf(CFG)).map(({ name }) => name), ['Beach Days']);
    clock += SHELF_MS - 1;
    await music.shelf(CFG);
    assert.equal(es.asked.length, 1);
    clock += 1;
    await music.shelf(CFG);
    assert.equal(es.asked.length, 2);
  });

  test('when Epidemic Sound does not answer, the last shelf is still shown', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    clock += SHELF_MS;
    es.failWith(503);
    assert.deepEqual((await music.shelf(CFG)).map(({ name }) => name), ['Beach Days']);
  });
});

describe('the music itself', () => {
  test('a track is paid for once and its address used until just before it ends, by everybody', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    assert.deepEqual(await music.audio(db, CFG, 't1', 'ana'), { url: 'https://cdn.example/t1.mp3?sig=x' });
    clock += 23 * 3600_000;
    assert.deepEqual(await music.audio(db, CFG, 't1', 'ana'), { url: 'https://cdn.example/t1.mp3?sig=x' });
    assert.equal(es.asked.filter((a) => a.endsWith('/download')).length, 1);
    clock += 50 * 60_000; // ten minutes left: not enough to film to
    await music.audio(db, CFG, 't1', 'ana');
    assert.equal(es.asked.filter((a) => a.endsWith('/download')).length, 2);
  });

  test('two people choosing the same new track at once pay for it once', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    await Promise.all([music.audio(db, CFG, 't1', 'ana'), music.audio(db, CFG, 't1', 'ana')]);
    assert.equal(es.asked.filter((a) => a.endsWith('/download')).length, 1);
  });

  test('no more are paid for in a day than the switch allows', async () => {
    const music = musicLibrary(epidemic().send, () => clock);
    await music.shelf(CFG);
    await music.audio(db, CFG, 't1', 'ana');
    await music.audio(db, CFG, 't2', 'ana');
    assert.deepEqual(await music.audio(db, CFG, 't3', 'ana'), { refused: 'busy' });
    assert.deepEqual(await music.audio(db, CFG, 't1', 'ana'), { url: 'https://cdn.example/t1.mp3?sig=x' }, 'one already paid for still plays');
    clock += 24 * 3600_000 + 1;
    assert.ok('url' in await music.audio(db, CFG, 't3', 'ana'));
  });

  test('only a track on the shelf, or one chosen before, can be paid for', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    assert.deepEqual(await music.audio(db, CFG, 'not-ours', 'ana'), { refused: 'unknown' });
    assert.equal(es.asked.filter((a) => a.endsWith('/download')).length, 0);
    assert.ok('url' in await music.audio(db, CFG, 't2', 'ana'), 'the shelf is fetched when this server has not seen it yet');
  });

  test('many different tracks pressed at the same moment still pay for no more than the day allows', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    const found = await Promise.all(['t1', 't2', 't3'].map((id, i) => music.audio(db, CFG, id, i % 2 ? 'bo' : 'ana')));
    assert.equal(found.filter((one) => 'url' in one).length, 2);
    assert.deepEqual(found.filter((one) => 'refused' in one), [{ refused: 'busy' }]);
    assert.equal(es.asked.filter((a) => a.endsWith('/download')).length, 2);
  });

  test('a download Epidemic Sound refused does not use up the day', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    es.failWith(503);
    assert.deepEqual(await music.audio(db, CFG, 't1', 'ana'), { refused: 'upstream' });
    es.failWith(0);
    assert.ok('url' in await music.audio(db, CFG, 't1', 'ana'));
    assert.ok('url' in await music.audio(db, CFG, 't2', 'ana'));
  });

  test('an address that comes back with too little time on it is not handed on, and still counts as paid for', async () => {
    const es = epidemic(undefined, 5 * 60_000);
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    assert.deepEqual(await music.audio(db, CFG, 't1', 'ana'), { refused: 'upstream' });
    assert.deepEqual(await music.audio(db, CFG, 't1', 'ana'), { refused: 'upstream' });
    assert.deepEqual(await music.audio(db, CFG, 't2', 'ana'), { refused: 'busy' }, 'two paid for, both counted');
  });

  test('one person cannot spend everybody\'s day', async () => {
    const many = Array.from({ length: NEW_TRACKS_PER_PERSON_PER_DAY + 1 }, (_, i) => track(`m${i}`));
    const music = musicLibrary(epidemic([{ id: 'c1', name: 'Lots', tracks: many }]).send, () => clock);
    const roomy = { ...CFG, downloadsPerDay: 20 };
    await music.shelf(roomy);
    for (const { id } of many.slice(0, -1)) assert.ok('url' in await music.audio(db, roomy, id, 'ana'));
    const last = many.at(-1)!.id;
    assert.deepEqual(await music.audio(db, roomy, last, 'ana'), { refused: 'busy' });
    assert.ok('url' in await music.audio(db, roomy, 'm0', 'ana'), 'one already paid for is not new');
    assert.ok('url' in await music.audio(db, roomy, last, 'bo'));
  });

  test('an address that stopped working early is dropped, and the next press pays for a new one', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    await music.audio(db, CFG, 't1', 'ana');
    music.forget(db, 't1');
    assert.ok('url' in await music.audio(db, CFG, 't1', 'ana'));
    assert.equal(es.asked.filter((a) => a.endsWith('/download')).length, 2);
  });

  test('when Epidemic Sound does not answer, nothing is paid for and the music is unavailable', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await music.shelf(CFG);
    es.failWith(402);
    assert.deepEqual(await music.audio(db, CFG, 't1', 'ana'), { refused: 'upstream' });
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM music_tracks WHERE downloaded_at IS NOT NULL').get()!.n, 0);
    assert.equal(db.prepare('SELECT COUNT(*) AS n FROM music_downloads').get()!.n, 0);
  });
});

describe('a clip filmed to a track', () => {
  const pick = async (music: ReturnType<typeof musicLibrary>, id: string) => { await music.shelf(CFG); await music.audio(db, CFG, id, 'ana'); };
  const post = (sound: string, on = true) => createCommunityPost(db, 'ana', { body: 'to music', media: webm(), sound }, new Date(clock), store(), on);

  test('keeps the track and names it, with who made it', async () => {
    await pick(musicLibrary(epidemic().send, () => clock), 't1');
    const made = await post(musicSoundKey('t1'));
    assert.equal(made.sound, 'es:t1');
    assert.deepEqual(communityPost(db, made.id, 'bo')?.music, { id: 't1', title: 'Song t1', artist: 'Ana Sol', cover: null, seconds: 120 });
    assert.equal(communityPost(db, made.id, 'bo')?.originalSound, null, 'the music is offered as itself, not as the clip\'s own sound');
  });

  test('cannot keep a track nobody chose through ChivarGo, or any track while music is switched off', async () => {
    await pick(musicLibrary(epidemic().send, () => clock), 't1');
    assert.deepEqual(soundToKeep(db, 'es:never-chosen', true), { refused: 'The sound in this clip is not one that can be posted.' });
    assert.ok('refused' in soundToKeep(db, 'es:t1', false));
    await assert.rejects(post('es:t1', false), SoundUnavailable);
  });

  test('is reported to Epidemic Sound when its maker takes it out of the app, and only then', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await pick(music, 't1');
    const made = await post('es:t1');
    assert.equal(await music.reportExport(db, CFG, 'bo', made.id, 'INSTAGRAM'), false, 'only its maker has the file with the music in it');
    assert.equal(await music.reportExport(db, CFG, 'ana', made.id, 'INSTAGRAM'), true);
    assert.deepEqual(es.asked.filter((a) => a.includes('usage')), ['POST /v0/usage']);
    const quiet = await createCommunityPost(db, 'ana', { body: 'no music', media: webm(), sound: null }, new Date(clock), store(), true);
    assert.equal(await music.reportExport(db, CFG, 'ana', quiet.id, 'LOCAL'), false);
  });

  test('is reported once a day for each place it went, however often it is sent there', async () => {
    const es = epidemic();
    const music = musicLibrary(es.send, () => clock);
    await pick(music, 't1');
    const made = await post('es:t1');
    assert.equal(await music.reportExport(db, CFG, 'ana', made.id, 'OTHER'), true);
    assert.equal(await music.reportExport(db, CFG, 'ana', made.id, 'OTHER'), false);
    assert.equal(await music.reportExport(db, CFG, 'ana', made.id, 'LOCAL'), true);
    clock += 24 * 3600_000;
    assert.equal(await music.reportExport(db, CFG, 'ana', made.id, 'OTHER'), true);
    assert.equal(es.asked.filter((a) => a.includes('usage')).length, 3);
  });
});

afterEach(() => { clock = start; });
