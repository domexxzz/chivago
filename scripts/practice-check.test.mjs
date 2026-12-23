/**
 * The demo check and the crowd talk only to a practice server. What they do
 * there is tested against the real routes, in apps/api/src/practice-check.test.ts
 * and practice-crowd.test.ts.
 */
import { strict as assert } from 'node:assert';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { after, describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const PASSWORD = 'practice-password-for-the-test-only';
const KEY = 'practice-key-for-the-test-only';
const servers = [];
after(() => servers.forEach((s) => s.close()));

/** A server that answers `/config` as told and nothing else, and records what is asked of it. */
const serverThat = (fenceOff) => new Promise((ready) => {
  const asked = [];
  const server = createServer((req, res) => {
    asked.push(req.url);
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(JSON.stringify({ ok: true, data: { fenceOff } }));
  });
  servers.push(server);
  server.listen(0, '127.0.0.1', () => ready({ url: `http://127.0.0.1:${server.address().port}`, asked }));
});

const run = (env, script = 'practice-check.mjs', args = []) => new Promise((done) => {
  const clean = { ...process.env, CHIVAGO_PRACTICE_PASSWORD: PASSWORD, CHIVAGO_PRACTICE_KEY: KEY, ...env };
  for (const [name, value] of Object.entries(clean)) if (value === undefined) delete clean[name];
  const child = spawn(process.execPath, [fileURLToPath(new URL(script, import.meta.url)), ...args], { env: clean });
  let out = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', (c) => { out += c; });
  child.on('close', (code) => done({ code, out }));
});

for (const script of ['practice-check.mjs', 'practice-crowd.mjs']) {
  describe(`${script} and the live site`, () => {
    it('refuses chivargo.com by name, before asking it anything', async () => {
      for (const url of ['https://chivargo.com', 'https://www.chivargo.com/', 'https://CHIVARGO.com', 'https://chivargo.com.']) {
        const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url }, script);
        assert.equal(code, 1, url);
        assert.match(out, /เว็บจริง/, url);
      }
    });

    it('asks a server that checks positions nothing more, which is what the live site does', async () => {
      const { url, asked } = await serverThat(false);
      const { code } = await run({ CHIVAGO_PRACTICE_URL: url }, script);
      assert.equal(code, 1);
      assert.deepEqual(asked, ['/config']);
    });

    it('sends the secrets only over https, except to this computer', async () => {
      const { code, out } = await run({ CHIVAGO_PRACTICE_URL: 'http://practice.example' }, script);
      assert.equal(code, 1);
      assert.match(out, /https/);
    });
  });
}

describe('practice crowd', () => {
  it('needs the key that empties the server again', async () => {
    const { url, asked } = await serverThat(true);
    const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_KEY: undefined }, 'practice-crowd.mjs');
    assert.equal(code, 1);
    assert.match(out, /CHIVAGO_PRACTICE_KEY/);
    assert.deepEqual(asked, []);
  });

  it('takes a number of phones and seconds it can stand behind, and nothing else', async () => {
    const { url, asked } = await serverThat(true);
    for (const args of [['0'], ['-5'], ['1.5'], ['abc'], ['501'], ['200', '-1'], ['200', '3601'], ['200', 'x'], ['200', '300', '1']]) {
      const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url }, 'practice-crowd.mjs', args);
      assert.equal(code, 1, args.join(' '));
      assert.match(out, /จำนวนเครื่อง/, args.join(' '));
    }
    assert.deepEqual(asked, []);
  });
});

describe('practice check', () => {
  it('needs both secrets, and names the one that is missing', async () => {
    const { url, asked } = await serverThat(true);
    for (const name of ['CHIVAGO_PRACTICE_PASSWORD', 'CHIVAGO_PRACTICE_KEY']) {
      const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, [name]: undefined });
      assert.equal(code, 1);
      assert.match(out, new RegExp(name));
    }
    assert.deepEqual(asked, []);
  });

  it('does not print or send a password that was pasted wrong', async () => {
    const { url, asked } = await serverThat(true);
    for (const password of [`${PASSWORD}\nsecond-line`, ` ${PASSWORD}`, `${PASSWORD} `]) {
      const { code, out } = await run({ CHIVAGO_PRACTICE_URL: url, CHIVAGO_PRACTICE_PASSWORD: password });
      assert.equal(code, 1);
      assert.match(out, /CHIVAGO_PRACTICE_PASSWORD/);
      assert.equal(out.includes(PASSWORD), false, 'the password is in the output');
    }
    assert.deepEqual(asked, []);
  });
});
