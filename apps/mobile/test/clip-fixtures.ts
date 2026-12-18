import type { CommunityPost } from '../src/api/client.ts';

/** A clip of Ana's, with whatever the test cares about changed. */
export const clip = (over: Partial<CommunityPost> = {}): CommunityPost => ({
  id: 'clip-1',
  body: 'By the pier',
  createdAt: '2026-12-01T03:00:00.000Z',
  updatedAt: '2026-12-01T03:00:00.000Z',
  author: { id: 'ana', displayName: 'Ana', accountType: 'traveller', profilePhotoUrl: null },
  media: { kind: 'video', url: '/community/media/clip-1', cover: '/community/media/clip-1/cover' },
  place: null,
  sound: null,
  originalSound: null,
  music: null,
  likeCount: 4,
  commentCount: 0,
  shareCount: 0,
  likedByMe: false,
  savedByMe: false,
  followingAuthor: false,
  mine: false,
  comments: [],
  ...over,
});
