/**
 * Instagram, pretended, for the tests and for trying the flow on a laptop.
 *
 * Answers the five calls this server makes, in the shapes Meta's own pages show
 * (docs/104). Nothing here is imported by the Worker.
 */

export interface FakeInstagram {
  fetch: typeof fetch;
  /** Every call, as `METHOD host/path`, in order. */
  calls: string[];
  /** Every address, header and body sent, for checking what left the server. */
  sent: { url: string; authorization: string | null; body: string }[];
  /** What the next status checks answer, first to last; the last one repeats. */
  statuses: string[];
  /** Make the next call whose path ends like this answer an error instead. */
  failNext(pathEnd: string, answer: { status?: number; body?: unknown; throws?: boolean; after?: boolean }): void;
  published: string[];
}

const json = (body: unknown, status = 200) =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

export const metaError = (code: number, subcode?: number, message = 'refused') =>
  ({ error: { message, type: 'OAuthException', code, ...(subcode ? { error_subcode: subcode } : {}), fbtrace_id: 'trace' } });

const CHIVARGO = { id: '17841400000000001', username: 'chivargo' };

export function fakeInstagram(opts: { accounts?: { id: string; username: string }[]; expiresIn?: number } = {}): FakeInstagram {
  const failures: { pathEnd: string; answer: { status?: number; body?: unknown; throws?: boolean; after?: boolean } }[] = [];
  let made = 0;
  const fake: FakeInstagram = {
    calls: [], sent: [], statuses: ['FINISHED'], published: [],
    failNext: (pathEnd, answer) => { failures.push({ pathEnd, answer }); },
    fetch: (async (input: Parameters<typeof fetch>[0], init?: RequestInit) => {
      const url = new URL(String(input));
      const method = init?.method ?? 'GET';
      fake.calls.push(`${method} ${url.host}${url.pathname}`);
      fake.sent.push({
        url: url.toString(), authorization: new Headers(init?.headers).get('authorization'), body: String(init?.body ?? ''),
      });
      const at = failures.findIndex((f) => url.pathname.endsWith(f.pathEnd));
      const failure = at >= 0 ? failures.splice(at, 1)[0]!.answer : null;
      if (failure && !failure.after) {
        if (failure.throws) throw new TypeError('fetch failed');
        return json(failure.body ?? '', failure.status ?? 400);
      }
      const answer = respond(url, method, String(init?.body ?? ''));
      // `after`: Instagram did the work and the answer was lost on the way back.
      if (failure?.after) throw new TypeError('fetch failed');
      return answer;
    }) as typeof fetch,
  };

  const respond = (url: URL, method: string, body: string): Response => {
    if (url.host !== 'graph.facebook.com') return json(metaError(100), 404);
    const path = url.pathname.replace(/^\/v\d+\.\d+/, '');
    if (path === '/oauth/access_token') {
      return json({ access_token: 'system-token', token_type: 'bearer', ...(opts.expiresIn ? { expires_in: opts.expiresIn } : {}) });
    }
    if (path === '/me/assigned_instagram_accounts') {
      // Ids past what a JavaScript number holds, unquoted, as Meta has sent them elsewhere.
      const data = (opts.accounts ?? [CHIVARGO]).map((a) => `{"id":${a.id},"username":"${a.username}"}`);
      return json(`{"data":[${data.join(',')}],"paging":{"cursors":{"before":"QVF","after":"QVF"}}}`);
    }
    if (path.endsWith('/media') && method === 'POST') return json({ id: `1788961569192${100 + made++}` });
    if (path.endsWith('/media_publish') && method === 'POST') {
      fake.published.push(new URLSearchParams(body).get('creation_id') ?? '');
      return json({ id: '17918195224117851' });
    }
    const status = fake.statuses.length > 1 ? fake.statuses.shift()! : fake.statuses[0]!;
    return json({ id: path.slice(1), status_code: status });
  };
  return fake;
}
