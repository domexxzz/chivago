/**
 * Connecting Instagram, and sending a Spark to its story: the routes.
 *
 * All but one are reached by the app, with its device key. The one under
 * `/auth/instagram` is where Meta sends the browser back, which carries a
 * signed cookie instead.
 */

import type { Context, Hono } from 'hono';

import type { DB } from './db.ts';
import { fail, ok, userId, type AppEnv } from './http.ts';
import { readCookie } from './host-auth.ts';
import { sameToken } from './line-auth.ts';
import { nextFrom } from './next-path.ts';
import {
  INSTAGRAM_OAUTH_COOKIE, INSTAGRAM_ROUND_MS, instagramAuthorizeUrl, instagramConfig, packInstagramRound,
  startInstagramRound, unpackInstagramRound,
} from './instagram-auth.ts';
import { connectInstagram, disconnectInstagram, instagramAccount } from './instagram-account.ts';
import { advanceStory, requireOwnPost, shareToStory, type InstagramStory } from './instagram-story.ts';

const COOKIE = `Path=/auth/instagram; HttpOnly; SameSite=Lax; Secure`;

const notSetUp = (c: Context) => fail(c, 'NOT_FOUND', 'Instagram is not set up on this server', 404);

export function instagramRoutes(app: Hono<AppEnv>, database: () => DB): void {
  const status = (c: Context<AppEnv>) => {
    const available = instagramConfig() !== null;
    return ok(c, { available, account: available ? instagramAccount(database(), userId(c)) : null });
  };

  app.get('/instagram', status);

  app.delete('/instagram', (c) => {
    disconnectInstagram(database(), userId(c));
    return status(c);
  });

  /*
    Asked for by the app and not a link to open, because the traveller is known
    by a header a link cannot carry. The answer is the address to go to, and a
    cookie holding who left.
  */
  app.post('/instagram/connect', async (c) => {
    const cfg = instagramConfig();
    if (!cfg) return notSetUp(c);
    const body: { next?: unknown } = await c.req.json<{ next?: unknown }>().catch(() => ({}));
    const round = startInstagramRound(userId(c), nextFrom(body?.next));
    c.header('cache-control', 'no-store');
    c.header('set-cookie', `${INSTAGRAM_OAUTH_COOKIE}=${packInstagramRound(cfg, round)}; ${COOKIE}; Max-Age=${INSTAGRAM_ROUND_MS / 1000}`);
    return ok(c, { url: instagramAuthorizeUrl(cfg, round) });
  });

  app.get('/auth/instagram/callback', async (c) => {
    const cfg = instagramConfig();
    if (!cfg) return notSetUp(c);
    const round = unpackInstagramRound(cfg, readCookie(c.req.header('cookie'), INSTAGRAM_OAUTH_COOKIE));
    // This browser's round is over, however it ended. The code it brought works once, and Instagram sees to that.
    c.header('set-cookie', `${INSTAGRAM_OAUTH_COOKIE}=; ${COOKIE}; Max-Age=0`);
    c.header('cache-control', 'no-store');
    const back = (reason: string) => c.redirect(`${round?.next ?? '/'}#instagram=${reason}`, 302);

    const refused = c.req.query('error') ?? c.req.query('error_code');
    if (refused === 'access_denied') return back('cancelled');
    if (refused) {
      // Most likely a setting in Meta's dashboard. Anybody can open this address, so only the shape of a code is logged.
      console.warn(`[instagram] Meta sent the browser back with ${/^\w{1,40}$/.test(refused) ? refused : 'an error'}`);
      return back('failed');
    }
    const code = c.req.query('code');
    const state = c.req.query('state');
    if (!round || !code || !state || !sameToken(state, round.state)) return back('expired');
    try {
      return back(await connectInstagram(database(), cfg, round.userId, code));
    } catch (err) {
      console.warn(`[instagram] ${err instanceof Error ? err.message : String(err)}`);
      return back('failed');
    }
  });

  // The account comes with the story, because the panel that asks draws both. Read last: a refusal can end it.
  const storyAnd = (c: Context<AppEnv>, story: InstagramStory | null) =>
    ok(c, { account: instagramAccount(database(), userId(c)), story });

  app.post('/community/posts/:id/instagram-story', async (c) => {
    const cfg = instagramConfig();
    if (!cfg) return notSetUp(c);
    return storyAnd(c, await shareToStory(database(), cfg, userId(c), c.req.param('id')));
  });

  app.get('/community/posts/:id/instagram-story', async (c) => {
    const cfg = instagramConfig();
    const id = c.req.param('id');
    requireOwnPost(database(), userId(c), id);
    return cfg ? storyAnd(c, await advanceStory(database(), cfg, id)) : ok(c, { account: null, story: null });
  });
}
