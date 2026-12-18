import { strict as assert } from 'node:assert';
import { afterEach, describe, test } from 'node:test';

import { canWatch, sendWatched } from './watched.ts';

/** Just enough of XMLHttpRequest to see what was asked of it, and to answer. */
class FakeRequest {
  static last: FakeRequest | null = null;
  opened: [string, string] | null = null;
  headers: Record<string, string> = {};
  sent: unknown = undefined;
  aborted = false;
  responseText = '';
  upload: { onprogress: ((event: { lengthComputable: boolean; loaded: number; total: number }) => void) | null } = { onprogress: null };
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  onabort: (() => void) | null = null;
  constructor() { FakeRequest.last = this; }
  open(method: string, url: string) { this.opened = [method, url]; }
  setRequestHeader(name: string, value: string) { this.headers[name] = value; }
  send(body: unknown) { this.sent = body; }
  abort() { this.aborted = true; this.onabort?.(); }
}

const page = globalThis as unknown as { XMLHttpRequest?: unknown };
const had = page.XMLHttpRequest;
afterEach(() => { page.XMLHttpRequest = had; FakeRequest.last = null; });

const ask = (signal = new AbortController().signal, onSent: (part: number) => void = () => {}) => {
  page.XMLHttpRequest = FakeRequest;
  const answer = sendWatched('https://example.test/v1/community/posts', {
    method: 'POST', headers: { 'x-chivago-user': 'u-1' }, body: 'the form', signal,
  }, onSent);
  return { answer, request: FakeRequest.last! };
};

describe('a request whose sending can be watched', () => {
  test('a request the browser will not even start is refused, and stops listening for a stop', async () => {
    class Refusing extends FakeRequest { override send() { throw new TypeError('The body cannot be sent'); } }
    const stop = new AbortController();
    const added: unknown[] = [];
    const removed: unknown[] = [];
    const real = { add: stop.signal.addEventListener.bind(stop.signal), remove: stop.signal.removeEventListener.bind(stop.signal) };
    stop.signal.addEventListener = ((name: string, fn: () => void) => { added.push(fn); real.add(name, fn); }) as typeof stop.signal.addEventListener;
    stop.signal.removeEventListener = ((name: string, fn: () => void) => { removed.push(fn); real.remove(name, fn); }) as typeof stop.signal.removeEventListener;
    page.XMLHttpRequest = Refusing;
    const answer = sendWatched('https://example.test/v1/community/posts', { method: 'POST', headers: {}, body: 'the form', signal: stop.signal }, () => {});
    await assert.rejects(answer, /cannot be sent/);
    assert.deepEqual(removed, added, 'nothing is left listening');
  });

  test('is only offered where there is something to watch it with', () => {
    page.XMLHttpRequest = undefined;
    assert.equal(canWatch(), false);
    page.XMLHttpRequest = FakeRequest;
    assert.equal(canWatch(), true);
  });

  test('sends what fetch would have sent, and answers as fetch would', async () => {
    const { answer, request } = ask();
    assert.deepEqual(request.opened, ['POST', 'https://example.test/v1/community/posts']);
    assert.deepEqual(request.headers, { 'x-chivago-user': 'u-1' });
    assert.equal(request.sent, 'the form');
    request.responseText = '{"ok":true,"data":{"id":"new-1"}}';
    request.onload!();
    assert.deepEqual(await (await answer).json(), { ok: true, data: { id: 'new-1' } });
  });

  test('says how much has gone, and nothing when it cannot tell', async () => {
    const parts: number[] = [];
    const { answer, request } = ask(undefined, (part) => parts.push(part));
    request.upload.onprogress!({ lengthComputable: true, loaded: 25, total: 100 });
    request.upload.onprogress!({ lengthComputable: false, loaded: 60, total: 0 });
    request.upload.onprogress!({ lengthComputable: true, loaded: 100, total: 100 });
    request.responseText = '{}';
    request.onload!();
    await answer;
    assert.deepEqual(parts, [0.25, 1]);
  });

  test('a dropped connection is a TypeError and a stop is an AbortError, as with fetch', async () => {
    const dropped = ask();
    dropped.request.onerror!();
    await assert.rejects(dropped.answer, TypeError);

    const stop = new AbortController();
    const stopped = ask(stop.signal);
    stop.abort();
    assert.equal(stopped.request.aborted, true);
    await assert.rejects(stopped.answer, (err: Error) => err.name === 'AbortError');
  });

  test('a request stopped before it started is never sent', async () => {
    const stop = new AbortController();
    stop.abort();
    const { answer, request } = ask(stop.signal);
    await assert.rejects(answer, (err: Error) => err.name === 'AbortError');
    assert.equal(request?.sent, undefined);
  });

  test('an answer that is not JSON is refused when it is read, as with fetch', async () => {
    const { answer, request } = ask();
    request.responseText = '<html>Bad gateway</html>';
    request.onload!();
    await assert.rejects((await answer).json());
  });
});
