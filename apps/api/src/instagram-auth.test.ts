import { strict as assert } from 'node:assert';
import { describe, test } from 'node:test';

import {
  INSTAGRAM_ROUND_MS, instagramAuthorizeUrl, instagramConfig, openToken, packInstagramRound,
  sealToken, startInstagramRound, unpackInstagramRound,
} from './instagram-auth.ts';

const env = {
  CHIVAGO_META_APP_ID: ' 990602627938098 ', CHIVAGO_META_APP_SECRET: 'secret-under-test\n',
  CHIVAGO_META_CONFIG_ID: '1122334455667788 ', CHIVAGO_PUBLIC_URL: 'https://chivargo.com/',
} as NodeJS.ProcessEnv;
const cfg = instagramConfig(env)!;
const other = instagramConfig({ ...env, CHIVAGO_META_APP_SECRET: 'another-secret' })!;
const now = new Date('2026-12-17T04:00:00.000Z');
const later = (ms: number) => new Date(now.getTime() + ms);

describe('the settings', () => {
  test('are off until all three values and the public address are there', () => {
    for (const missing of Object.keys(env)) assert.equal(instagramConfig({ ...env, [missing]: '' }), null, missing);
    assert.equal(instagramConfig({ ...env, CHIVAGO_PUBLIC_URL: 'http://chivargo.com' }), null);
  });

  test('a value pasted with a stray space or newline still works', () => {
    assert.equal(cfg.appId, '990602627938098');
    assert.equal(cfg.appSecret, 'secret-under-test');
    assert.equal(cfg.configId, '1122334455667788');
    assert.equal(cfg.redirectUri, 'https://chivargo.com/auth/instagram/callback');
    assert.equal(cfg.origin, 'https://chivargo.com');
  });
});

describe('the trip to Meta and back', () => {
  test('carries the configuration, which is where the permissions are, and offers the Instagram sign-in too', () => {
    const url = new URL(instagramAuthorizeUrl(cfg, startInstagramRound('ana', '/', now)));
    assert.equal(url.origin + url.pathname, 'https://www.facebook.com/dialog/oauth');
    assert.equal(url.searchParams.get('client_id'), '990602627938098');
    assert.equal(url.searchParams.get('response_type'), 'code');
    assert.equal(url.searchParams.get('redirect_uri'), cfg.redirectUri);
    assert.equal(url.searchParams.get('config_id'), '1122334455667788');
    assert.equal(url.searchParams.get('prompt'), 'login');
    assert.equal(url.searchParams.get('scope'), null);
  });

  test('comes back as the same traveller, going to the same page', () => {
    const round = startInstagramRound('ana', '/?connect=instagram', now);
    assert.deepEqual(unpackInstagramRound(cfg, packInstagramRound(cfg, round), later(60_000)), round);
  });

  test('two trips never share a state', () => {
    assert.notEqual(startInstagramRound('ana', '/', now).state, startInstagramRound('ana', '/', now).state);
  });

  test('a note somebody rewrote, or that another server signed, is refused', () => {
    const packed = packInstagramRound(cfg, startInstagramRound('ana', '/', now));
    const [body, signature] = packed.split('.') as [string, string];
    const theirs = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(body, 'base64url').toString()), userId: 'bo' })).toString('base64url');
    assert.equal(unpackInstagramRound(cfg, `${theirs}.${signature}`, now), null);
    assert.equal(unpackInstagramRound(other, packed, now), null);
    for (const bad of [undefined, '', 'x', 'x.y', `${body}.`, `${packed}.more`]) assert.equal(unpackInstagramRound(cfg, bad, now), null, String(bad));
  });

  test('a note older than the trip may take is refused', () => {
    const packed = packInstagramRound(cfg, startInstagramRound('ana', '/', now));
    assert.ok(unpackInstagramRound(cfg, packed, later(INSTAGRAM_ROUND_MS - 1)));
    assert.equal(unpackInstagramRound(cfg, packed, later(INSTAGRAM_ROUND_MS)), null);
  });
});

describe('the token at rest', () => {
  test('is not readable in what is stored, and opens for the traveller it belongs to', async () => {
    const sealed = await sealToken(cfg, 'ana', 'EAAA-system-token');
    assert.doesNotMatch(sealed, /EAAA|system-token/);
    assert.equal(await openToken(cfg, 'ana', sealed), 'EAAA-system-token');
    assert.notEqual(await sealToken(cfg, 'ana', 'EAAA-system-token'), sealed, 'the same token twice should not look the same');
  });

  test("does not open in somebody else's row, under another secret, or after it was changed", async () => {
    const sealed = await sealToken(cfg, 'ana', 'EAAA-system-token');
    assert.equal(await openToken(cfg, 'bo', sealed), null);
    assert.equal(await openToken(other, 'ana', sealed), null);
    const [v, iv, body] = sealed.split('.') as [string, string, string];
    const bytes = Buffer.from(body, 'base64url');
    bytes[0]! ^= 1;
    assert.equal(await openToken(cfg, 'ana', [v, iv, bytes.toString('base64url')].join('.')), null);
    for (const bad of ['', 'v1', 'v1.a.b', 'v2.a.b', 'plain']) assert.equal(await openToken(cfg, 'ana', bad), null, bad);
  });
});
