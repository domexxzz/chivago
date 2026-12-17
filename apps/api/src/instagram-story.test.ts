import { strict as assert } from 'node:assert';
import { beforeEach, describe, test } from 'node:test';

import { openTestDb, type DB } from './db-node.ts';
import type { BlobStore } from './blob-store.ts';
import { CommunityPostNotFound, createCommunityPost } from './community-service.ts';
import { deleteAccount } from './account-deletion.ts';
import { fakeInstagram, metaError, type FakeInstagram } from './fake-instagram.ts';
import { instagramConfig, type InstagramConfig } from './instagram-auth.ts';
import { connectInstagram, disconnectInstagram, instagramAccount } from './instagram-account.ts';
import { StoryRefused, advanceOpenStories, advanceStory, shareToStory, storyOf } from './instagram-story.ts';

const cfg: InstagramConfig = instagramConfig({
  CHIVAGO_META_APP_ID: '990602627938098', CHIVAGO_META_APP_SECRET: 'secret-under-test',
  CHIVAGO_META_CONFIG_ID: '1122334455667788', CHIVAGO_PUBLIC_URL: 'https://chivargo.com',
} as NodeJS.ProcessEnv)!;

let db: DB;
let meta: FakeInstagram;
const start = new Date('2026-12-17T04:00:00.000Z');
const at = (seconds: number) => new Date(start.getTime() + seconds * 1000);
const DAY = 86_400;
const opts = (seconds = 0) => ({ now: at(seconds), fetchImpl: meta.fetch });

const objects = new Map<string, Uint8Array>();
const store: BlobStore = {
  put: async (key, bytes) => { objects.set(key, new Uint8Array(bytes)); },
  get: async (key) => objects.get(key) ?? null,
  delete: async (key) => { objects.delete(key); },
};
const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xda, 0x00, 0x08, 1, 1, 0, 0, 0x3f, 0, 0x12, 0x34, 0xff, 0xd9]);
/** A post whose file is said to be `mime`: what the file holds is not this file's subject. */
async function post(author = 'ana', mime = 'video/mp4'): Promise<string> {
  const { id } = await createCommunityPost(db, author, { body: 'sea', media: jpeg }, start, store);
  db.prepare('UPDATE community_posts SET media_mime=? WHERE id=?').run(mime, id);
  return id;
}
const connect = (user = 'ana', seconds = 0) => connectInstagram(db, cfg, user, 'the-code', opts(seconds));
/** Something happens while Instagram is still answering the call whose path ends like this. */
const during = (pathEnd: string, then: () => unknown, seconds = 0) => {
  let done = false;
  const fetchImpl = (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
    if (!done && new URL(String(input)).pathname.endsWith(pathEnd)) {
      done = true;
      await then();
    }
    return meta.fetch(input, init);
  }) as typeof fetch;
  return { now: at(seconds), fetchImpl };
};
const statusChecks = () => meta.calls.filter((c) => /\/v[\d.]+\/\d+$/.test(c)).length;

beforeEach(() => {
  db = openTestDb();
  objects.clear();
  meta = fakeInstagram();
  for (const id of ['ana', 'bo']) db.prepare('INSERT INTO users(id,display_name,created_at) VALUES(?,?,?)').run(id, id, start.toISOString());
});

