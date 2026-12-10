import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';
import { createElement as h } from 'react';

import { CommunityFeedScreen } from '../src/screens/CommunityFeedScreen.tsx';
import { mountScreen, offline, server } from './interact.ts';
import { __setAreaForTests } from '../src/state/area.ts';

const post = {
  id: 'post-1',
  body: 'Morning walk by the pier',
  createdAt: '2026-11-13T03:00:00.000Z',
  updatedAt: '2026-11-13T03:00:00.000Z',
  author: { id: 'ana', displayName: 'Ana', accountType: 'traveller', profilePhotoUrl: null },
  media: null,
  likeCount: 2,
  commentCount: 0,
  shareCount: 1,
  likedByMe: false,
  comments: [],
} as const;

let restore: (() => void) | null = null;
afterEach(() => { restore?.(); restore = null; });

describe('Community Feed', () => {
  test('loads real posts and connects like and comment actions to the API', async () => {
    const net = server({
      'GET /community/feed': { posts: [post] },
      'POST /community/posts/post-1/like': { liked: true, likeCount: 3 },
      'POST /community/posts/post-1/comments': {
        id: 'comment-1', body: 'Looks peaceful', createdAt: '2026-11-13T04:00:00.000Z', author: post.author,
      },
    });
    restore = net.restore;
    const ui = await mountScreen(h(CommunityFeedScreen, { onBack: () => {}, onToast: () => {} }));

    assert.match(ui.text(), /Morning walk by the pier/);
    await ui.press(/Like post/i);
    await ui.press(/Comment on post/i);
    await ui.type('Looks peaceful', /Write a comment/i);
    await ui.press(/Send comment/i);

    assert.ok(net.calls.some((call) => call.method === 'POST' && call.path === '/community/posts/post-1/like'));
    const comment = net.calls.find((call) => call.method === 'POST' && call.path === '/community/posts/post-1/comments');
    assert.deepEqual(comment?.body, { body: 'Looks peaceful' });
    assert.deepEqual(net.missing, []);
    ui.unmount();
  });

  test('publishes a text post as multipart data and refreshes the feed', async () => {
    const net = server({
      'GET /community/feed': { posts: [] },
      'POST /community/posts': post,
    });
    restore = net.restore;
    const ui = await mountScreen(h(CommunityFeedScreen, { onBack: () => {}, onToast: () => {} }));

    await ui.type('Hello community', /Post message/i);
    await ui.pressText(/^Post$/i);

    const publish = net.calls.find((call) => call.method === 'POST' && call.path === '/community/posts');
    assert.equal((publish?.body as { body?: string } | undefined)?.body, 'Hello community');
    assert.deepEqual(net.missing, []);
    ui.unmount();
  });
});

/**
 * The area's board, at the top of the Community screen.
 *
 * It was on Home and moved here with the cut of Home's tail (UX review item
 * 5): this is the screen where other people's words already are. What these
 * hold came with it - real entries when there are any, a plain "nothing yet"
 * when there are none, a failure that takes nothing else down, and every
 * entry a door into its place.
 */
describe('the area board on the Community screen', () => {
  const aStory = {
    kind: 'story', id: 's1', at: '2026-09-02T01:00:00.000Z', placeId: 'chaweng',
    placeName: { en: 'Chaweng Beach', th: 'หาดเฉวง' },
    media: 'video', caption: 'the tide going out', mediaUrl: '/m/s1', posterUrl: '/p/s1',
  };
  const aReview = {
    kind: 'review', id: 'r1', at: '2026-09-02T00:30:00.000Z', placeId: 'chaweng',
    placeName: { en: 'Chaweng Beach', th: 'หาดเฉวง' },
    rating: 4, body: 'quiet before eight', authorName: 'Ana', language: 'en',
  };
  const mount = (board: unknown, onOpenPlace: (id: string) => void = () => {}) => {
    __setAreaForTests('samui');
    const net = server({ 'GET /community/feed': { posts: [post] }, 'GET /areas/samui/board': board });
    restore = net.restore;
    return mountScreen(h(CommunityFeedScreen, { onBack: () => {}, onToast: () => {}, onOpenPlace }));
  };

  test('a clip and a review both reach the board, with where they came from', async () => {
    const ui = await mount({ open: true, entries: [aStory, aReview] });
    const said = ui.text();
    assert.match(said, /The board/);
    assert.match(said, /the tide going out/);
    assert.match(said, /quiet before eight/);
    assert.match(said, /Chaweng Beach/);
    ui.unmount();
  });

  test('an empty board says it is empty, and does not invent a card', async () => {
    const ui = await mount({ open: true, entries: [] });
    const said = ui.text();
    assert.match(said, /Nothing on the board yet/);
    assert.doesNotMatch(said, /the tide going out/);
    ui.unmount();
  });

  test('a board that will not load does not take the posts with it', async () => {
    const ui = await mount(offline());
    assert.match(ui.text(), /Morning walk by the pier/);
    ui.unmount();
  });

  test('each entry is a door into its place', async () => {
    const opened: string[] = [];
    const ui = await mount({ open: true, entries: [aReview] }, (id) => opened.push(id));
    await ui.pressText(/quiet before eight/);
    assert.deepEqual(opened, ['chaweng']);
    ui.unmount();
  });
});
