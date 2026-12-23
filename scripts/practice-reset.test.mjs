/**
 * The reset command talks only to a practice server, and says plainly what it
 * did. It is run minutes before going on stage, by somebody in a hurry.
 */
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const script = join(dirname(fileURLToPath(import.meta.url)), 'practice-reset.mjs');
const KEY = 'practice-key-for-the-test-only';
const servers = [];
after(() => servers.forEach((s) => s.close()));

/** A server that answers `/config` as told, and records what is asked of it. */
const serverThat = (fenceOff, answer = { status: 200, body: { ok: true, data: { shopName: 'ร้านสมมติ', phones: 2, consoles: 1, photos: 3 } } }) =>
  new Promise((ready) => {
    const asked = [];
    const server = createServer((req, res) => {
      asked.push({ method: req.method, url: req.url, key: req.headers['x-practice-key'] });
      const { status, body } = req.url === '/config' ? { status: 200, body: { ok: true, data: { fenceOff } } } : answer;
      res.writeHead(status, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    });
    servers.push(server);
    server.listen(0, '127.0.0.1', () => ready({ url: `http://127.0.0.1:${server.address().port}`, asked }));
  });

const run = (env) => new Promise((done) => {
  const clean = { ...process.env, ...env };
  for (const [name, value] of Object.entries(clean)) if (value === undefined) delete clean[name];
  const child = spawn(process.execPath, [script], { env: clean });
  let out = '';
  child.stdout.on('data', (c) => { out += c; });
  child.stderr.on('data', (c) => { out += c; });
  child.on('close', (code) => done({ code, out }));
});

describe('practice reset', () => {
  it('resets a practice server and says what it kept', async () => {
    const { url, asked } = await serverThat(true);
    const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_KEY: KEY });
    assert.equal(code, 0, out);
    assert.deepEqual(asked, [
      { method: 'GET', url: '/config', key: undefined },
      { method: 'POST', url: '/practice/reset', key: KEY },
    ]);
    assert.match(out, /ร้านสมมติ/);
    assert.doesNotMatch(out, new RegExp(KEY));
  });

  it('never asks a server that checks positions, which is what the live site does', async () => {
    const { url, asked } = await serverThat(false);
    const { code } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_KEY: KEY });
    assert.equal(code, 1);
    assert.deepEqual(asked.map((a) => a.url), ['/config']);
  });

  it('refuses chivargo.com by name, before asking it anything', async () => {
    for (const url of ['https://chivargo.com', 'https://www.chivargo.com/', 'https://CHIVARGO.com', 'https://chivargo.com.']) {
      const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_KEY: KEY });
      assert.equal(code, 1, url);
      assert.match(out, /เว็บจริง/, url);
    }
  });

  it('needs the key', async () => {
    const { url, asked } = await serverThat(true);
    const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_KEY: undefined });
    assert.equal(code, 1);
    assert.match(out, /CHIVAGO_PRACTICE_KEY/);
    assert.deepEqual(asked, []);
  });

  it('does not print a key that was pasted wrong, and does not send it', async () => {
    const { url, asked } = await serverThat(true);
    for (const key of [`${KEY}\nsecond-line`, `${KEY} spaced`, 'รหัสไทย']) {
      const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_KEY: key });
      assert.equal(code, 1);
      assert.match(out, /CHIVAGO_PRACTICE_KEY/);
      assert.equal(out.includes(key) || out.includes(KEY), false, 'the key is in the output');
    }
    assert.deepEqual(asked, []);
  });

  it('sends the key only over https, except to this computer', async () => {
    const { code, out } = await run({ CHIVAGO_PRACTICE_URL: 'http://practice.example', CHIVAGO_PRACTICE_KEY: KEY });
    assert.equal(code, 1);
    assert.match(out, /https/);
  });

  it('fails loudly when the server refuses', async () => {
    const { url } = await serverThat(true, { status: 403, body: { ok: false, code: 'FORBIDDEN', error: 'no' } });
    const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_KEY: KEY });
    assert.equal(code, 1);
    assert.match(out, /403/);
  });
});