describe('connecting an account', () => {
  test('keeps the name to show and a token nobody can read in the database', async () => {
    assert.equal(await connect(), 'ok');
    assert.deepEqual(instagramAccount(db, 'ana', start), { username: 'chivargo' });
    assert.equal(instagramAccount(db, 'bo', start), null);
    const stored = JSON.stringify(db.prepare('SELECT * FROM instagram_accounts').all());
    assert.doesNotMatch(stored, /system-token/);
    assert.match(stored, /"ig_user_id":"17841400000000001"/, 'the id has to survive being larger than a number holds');
  });

  test('the code is traded with the address it was sent to, which Meta checks', async () => {
    await connect();
    const asked = new URL(meta.sent[0]!.url);
    assert.equal(`${asked.origin}${asked.pathname}`, 'https://graph.facebook.com/v27.0/oauth/access_token');
    assert.deepEqual(Object.fromEntries(asked.searchParams), {
      client_id: '990602627938098', client_secret: 'secret-under-test',
      redirect_uri: 'https://chivargo.com/auth/instagram/callback', code: 'the-code',
    });
  });

  test('none shared, or more than one, is said and not guessed at', async () => {
    const [one, two] = [{ id: '17841400000000001', username: 'chivargo' }, { id: '17841400000000002', username: 'chivargo.team' }];
    for (const [accounts, said] of [[[], 'none'], [[one, two], 'several']] as const) {
      meta = fakeInstagram({ accounts: [...accounts] });
      assert.equal(await connect(), said);
      assert.equal(instagramAccount(db, 'ana', start), null);
    }
  });

  test('connecting again replaces the account', async () => {
    await connect();
    meta = fakeInstagram({ accounts: [{ id: '17841400000000002', username: 'chivargo.team' }] });
    await connect();
    assert.deepEqual(instagramAccount(db, 'ana', start), { username: 'chivargo.team' });
  });

  test('goes when the traveller asks, and with the ChivarGo account', async () => {
    await connect();
    disconnectInstagram(db, 'ana');
    assert.equal(instagramAccount(db, 'ana', start), null);
    await connect();
    await shareToStory(db, cfg, 'ana', await post(), opts());
    assert.ok(deleteAccount(db, 'ana'));
    for (const table of ['instagram_accounts', 'instagram_stories']) {
      assert.equal((db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n, 0, table);
    }
  });
});

describe('a clip into a story', () => {
  test('is handed over by its public address, waited for, and published once', async () => {
    await connect();
    const id = await post();
    meta.statuses = ['IN_PROGRESS', 'FINISHED'];
    assert.equal((await shareToStory(db, cfg, 'ana', id, opts())).state, 'sending');
    const container = new URLSearchParams(meta.sent.at(-1)!.body);
    assert.equal(container.get('media_type'), 'STORIES');
    assert.equal(container.get('video_url'), `https://chivargo.com/community/media/${id}`);
    assert.match(meta.calls.at(-1)!, /^POST graph\.facebook\.com\/v\d+\.0\/17841400000000001\/media$/);

    assert.equal((await advanceStory(db, cfg, id, opts(11)))?.state, 'sending');
    assert.deepEqual(meta.published, []);
    assert.deepEqual(await advanceStory(db, cfg, id, opts(22)), { state: 'posted', problem: null });
    assert.equal(meta.published.length, 1);
    await advanceStory(db, cfg, id, opts(33));
    assert.equal(meta.published.length, 1);
  });

  test('a photo goes by its own name and is up straight away', async () => {
    await connect();
    const id = await post('ana', 'image/jpeg');
    assert.equal((await shareToStory(db, cfg, 'ana', id, opts())).state, 'posted');
    const container = new URLSearchParams(meta.sent.find((s) => s.url.endsWith('/media'))!.body);
    assert.equal(container.get('image_url'), `https://chivargo.com/community/media/${id}`);
    assert.equal(container.get('video_url'), null);
  });

  test('the token travels in a header and never in an address', async () => {
    await connect();
    meta.sent.length = 0;
    await shareToStory(db, cfg, 'ana', await post('ana', 'image/jpeg'), opts());
    assert.ok(meta.sent.length >= 3);
    for (const s of meta.sent) {
      assert.equal(s.authorization, 'Bearer system-token');
      assert.doesNotMatch(s.url + s.body, /system-token/);
    }
  });

  test('pressing twice, from two phones, makes one story', async () => {
    await connect();
    const id = await post();
    const both = await Promise.all([shareToStory(db, cfg, 'ana', id, opts()), shareToStory(db, cfg, 'ana', id, opts())]);
    assert.deepEqual(both.map((s) => s.state), ['sending', 'sending']);
    assert.equal(meta.calls.filter((c) => c.endsWith('/media')).length, 1);
    await Promise.all([advanceStory(db, cfg, id, opts(11)), advanceStory(db, cfg, id, opts(11)), advanceOpenStories(db, cfg, opts(11))]);
    assert.equal(meta.published.length, 1);
    assert.equal((await shareToStory(db, cfg, 'ana', id, opts(60))).state, 'posted');
    assert.equal(meta.published.length, 1);
  });

  test('Instagram is not asked more often than every ten seconds', async () => {
    await connect();
    const id = await post();
    meta.statuses = ['IN_PROGRESS'];
    await shareToStory(db, cfg, 'ana', id, opts());
    for (const s of [1, 5, 9, 10, 12, 19, 20]) await advanceStory(db, cfg, id, opts(s));
    assert.equal(statusChecks(), 2);
  });

  test('is finished by the server when the app was closed', async () => {
    await connect();
    const id = await post();
    await shareToStory(db, cfg, 'ana', id, opts());
    await advanceOpenStories(db, cfg, opts(60));
    assert.deepEqual(storyOf(db, id, at(61)), { state: 'posted', problem: null });
    const before = meta.calls.length;
    await advanceOpenStories(db, cfg, opts(120));
    assert.equal(meta.calls.length, before, 'nothing is open, so nothing is asked');
  });

  test('can go up again once yesterday’s story is gone', async () => {
    await connect();
    const id = await post('ana', 'image/jpeg');
    await shareToStory(db, cfg, 'ana', id, opts());
    assert.equal(storyOf(db, id, at(DAY + 1)), null);
    assert.equal((await shareToStory(db, cfg, 'ana', id, opts(DAY + 1))).state, 'posted');
    assert.equal(meta.published.length, 2);
  });
});

describe('what may not go', () => {
  const refusedWith = (code: string) => (err: unknown) => err instanceof StoryRefused && err.code === code;

  test("somebody else's clip, a hidden one, or words alone", async () => {
    await connect();
    const theirs = await post('bo');
    await assert.rejects(shareToStory(db, cfg, 'ana', theirs, opts()), CommunityPostNotFound);
    const mine = await post();
    db.prepare('UPDATE community_posts SET hidden_at=? WHERE id=?').run(start.toISOString(), mine);
    await assert.rejects(shareToStory(db, cfg, 'ana', mine, opts()), CommunityPostNotFound);
    const words = await createCommunityPost(db, 'ana', { body: 'only words' }, start, store);
    await assert.rejects(shareToStory(db, cfg, 'ana', words.id, opts()), refusedWith('INSTAGRAM_FILE'));
  });

  test('a file Instagram does not read is refused before it is sent', async () => {
    await connect();
    for (const mime of ['video/webm', 'image/png', 'image/webp']) {
      await assert.rejects(shareToStory(db, cfg, 'ana', await post('ana', mime), opts()), refusedWith('INSTAGRAM_FILE'), mime);
    }
    assert.equal(meta.calls.filter((c) => c.endsWith('/media')).length, 0);
  });

  test('without a connected account there is nowhere for it to go', async () => {
    await assert.rejects(shareToStory(db, cfg, 'ana', await post(), opts()), refusedWith('INSTAGRAM_NOT_CONNECTED'));
  });

  test('a clip taken down while Instagram was working on it is not published', async () => {
    await connect();
    const id = await post();
    await shareToStory(db, cfg, 'ana', id, opts());
    db.prepare('UPDATE community_posts SET hidden_at=? WHERE id=?').run(start.toISOString(), id);
    assert.deepEqual(await advanceStory(db, cfg, id, opts(11)), { state: 'failed', problem: 'gone' });
    assert.deepEqual(meta.published, []);
  });
});

describe('when Instagram says no', () => {
  const problemFrom = async (code: number, subcode?: number) => {
    const id = await post();
    meta.failNext('/media', { body: metaError(code, subcode) });
    return (await shareToStory(db, cfg, 'ana', id, opts())).problem;
  };

  test('the reason is kept in words the app can say', async () => {
    await connect();
    assert.equal(await problemFrom(352, 2207026), 'file');
    assert.equal(await problemFrom(9004, 2207052), 'fetch');
    assert.equal(await problemFrom(9, 2207042), 'limit');
    assert.equal(await problemFrom(25, 2207050), 'account');
    assert.equal(await problemFrom(4, 2207051), 'account');
    assert.equal(await problemFrom(10), 'permission');
    assert.equal(await problemFrom(100, 33), 'permission');
    assert.equal(await problemFrom(100), 'other');
  });

  test('a token that no longer works is thrown away, and the app is told to connect again', async () => {
    await connect();
    assert.equal(await problemFrom(190), 'reconnect');
    assert.equal(instagramAccount(db, 'ana', start), null);
  });

  test('a failed one can be tried again', async () => {
    await connect();
    const id = await post();
    meta.failNext('/media', { throws: true });
    assert.deepEqual(await shareToStory(db, cfg, 'ana', id, opts()), { state: 'failed', problem: 'offline' });
    assert.equal((await shareToStory(db, cfg, 'ana', id, opts(5))).state, 'sending');
  });

  test('a file it could not turn into a story', async () => {
    await connect();
    const id = await post();
    meta.statuses = ['ERROR'];
    await shareToStory(db, cfg, 'ana', id, opts());
    assert.deepEqual(await advanceStory(db, cfg, id, opts(11)), { state: 'failed', problem: 'file' });
  });

  test('one that never finishes is given up on after ten minutes', async () => {
    await connect();
    const id = await post();
    meta.statuses = ['IN_PROGRESS'];
    await shareToStory(db, cfg, 'ana', id, opts());
    assert.equal((await advanceStory(db, cfg, id, opts(590)))?.state, 'sending');
    assert.deepEqual(await advanceStory(db, cfg, id, opts(601)), { state: 'failed', problem: 'slow' });
  });

  test('a lost connection while checking is not the end of it', async () => {
    await connect();
    const id = await post();
    await shareToStory(db, cfg, 'ana', id, opts());
    const container = (db.prepare('SELECT container_id AS c FROM instagram_stories').get() as { c: string }).c;
    meta.failNext(`/${container}`, { status: 502, body: '<html>' });
    assert.equal((await advanceStory(db, cfg, id, opts(11)))?.state, 'sending');
    assert.equal((await advanceStory(db, cfg, id, opts(22)))?.state, 'posted');
  });
});

describe('when the answer to "publish" is lost', () => {
  test('and the story did go up, it is found and not posted twice', async () => {
    await connect();
    const id = await post();
    meta.statuses = ['FINISHED', 'PUBLISHED'];
    await shareToStory(db, cfg, 'ana', id, opts());
    meta.failNext('/media_publish', { throws: true, after: true });
    assert.equal((await advanceStory(db, cfg, id, opts(11)))?.state, 'sending');
    assert.equal((await advanceStory(db, cfg, id, opts(22)))?.state, 'posted');
    assert.equal(meta.published.length, 1);
  });

  test('and it did not, it is published after a pause', async () => {
    await connect();
    const id = await post();
    await shareToStory(db, cfg, 'ana', id, opts());
    meta.failNext('/media_publish', { throws: true });
    await advanceStory(db, cfg, id, opts(11));
    assert.equal((await advanceStory(db, cfg, id, opts(22)))?.state, 'sending', 'the first try may still be running');
    assert.equal(meta.published.length, 0);
    await advanceStory(db, cfg, id, opts(80));
    assert.equal((await advanceStory(db, cfg, id, opts(95)))?.state, 'posted');
    assert.equal(meta.published.length, 1);
  });

  test('and nobody can tell, the app says to look in Instagram first', async () => {
    await connect();
    const id = await post();
    meta.statuses = ['FINISHED', 'IN_PROGRESS'];
    await shareToStory(db, cfg, 'ana', id, opts());
    meta.failNext('/media_publish', { status: 500, body: '' });
    await advanceStory(db, cfg, id, opts(11));
    assert.deepEqual(await advanceStory(db, cfg, id, opts(700)), { state: 'failed', problem: 'unsure' });
  });
});

describe('when something else happens while "publish" is being answered', () => {
  const ready = async () => {
    await connect();
    const id = await post();
    await shareToStory(db, cfg, 'ana', id, opts());
    return id;
  };

  test('a disconnection does not turn a story that went up into one to send again', async () => {
    const id = await ready();
    await advanceStory(db, cfg, id, during('/media_publish', async () => {
      disconnectInstagram(db, 'ana');
      assert.deepEqual(await advanceStory(db, cfg, id, opts(22)), { state: 'failed', problem: 'unsure' });
    }, 11));
    assert.deepEqual(storyOf(db, id, at(23)), { state: 'posted', problem: null }, 'the answer came after all');
    assert.equal(meta.published.length, 1);
  });

  test('a slow refusal is kept, although somebody looked in the meantime', async () => {
    const id = await ready();
    meta.failNext('/media_publish', { body: metaError(9, 2207042) });
    await advanceStory(db, cfg, id, during('/media_publish', () => advanceStory(db, cfg, id, opts(22)), 11));
    assert.deepEqual(storyOf(db, id, at(23)), { state: 'failed', problem: 'limit' });
  });

  test('a refusal that comes after a lost answer says to look first, whatever its reason', async () => {
    for (const [pathEnd, code, subcode] of [['status', 100], ['status', 190], ['/media_publish', 9, 2207042], ['/media_publish', 190]] as const) {
      const id = await ready();
      meta.failNext('/media_publish', { throws: true, after: true });
      await advanceStory(db, cfg, id, opts(11));
      const { c } = db.prepare('SELECT container_id AS c FROM instagram_stories WHERE post_id=?').get(id) as { c: string };
      meta.failNext(pathEnd === 'status' ? `/${c}` : pathEnd, { body: metaError(code, subcode) });
      assert.deepEqual(await advanceStory(db, cfg, id, opts(80)), { state: 'failed', problem: 'unsure' }, `${pathEnd} ${code}`);
    }
  });

  test('"not ready yet" on the first try is waited out, and is not a lost answer', async () => {
    const id = await ready();
    meta.failNext('/media_publish', { body: metaError(9007, 2207027) });
    assert.equal((await advanceStory(db, cfg, id, opts(11)))?.state, 'sending');
    assert.equal((await advanceStory(db, cfg, id, opts(22)))?.state, 'posted');
  });
});

describe('when the connection changes under a story', () => {
  test('one made since belongs to a different story: it is not used, and not removed', async () => {
    await connect();
    const id = await post();
    await shareToStory(db, cfg, 'ana', id, opts());
    await connect('ana', 5);
    assert.deepEqual(await advanceStory(db, cfg, id, opts(11)), { state: 'failed', problem: 'reconnect' });
    assert.ok(instagramAccount(db, 'ana', start));
    assert.deepEqual(meta.published, []);
    assert.equal((await shareToStory(db, cfg, 'ana', id, opts(12))).state, 'sending');
  });

  test('a late "this token is no good" leaves the connection made since alone', async () => {
    await connect();
    const id = await post();
    meta.failNext('/media', { body: metaError(190) });
    const story = await shareToStory(db, cfg, 'ana', id, during('/media', () => connect('ana', 1)));
    assert.deepEqual(story, { state: 'failed', problem: 'reconnect' });
    assert.ok(instagramAccount(db, 'ana', start));
  });
});

describe('keeping the connection', () => {
  const held = () => (db.prepare('SELECT COUNT(*) AS n FROM instagram_accounts').get() as { n: number }).n;

  test('one Meta gave no end to is kept, and works a year later', async () => {
    await connect();
    await advanceOpenStories(db, cfg, opts(365 * DAY));
    assert.equal((await shareToStory(db, cfg, 'ana', await post(), opts(365 * DAY))).state, 'sending');
  });

  test('one with an end has to be made again after it, and is not left lying there', async () => {
    meta = fakeInstagram({ expiresIn: 60 * DAY });
    await connect();
    assert.ok(instagramAccount(db, 'ana', at(59 * DAY)));
    assert.equal(instagramAccount(db, 'ana', at(61 * DAY)), null);
    await assert.rejects(shareToStory(db, cfg, 'ana', await post(), opts(61 * DAY)), StoryRefused);
    await advanceOpenStories(db, cfg, opts(59 * DAY));
    assert.equal(held(), 1);
    await advanceOpenStories(db, cfg, opts(61 * DAY));
    assert.equal(held(), 0, 'nobody is shown it any more, so nobody could remove it');
  });

  test('a new app secret makes the old token unreadable, which is a connection to make again and not a crash', async () => {
    await connect();
    await assert.rejects(shareToStory(db, { ...cfg, appSecret: 'rotated' }, 'ana', await post(), opts()), StoryRefused);
    assert.equal(instagramAccount(db, 'ana', start), null);
  });
});
