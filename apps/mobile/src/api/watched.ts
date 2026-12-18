/**
 * A request whose sending can be watched: a clip going up on one bar of
 * signal, and how much of it has gone so far.
 *
 * `fetch` cannot say that. Everything else here is fetch's, so `call` treats
 * the two alike: the answer is read with `json()`, a stop rejects as an
 * AbortError, and a dropped connection as a TypeError.
 */

export interface Answer { json(): Promise<unknown> }

export interface WatchedInit {
  method: string;
  headers: Record<string, string>;
  body: XMLHttpRequestBodyInit;
  signal: AbortSignal;
}

export const canWatch = (): boolean => typeof XMLHttpRequest !== 'undefined';

const stopped = (): Error => Object.assign(new Error('The request was stopped'), { name: 'AbortError' });

export function sendWatched(url: string, init: WatchedInit, onSent: (part: number) => void): Promise<Answer> {
  return new Promise((resolve, reject) => {
    if (init.signal.aborted) { reject(stopped()); return; }
    const request = new XMLHttpRequest();
    const stop = () => request.abort();
    const settle = () => init.signal.removeEventListener('abort', stop);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) onSent(Math.min(1, event.loaded / event.total));
    };
    request.onload = () => {
      settle();
      const text = request.responseText;
      resolve({ json: async () => JSON.parse(text) as unknown });
    };
    request.onerror = () => { settle(); reject(new TypeError('Network request failed')); };
    request.onabort = () => { settle(); reject(stopped()); };
    init.signal.addEventListener('abort', stop);
    try {
      request.open(init.method, url);
      for (const [name, value] of Object.entries(init.headers)) request.setRequestHeader(name, value);
      request.send(init.body);
    } catch (err) {
      // A bad header or a body it cannot send throws here, before any of the handlers above can.
      settle();
      reject(err);
    }
  });
}
